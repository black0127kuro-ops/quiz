'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startRoomServer, request, until } = require('./room-helper');
const items = require('../public/items-catalog');

async function classroom(t, rule = 'open') {
  const connect = await startRoomServer(t);
  const host = await connect(), screen = await connect();
  const { code, hostToken } = await request(host, 'createRoom');
  const send = (event, data = {}) => request(host, 'host:' + event, { code, ...data });
  await request(screen, 'watchRoom', { code });
  const join = async (nickname, playerToken) => {
    const client = await connect();
    client.on('itemInventory', s => { client.hand = s; });
    client.on('questionStart', s => { client.effect = s.itemEffects; });
    const r = await request(client, 'joinRoom', { code, nickname, playerToken });
    assert.ok(r.ok);
    client.pid = r.playerId;
    client.token = r.playerToken;
    return client;
  };
  const names = ['ひまわり', 'くじら'];
  const configure = data => send('setTeams', { names, rule, ...data });
  if (rule !== 'off') assert.ok((await configure()).ok);
  const a = await join('アオ'), b = await join('ユイ'), c = await join('リク');
  const questions = [1,2,3].map(n => ({ id: 'q'+n, text: '問題文の続きを読み上げています。', points: 2 }));
  questions[1].format = { type: 'boolean', correct: true };
  assert.ok((await send('setQuestions', { questions })).ok);
  async function start(index = 0) {
    assert.ok((await send('startQuestionAt', { index })).ok);
    await until(() => screen.state.currentIndex === index && !screen.state.questionSettled &&
      (screen.state.buzzOpen || screen.state.race?.deadline));
  }
  const grant = (client, itemId) => send('grantItem', { mode:'target', itemId, targetSocketId:client.pid });
  async function use(client, itemId) {
    assert.ok((await grant(client, itemId)).ok);
    const result = new Promise(resolve => client.once('itemUseResult', resolve));
    client.emit('useItem', { itemId });
    return result;
  }
  return { a,b,c,code,hostToken,host,screen,join,send,configure,start,grant,use,connect };
}

test('an 80-seat roster can be balanced, shuffled or deliberately uneven', async t => {
  const {host,screen,a,b,c,send,configure,code,join} = await classroom(t);
  assert.equal((await request(a,'host:setTeams',{code,rule:'off'})).error,'not_host');
  assert.equal((await configure({names:['Ａ','A']})).error,'duplicate_name');
  assert.equal((await configure({names:['赤']})).error,'bad_teams');
  assert.equal((await configure({names:['','青']})).error,'bad_name');
  assert.equal((await configure({names:['<script>','青']})).error,'bad_name');
  const sizes = () => host.state.teams.map(team => host.state.players.filter(p=>p.teamId===team.id).length);
  assert.deepEqual(sizes(),[2,1]);
  assert.ok((await send('movePlayer',{playerId:b.pid,teamId:'t1'})).ok);
  assert.deepEqual(sizes(),[3,0]);
  const d = await join('新入生');
  await until(()=>screen.state.players.length===4);
  assert.deepEqual(sizes(),[3,1]);
  const same = host.state.players.map(p => p.teamId);
  await configure({names:['春','夏']});
  assert.deepEqual(host.state.players.map(p => p.teamId),same);
  assert.ok([a,b,c,d].every(p=>p.pid));
  const names = Array.from({length:12},(_,i)=>'班'+(i+1));
  await configure({names,shuffle:true});
  for (let i=4;i<80;i+=4) await Promise.all([0,1,2,3].map(j=>join('生徒'+(i+j))));
  await until(()=>host.state.players.length===80);
  await configure({names,shuffle:true});
  assert.deepEqual(sizes(),[7,7,7,7,7,7,7,7,6,6,6,6]);
  await configure({rule:'off'});
  assert.ok(host.state.players.every(p=>!p.teamId));
  assert.equal(host.state.teamRule,'off');
});

