'use strict';

const { randomInt } = require('node:crypto');

const fail = (error, message) => ({ ok: false, error, message });
const locked = room => room.qNumber > 0 || !!room.results;
const find = (room, id) => room.teams.find(team => team.id === id);
const members = (room, team) => [...room.players.values()].filter(p => p.teamId === team.id);
const eligible = (room, team) => team.played || members(room, team).length > 0;

function seat(room, person) {
  if (!room.teams.length) return;
  const sizes = new Map(room.teams.map(team => [team.id, 0]));
  for (const p of room.players.values()) {
    if (sizes.has(p.teamId)) sizes.set(p.teamId, sizes.get(p.teamId) + 1);
  }
  const smallest = room.teams.reduce((a, b) => sizes.get(a.id) <= sizes.get(b.id) ? a : b);
  person.teamId = smallest.id;
}

function configure(room, { rule, names, shuffle, scoring = 'buzz' }) {
  if (locked(room)) return fail('locked', '試合中はチーム分けを変更できません。');
  if (rule === 'off') {
    names = [];
    scoring = 'buzz';
  } else {
    if (!['buzz', 'race'].includes(scoring)) return fail('bad_scoring', '採点方法を選択してください。');
    if (!['open', 'relay', 'random'].includes(rule) || !Array.isArray(names) || names.length < 2 || names.length > 12) {
      return fail('bad_teams', 'チーム数は2〜12で設定してください。');
    }
    names = names.map(value => typeof value === 'string' ? value.trim() : '');
    if (names.some(name => !name || name.length > 12 || /[\x00-\x1f\x7f<>\u202a-\u202e\u2066-\u2069]/.test(name))) {
      return fail('bad_name', 'チーム名は1〜12文字で入力してください。');
    }
    if (new Set(names.map(n => n.normalize('NFKC').toLowerCase())).size !== names.length) {
      return fail('duplicate_name', 'チーム名が重複しています。別の名前を付けてください。');
    }
  }
  // Preserve direct team adjustments on a rename or shuffle. Member points
  // follow the individual during setup, then stay banked throughout play.
  const teams = names.map((name, i) => {
    const old = room.teams[i];
    const score = old ? old.score - members(room, old).reduce((sum, p) => sum + p.score, 0) : 0;
    return { id: 't' + (i + 1), name, score, turn: 0, drawn: new Set(), played: false };
  });
  const roster = [...room.players.values()];
  room.teamRule = rule;
  room.teamScoring = scoring;
  room.teams = teams;
  for (const p of roster) {
    if (shuffle === true || !find(room, p.teamId)) delete p.teamId;
  }
  if (shuffle === true) {
    for (let i = roster.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [roster[i], roster[j]] = [roster[j], roster[i]];
    }
  }
  if (teams.length) {
    for (const p of roster) {
      if (!p.teamId) seat(room, p);
      find(room, p.teamId).score += p.score;
    }
  }
  return { ok: true };
}

function move(room, { playerId, teamId }) {
  if (locked(room)) return fail('locked', '試合中はチーム分けを変更できません。');
  const p = room.players.get(playerId);
  const team = find(room, teamId);
  if (!p || !team) return fail('not_found', '参加者またはチームが見つかりません。');
  find(room, p.teamId).score -= p.score;
  p.teamId = teamId;
  team.score += p.score;
  return { ok: true };
}

function adjust(room, { teamId, delta }) {
  const team = find(room, teamId);
  if (!team || room.results || !Number.isSafeInteger(delta) || !Number.isSafeInteger(team.score + delta)) {
    return fail('bad_score', '得点を変更できません。');
  }
  team.score += delta;
  return { ok: true };
}