test('only one buzz per team, transfer, hidden points, departure and replay', async t => {
  const {host,screen,a,b,c,send,configure,code,start} = await classroom(t);
  host.emit('host:setShowScore',{code,enabled:false});
  await start();
  assert.equal((await configure({rule:'off'})).error,'locked');
  assert.equal((await send('movePlayer',{playerId:a.pid,teamId:'t2'})).error,'locked');
  c.emit('buzz');
  await until(()=>host.state.answeringId===c.pid);
  a.emit('buzz');
  b.emit('buzz');
  await until(()=>host.state.buzzes.length===2);
  assert.deepEqual(host.state.buzzes.map(e=>e.teamId),['t1','t2']);
  host.emit('host:wrong',{code});
  await until(()=>host.state.answeringId===b.pid);
  host.emit('host:correct',{code});
  await until(()=>screen.state.questionSettled);
  assert.ok(screen.state.teams.every(g=>!('score' in g)));
  assert.equal(screen.state.lastJudgement.teamId,'t2');
  assert.ok(!('points' in screen.state.lastJudgement));
  await request(b,'leaveRoom');
  await until(()=>host.state.players.length===2);
  assert.equal(host.state.teams[1].score,2);
  assert.ok((await send('adjustTeamScore',{teamId:'t1',delta:2})).ok);
  host.emit('host:showResults',{code});
  await until(()=>screen.state.results);
  assert.deepEqual(screen.state.results.map(p=>[p.nickname,p.score]),[['ひまわり',2],['くじら',2]]);
  await send('replayQuiz');
  await until(()=>!host.state.teamLocked);
  assert.deepEqual(host.state.teams.map(g=>g.score),[0,0]);
  assert.equal(host.state.players[0].teamId,'t1');
  assert.deepEqual(host.state.usedTeamIds,[]);
  host.emit('host:showResults',{code});
  await until(()=>host.state.results);
  assert.equal(host.state.results.length,1);
});

test('rotation, wrong member rejection, refresh, substitution and automatic scoring', async t => {
  const {a,b,c,host,screen,join,start,code} = await classroom(t,'relay');
  await start();
  const leader = () => screen.state.teams[0].representativeId;
  assert.equal(leader(),a.pid);
  c.emit('buzz');
  a.emit('buzz');
  await until(()=>host.state.answeringId===a.pid);
  host.emit('host:resumeQuestion',{code});
  await until(()=>screen.state.buzzes.length===0 && screen.state.revealing);
  assert.equal(leader(),a.pid);
  a.emit('buzz');
  await until(()=>host.state.answeringId===a.pid);
  host.emit('host:correct',{code});
  await until(()=>leader()===c.pid);
  await start(1);
  assert.equal(leader(),c.pid);
  assert.equal(screen.state.teams[1].representativeId,b.pid);
  c.close();
  await until(()=>leader()===a.pid);
  const back = await join('リク',c.token);
  assert.equal(back.pid,c.pid);
  assert.equal(leader(),a.pid);
  a.emit('buzz');
  await until(()=>a.state.answeringId===a.pid);
  assert.equal((await request(a,'submitAnswer',{qNumber:2,answerDeadline:a.state.answerDeadline,value:true})).correct,true);
  await until(()=>screen.state.questionSettled);
  assert.equal(screen.state.teams[0].score,4);
  assert.equal(leader(),c.pid);
});

test('six individual items cannot be granted, drawn or carried into a team match', async t => {
  const {host,a,b,c,grant,use,send,configure} = await classroom(t,'off');
  const exclusive=items.filter(i=>i.individualOnly).map(i=>i.id);
  assert.equal(exclusive.length,6);
  await send('setItemsConfig',{enabled:true});
  await send('setQuestions',{questions:[{text:'テスト'}]});
  host.emit('host:adjustScore',{code:host.state.code,socketId:b.pid,delta:3});
  assert.ok((await use(a,'steal_loud')).ok);
  assert.ok((await use(c,'jackpot')).ok);
  await configure({rule:'open'});
  await until(()=>a.hand.queued===null && a.hand.enabledIds.length===10);
  assert.equal(a.hand.held.steal_loud,undefined);
  for (const id of exclusive) assert.equal((await grant(a,id)).error,'bad_item');
  await send('setItemsConfig',{enabled:true,enabledIds:exclusive});
  assert.equal((await send('grantItem',{mode:'random'})).error,'no_item_pool');
  await configure({rule:'off'});
  await until(()=>a.hand.held.steal_loud===1);
  assert.ok(a.hand.enabledIds.includes('steal_loud'));
});

test('no friendly fire, personal shields, one shared bonus, team ranking for grants', async t => {
  const {a,b,c,host,screen,code,send,configure,start,use,join} = await classroom(t);
  await send('setItemsConfig',{enabled:true});
  await configure({names:['A','B','C','D']});
  const d=await join('追加'), e=await join('追加2');
  await send('adjustTeamScore',{teamId:'t1',delta:1});
  await send('adjustTeamScore',{teamId:'t2',delta:2});
  await send('adjustTeamScore',{teamId:'t3',delta:3});
  assert.equal((await send('grantItem',{mode:'exclude_top3',itemId:'flash'})).socketId,e.pid);
  assert.ok((await use(a,'lucky3')).ok);
  assert.equal((await use(c,'jackpot')).error,'team_bonus_queued');
  assert.ok((await use(c,'shield')).ok);
  assert.ok((await use(b,'shield')).ok);
  await start();
  c.emit('buzz');
  await until(()=>host.state.answeringId===c.pid);
  host.emit('host:correct',{code});
  await until(()=>screen.state.questionSettled);
  assert.equal(screen.state.teams[0].score,6);
  assert.ok((await use(a,'mirror')).ok);
  await start(1);
  await until(()=>d.effect?.mirror);
  assert.equal(b.effect.mirror,false);
  assert.equal(b.hand.shieldStacks,0);
  assert.equal(c.effect.mirror,false);
  assert.equal(c.hand.shieldStacks,1);
  assert.equal(e.effect.mirror,true);
});

const answer = (client, state, value) => request(client,'submitAnswer',{
  qNumber:state.qNumber, answerDeadline:state.race.deadlines[client.pid], value
});

test('random turns retain the announced draw and cover the whole team every cycle', () => {
  const teams = require('../team-game');
  const room = { players:new Map(), teams:[], usedTeamIds:new Set(), qNumber:0 };
  for(let seat=1;seat<=9;seat++) {
    const id = 'p'+seat;
    room.players.set(id,{id,seat,socketId:id,score:0});
  }
  teams.configure(room,{names:['星','月'],rule:'random'});
  const draws = [[],[]];
  for(let n=0;n<40;n++) {
    const announced = teams.state(room,true).teams.map(t=>t.representativeId);
    assert.deepEqual(teams.state(room,false).teams.map(t=>t.representativeId),announced);
    room.questionSettled = false;
    room.activeQuestion = {};
    teams.startRound(room);
    for (const [i,t] of room.teams.entries()) {
      assert.equal(t.representativeId,announced[i]);
      assert.notEqual(draws[i].at(-1),t.representativeId);
      draws[i].push(t.representativeId);
      if (draws[i].length % (5-i) === 0) assert.equal(new Set(draws[i].slice(i-5)).size,5-i);
    }
    room.questionSettled = true;
  }
});

test('simultaneous race: score in correct order, one award per team, hidden scores, oral fallback', async t=>{
  const {host,screen,a,b,c,join,send,configure,start,code} = await classroom(t);
  assert.equal((await configure({scoring:'oops'})).error,'bad_scoring');
  const names = ['夏','冬','春','秋'];
  assert.ok((await configure({names,scoring:'race'})).ok);
  const d=await join('ウメ'),e=await join('カエデ'),f=await join('マツ');
  host.emit('host:setShowScore',{code,enabled:false});
  await start(1);
  const initial = screen.state;
  assert.equal(initial.race.eligibleIds.length,6);
  assert.equal(initial.buzzOpen,false);
  assert.equal(initial.explanation,null);
  assert.equal(initial.answerFormat.correct,undefined);
  a.emit('buzz');
  assert.equal((await send('showResults')).error,'busy');
  assert.equal((await send('nextQuestion')).error,'busy');
  assert.equal((await send('setQuestionText',{text:'別問'})).error,'busy');
  assert.equal((await send('startQuestionAt',{index:0})).error,'busy');
  assert.equal((await send('resumeQuestion')).error,'busy');
  assert.equal((await answer(a,initial,2)).error,'invalid_answer');
  assert.equal((await answer(a,{...initial,qNumber:0},true)).error,'stale_turn');
  assert.deepEqual(await answer(a,initial,false),{ok:true,correct:false});
  assert.equal((await answer(a,initial,true)).error,'not_answering');
  assert.deepEqual(await answer(c,initial,true),{ok:true,correct:true});
  await until(()=>screen.state.buzzes.length===1);
  assert.equal(screen.state.explanation,null);
  assert.equal(screen.state.lastJudgement,null);
  assert.equal(screen.state.answeringId,null);
  assert.equal(screen.state.buzzes[0].points,undefined);
  assert.equal((await answer(b,initial,true)).correct,true);
  assert.equal((await answer(f,initial,true)).error,'not_answering');
  const late = await join('途中参加');
  assert.equal((await answer(late,initial,true)).ok,false);
  assert.equal((await answer(e,initial,true)).correct,true);
  await request(e,'leaveRoom');
  assert.equal((await answer(d,initial,true)).correct,true);
  await until(()=>host.state.questionSettled && screen.state.questionSettled);
  assert.deepEqual(host.state.buzzes.map(b=>b.points),[5,4,3,2]);
  assert.deepEqual(host.state.teams.map(g=>g.score),[5,4,2,3]);
  assert.deepEqual(screen.state.race.eligibleIds,[]);
  assert.equal(screen.state.race.submittedIds.length,5);
  assert.ok(screen.state.explanation.answer);
  assert.ok(screen.state.teams.every(g=>g.score===undefined));
  await start(2);
  assert.equal(screen.state.race,null);
  assert.equal(screen.state.teamScoring,'race');
  c.emit('buzz');
  await until(()=>host.state.answeringId===c.pid);
  host.emit('host:correct',{code});
  await until(()=>host.state.questionSettled);
  assert.equal(host.state.teams[0].score,7);
});