// Roster numbers never change on reconnect. A leaver cannot shift everybody
// else's turn or take an already assigned baton back by refreshing the page.
function nextMember(room, team) {
  const race = !room.questionSettled && room.race;
  const now = Date.now();
  const online = members(room, team).filter(p => p.socketId &&
    (!race || (race.roster.has(p.id) && (!race.deadline || now < race.deadlines[p.id]))));
  if (room.teamRule === 'relay') return online.find(p => p.seat > team.turn) || online[0];
  if (!online.length) return;
  // Keep the announced draw stable between broadcasts, including title playback.
  const key = online.map(p => p.seat).join(',');
  if (team.preview?.key === key) return room.players.get(team.preview.id);
  let pool = online.filter(p => !team.drawn.has(p.id));
  if (!pool.length) pool = online.length > 1 ? online.filter(p => p.seat !== team.turn) : online;
  const next = pool[randomInt(pool.length)];
  team.preview = { key, id: next.id };
  return next;
}

function assign(room, team) {
  const member = nextMember(room, team);
  team.representativeId = member?.id;
  team.preview = null;
  if (!member) return;
  team.turn = member.seat;
  if (room.teamRule === 'random') {
    if (team.drawn.has(member.id)) team.drawn.clear();
    team.drawn.add(member.id);
  }
}

function usesReps(room) {
  return room.teamRule === 'relay' || room.teamRule === 'random';
}

function startRound(room) {
  for (const team of room.teams) {
    if (members(room, team).length) team.played = true;
    if (usesReps(room)) assign(room, team);
  }
}

function refreshRepresentatives(room) {
  if (!usesReps(room) || !room.activeQuestion || room.questionSettled) return;
  for (const team of room.teams) {
    if (room.usedTeamIds.has(team.id)) continue;
    // A timed-out representative cannot pass the turn to a teammate with
    // a longer deadline by disconnecting after their own time ran out.
    if (room.race?.deadline && Date.now() >= room.race.deadlines[team.representativeId]) {
      room.usedTeamIds.add(team.id);
      continue;
    }
    if (room.players.get(team.representativeId)?.socketId) continue;
    assign(room, team);
  }
}

function canAnswer(room, player, now, includeReturning = false) {
  const race = room.race;
  if (!race?.deadline || room.questionSettled || room.results || !player ||
      (!player.socketId && !includeReturning) || !(now < race.deadlines[player.id]) ||
      race.submitted.has(player.id) || room.usedTeamIds.has(player.teamId)) return false;
  if (!usesReps(room)) return true;
  const representative = find(room, player.teamId)?.representativeId;
  return representative === player.id || (includeReturning && !representative);
}

function pendingAnswers(room, now) {
  // A seat with a temporary network outage may still return before its deadline.
  for (const player of room.players.values()) {
    if (canAnswer(room, player, now, true)) return true;
  }
  return false;
}

function raceState(room) {
  const race = room.race;
  if (!race) return null;
  const now = Date.now();
  return {
    deadline: race.deadline, deadlines: race.deadlines,
    submittedIds: [...race.submitted],
    eligibleIds: [...room.players.values()].filter(p => canAnswer(room, p, now)).map(p => p.id)
  };
}

function reset(room) {
  room.usedTeamIds.clear();
  for (const team of room.teams) {
    team.turn = 0;
    team.drawn.clear();
    team.preview = null;
    team.score = 0;
    team.played = false;
    team.representativeId = null;
  }
}

function state(room, scores) {
  return {
    teamRule: room.teamRule,
    teamScoring: room.teamScoring,
    race: raceState(room),
    teamLocked: locked(room),
    usedTeamIds: [...room.usedTeamIds],
    teams: room.teams.map(team => ({
      id: team.id, name: team.name, eligible: eligible(room, team),
      representativeId: !usesReps(room) ? null :
        (room.activeQuestion && !room.questionSettled ? team.representativeId : nextMember(room, team)?.id) || null,
      ...(scores ? { score: team.score } : {})
    }))
  };
}

function standings(room) {
  return room.teams.filter(team => eligible(room, team))
    .map(({ id, name, score }) => ({ id, nickname: name, score }))
    .sort((a, b) => b.score - a.score);
}

module.exports = { configure, seat, find, move, adjust, startRound, refreshRepresentatives, canAnswer, pendingAnswers, reset, state, standings };