test('race: random representative substitution, no second try and manual close', async t=>{
  const {host,screen,a,b,c,send,configure,start,join} = await classroom(t,'random');
  await configure({scoring:'race'});
  await start(1);
  const initial = screen.state;
  const [rep,sub] = initial.race.eligibleIds.includes(a.pid)?[a,c]:[c,a];
  assert.equal(initial.race.eligibleIds.length,2);
  assert.equal((await answer(sub,initial,true)).ok,false);
  rep.disconnect();
  await until(()=>screen.state.race.eligibleIds.includes(sub.pid));
  const back = await join('復帰',rep.token);
  assert.equal((await answer(sub,initial,false)).correct,false);
  sub.disconnect();
  assert.equal((await answer(back,initial,true)).ok,false);
  assert.ok((await send('showExplanation')).ok);
  await until(()=>host.state.questionSettled);
  assert.equal((await answer(b,initial,true)).ok,false);
  assert.equal(host.state.buzzes.length,0);
  assert.equal(host.state.autoAdvanceDeadline,null);
});

test('race: automatic deadline closes, reveals solution and never advances on the old timer', async t=>{
  const {host,screen,send,configure,start} = await classroom(t);
  await configure({scoring:'race'});
  await send('setQuestions',{questions:[{text:'問',format:{type:'boolean',correct:false}},{text:'次'}]});
  await start();
  const end = screen.state.race.deadline;
  const finished = new Promise((resolve,reject)=>{
    const timer = setTimeout(()=>reject(new Error('missing raceFinished')),12500);
    host.once('raceFinished',data=>{clearTimeout(timer);resolve(data);});
  });
  await until(()=>!screen.state.revealing);
  assert.equal(screen.state.autoAdvanceDeadline,null);
  assert.deepEqual(await finished,{correctCount:0});
  await until(()=>screen.state.questionSettled);
  assert.ok(Date.now()>=end-10);
  assert.ok(screen.state.explanation.answer);
  assert.equal(screen.state.currentIndex,0);
});

test('relay race: the timer affects opponents and team multipliers precede placement points even while the host is away', async t => {
  const {a,b,c,host,screen,send,configure,use,start,connect,code,hostToken} = await classroom(t,'relay');
  await configure({scoring:'race'});
  await send('setItemsConfig',{enabled:true});
  assert.ok((await use(c,'jackpot')).ok);
  assert.ok((await use(a,'timestop')).ok);
  await start(1);
  const state = screen.state;
  const {deadline, deadlines} = state.race;
  assert.equal(deadlines[b.pid],deadline-3000);
  assert.equal(deadlines[a.pid],deadline);
  assert.equal(deadlines[c.pid],deadline);
  assert.equal((await request(b,'submitAnswer',{qNumber:state.qNumber,answerDeadline:deadline,value:true})).error,'stale_turn');
  host.disconnect();
  await until(()=>!screen.state.hostConnected);
  assert.equal((await answer(a,state,true)).correct,true);
  assert.equal((await answer(b,state,true)).correct,true);
  const back = await connect();
  assert.ok((await request(back,'reattachHost',{code,hostToken})).ok);
  await until(()=>back.state?.questionSettled);
  assert.deepEqual(back.state.teams.map(g=>g.score),[7,4]);
  assert.deepEqual(back.state.buzzes.map(b=>b.points),[7,4]);
  assert.equal(back.state.teams[0].representativeId,c.pid);
});

test('simultaneous class answers award exactly one finish per team across all twelve places', async t=>{
  const {a,b,c,host,screen,join,configure,start} = await classroom(t);
  await configure({scoring:'race',names:Array.from({length:12},(_,i)=>'第'+(i+1)+'班'),shuffle:true});
  const players = [a,b,c];
  for(let n=3;n<80;n+=7) {
    players.push(...await Promise.all(Array.from({length:7},(_,i)=>join('生徒'+(i+n)))));
  }
  await start(1);
  const state = screen.state;
  assert.equal(state.race.eligibleIds.length,80);
  const replies = await Promise.all(players.map(p=>answer(p,state,true)));
  await until(()=>host.state.questionSettled);
  assert.equal(replies.filter(r=>r.ok).length,12);
  assert.equal(new Set(host.state.buzzes.map(b=>b.teamId)).size,12);
  assert.deepEqual(host.state.buzzes.map(b=>b.points),[5,4,3,...Array(9).fill(2)]);
  assert.equal(host.state.teams.reduce((total,g)=>total+g.score,0),30);
});
