/* Shared original artwork. The full-length comparison and the compact match
   cards share the same poses. Example scores and prompts only belong in help. */
const scenes = Object.create(null);

/* Original arcade vignettes. All poses and particles derive from the supplied clock. */
(() => {
  'use strict';
  const {sin, cos, PI, abs, exp} = Math;
  const tau = PI * 2;
  const N = '#08153d', W = '#fffef7', Y = '#ffdb43', C = '#5be8ff', R = '#ff4735';
  const A = '#ff8621', G = '#66f078', B = '#1667e5';
  const clamp = x => Math.max(0, Math.min(1, x));
  const span = (t,a,b) => clamp((t-a)/(b-a));
  const ease = (t,a,b) => 1-(1-span(t,a,b))**3;
  const smooth = (t,a,b) => { const r=span(t,a,b); return r*r*(3-2*r); };
  const pop = (t,a,b) => { const u=span(t,a,b)-1; return 1+2.5*u**3+1.5*u*u; };
  const pulse = (t,a,b) => sin(PI*span(t,a,b));
  const kick = t => pulse(t,.38,.49);
  const shake = t => t<.42 ? 0 : 9*exp(-18*(t-.42))*sin(98*(t-.42));

  let g;
  const paths = new Map();
  function stage(c,draw) {
    const prev=g;
    g=c;
    g.save();
    g.lineCap='round'; g.lineJoin='round';
    draw();
    g.restore();
    g=prev;
  }
  function at(x,y,size,angle,draw) {
    if(size<=0) return;
    g.save(); g.translate(x,y); g.rotate(angle); g.scale(size,size); draw(); g.restore();
  }
  function flip(side,draw) { g.save(); g.scale(side,1); draw(); g.restore(); }
  function alpha(opacity,draw) { if(opacity>0){g.save(); g.globalAlpha*=clamp(opacity); draw(); g.restore();} }
  function grad(y0,y1,...cols) {
    const v=g.createLinearGradient(0,y0,0,y1);
    cols.forEach((col,i)=>v.addColorStop(i/(cols.length-1),col));
    return v;
  }
  function paint(fill,ink,w,path) {
    if(fill){ g.fillStyle=fill; path?g.fill(path):g.fill(); }
    if(ink){ g.strokeStyle=ink; g.lineWidth=w; path?g.stroke(path):g.stroke(); }
  }
  function shape(d,fill,ink=N,w=5) {
    if(!paths.has(d)) paths.set(d,new Path2D(d));
    paint(fill,ink,w,paths.get(d));
  }
  function disc(x,y,r,fill,ink=null,w=4,ry=r) {
    g.beginPath(); g.ellipse(x,y,r,ry,0,0,tau); paint(fill,ink,w);
  }
  function arc(x,y,r,a,b,col,w) {
    g.beginPath(); g.arc(x,y,r,a,b); paint(null,col,w);
  }
  function box(x,y,w,h,r,fill,ink=N,line=4) {
    g.beginPath(); g.roundRect(x,y,w,h,r); paint(fill,ink,line);
  }
  function beam(x,y,u,v,col,w) {
    g.beginPath();g.moveTo(x,y);g.lineTo(u,v);paint(null,col,w);
  }
  function digits(value,x,y,size,fill=W,outline=N) {
    g.font='1000 '+size+'px "Arial Black", Arial, sans-serif';
    g.textAlign='center'; g.textBaseline='middle'; g.lineWidth=size*.135; g.strokeStyle=outline;
    g.strokeText(value,x,y+size*.053); g.strokeText(value,x,y);
    g.fillStyle=fill; g.fillText(value,x,y);
  }
  function glint(x,y,r,angle=0,col=W) {
    at(x,y,r/20,angle,()=>shape('M0-23Q2-3 18 0Q2 3 0 23Q-2 3-18 0Q-2-3 0-23Z',col,null));
  }
  function shine(t,x,y,phase,r=19,col=W) {
    glint(x,y,r*(.2+.8*(.5+.5*sin(phase+18*t))**2),t*.7-.55,col);
  }
  function pulseRing(t,x,y,col,stretch=1) {
    const u=span(t,.38,.71);
    alpha(1-u,()=>disc(x,y,30+300*ease(u,0,1),null,col,11-10*u,(30+300*ease(u,0,1))*stretch));
  }
  function spray(t,x,y,dir,width,col,scale=1) {
    if(t<.415)return;
    const u=span(t,.415,.97), k=ease(u,0,1);
    for(let i=0;i<22;i++) {
      const a=dir+width*((i*47%23)/22-.5);
      const r=(20+k*(80+i*43%140))*scale, d=(i%3===0)?W:i%3===1?Y:col;
      const dx=cos(a),dy=sin(a), px=x+r*dx,py=y+r*dy+110*u*u;
      const len=(1-u)**3*scale*65;
      if(i%4===0) glint(px,py,14*(1-u*u),a+u,d);
      else beam(px,py,px+len*dx,py+len*dy,d,1+5*(1-u));
    }
  }
  function pin(x,y) {
    disc(x,y,6,'#ffc13c',N,2);
    disc(x-1.5,y-2,2,W);
  }
  function hex(x,y,r,fill,ink,w) {
    g.beginPath();
    for(let j=0;j<6;j++)g.lineTo(x+r*cos(j*PI/3),y+r*sin(j*PI/3));
    g.closePath();paint(fill,ink,w);
  }
  function aura(x,y,r,color) {
    const v=g.createRadialGradient(x,y,1,x,y,r);
    v.addColorStop(0,color); v.addColorStop(1,color+'00');
    disc(x,y,r,v);
  }

  // A brass hourglass rolls over, settles and starts to pour real grains.
  function glass(t) {
    const f=smooth(t,.32,.96);
    for(const s of [-1,1]) flip(s,()=>{
      box(59,-86,16,172,7,grad(-82,82,A,Y,'#ffe59a',A),N,5);
      beam(64,-63,64,62,W,3);
      for(const y of [-68,56])box(55,y,24,13,4,Y,N,3);
    });
    const body='M-53-79H53C53-16 9-13 9 0S53 16 53 79H-53C-53 18-9 13-9 0S-53-15-53-79Z';
    shape(body,grad(-80,80,'#aaffff','#1b89cb','#baffff','#2981d9'),N,6);
    g.save(); g.clip(paths.get(body));
    box(-57,-63+40*f,114,67-40*f,0,grad(-70,-15,'#ffe040',A,'#e46016'),null);
    beam(-55,-63+40*f,55,-63+40*f,'#fff696',5);
    for(let i=0;i<14;i++)disc(4*sin(i*13),3+(i*7+t*290)%72,2.7,i%3?Y:W);
    at(0,67-35*f,1,0,()=>{
      shape('M-62 14Q-35 11-7-3Q0-8 9-2Q28 9 62 13V70H-62Z',grad(-5,36,Y,A),'#fff395',3);
      for(let i=0;i<17;i++)disc((i*31)%83-40,11+i*67%27,1.7,i%2?Y:A);
    });
    g.restore();
    shape('M-40-60Q-38-38-21-26M-36 49L-32 41M-27 34L-22 30',null,W,6);
    shape('M34 30Q44 47 45 65M39-49L36-41',null,'#fff8cb',3);
    for(const s of [-1,1]) {
      at(0,s*90,1,0,()=>{
        box(-90,-10,180,26,9,'#974122',N,6);
        box(-90,-16,180,23,8,grad(-16,7,'#fffcae',Y,A),N,5);
        beam(-65,-10,61,-10,W,3);
        for(const x of [-78,78])disc(x,-5,3.8,N);
        shape('M0-21L17-5L0 11L-17-5Z',C,N,4);
        shape('M-9-5L0-14L10-5Z',W,null);
      });
    }
  }
  function chain(t) {
    const lock=ease(t,.21,.43),gap=350*(1-lock);
    for(const s of [-1,1])flip(s,()=>{
      for(let i=0;i<5;i++)at(45+i*40+gap,8*sin(i+t*23)*(1-lock),1,i*.015,()=>{
        box(-25,-14,50,28,13,grad(-13,14,W,'#7e96c6','#234276'),N,5);
        box(-14,-5,28,10,4,N,null);
        box(14,-7,30,14,7,'#8accff',N,3);
        beam(20,-3,37,-3,W,3);
      });
    });
  }
  function delay5(c,t,hit) {
    stage(c,()=>{
      if(!hit) {
        const turn=smooth(t,.055,.42);
        const lift=pop(t,0,.27);
        alpha(.9,()=>aura(320,182,199,'#0abfff'));
        pulseRing(t,320,180,Y);
        at(320,180, lift, turn*PI+.2*t,()=>{
          for(const s of [-1,1]) at(0,0,1,s>0?0:PI,()=>{
            arc(0,0,142,-.85,.56,N,18); arc(0,0,142,-.85,.56,Y,10);
            shape('M139 59L106 109L93 49Z',Y,N,4);
            arc(0,0,156,-.63,.24,C,3);
          });
        });
        at(320+shake(t),178-45*pulse(t,.08,.39)+4*sin(12*t),lift*(1.08+.12*kick(t)),-.16-PI*(1-turn)+.21*pulse(t,.42,.58),()=>glass(t));
        spray(t,320,180,0,tau,Y);
        shine(t,400,55,1);shine(t,245,292,4,22);shine(t,167,131,2,14,Y);
      }else{
        at(320+shake(t),175,1+.05*kick(t),-.04,()=>{
          box(-206,-98,412,206,22,'#1e2355',N,8);
          box(-206,-105,412,200,22,grad(-107,96,'#e6feff','#80bdff'),N,7);
          box(-190,-89,380,168,12,grad(-90,80,'#283069','#495daf'),N,4);
          for(let j=0;j<3;j++)box(-139,-65+42*j,250-j*49,17,8,'#95bbfb',null);
          digits('?',105,-7,104);
          for(const s of [-1,1])at(0,0,1,s*.32,()=>chain(t));
          at(0,0,1,.04,()=>pulseRing(t,0,0,Y));
          at(0,9-235*(1-ease(t,.21,.42)),pop(t,.19,.42),.04,()=>{
            const dy=-30*(1-ease(t,.42,.54));
            arc(0,-32+dy,47,-PI-.18,.18,N,31);
            arc(0,-32+dy,47,-PI-.18,.18,'#99b3da',19);
            arc(0,-32+dy,47,-PI,-1.3,W,6);
            box(-86,-37,172,121,18,'#ce5129',N,7);
            box(-86,-42,172,113,18,grad(-42,71,'#fff696',Y,A),N,6);
            at(-43,14,.36,-.06,()=>glass(t));
            digits('5',22,24,87,N,Y);
            digits('s',59,39,43,N,Y);
          });
        });
        spray(t,318,174,-PI/2,tau,A);
        shine(t,389,143,5,20);shine(t,248,231,2,17);
      }
    });
  }

  // A running spellcaster and the same little turtle bogged down in goo.
  function turtle(t,cast) {
    const stride=sin(t*(cast?33:11));
    const skin=grad(-48,51,'#ecff94','#8ded5b','#27ba74');
    shape('M-60 11Q-85 19-108 3Q-101 34-65 34',skin,N,5);
    for(const side of [-1,1]) {
      at(-13+side*39,37,1,side*stride*.53,()=>{
        shape('M-11-7Q-22 24-10 27H17Q25 25 18 16L10-6Z','#28ac81',N,5);
      });
    }
    shape('M-74 18Q-66 65-10 59Q51 59 65 14Z',grad(21,59,'#fff6ab',Y,A),N,5);
    shape('M-13 38L-14 54M-42 33L-45 45M21 34L26 50',null,'#ce7c2a',3);
    shape('M26-8Q41-4 58-22L83 7Q77 41 31 43Z',skin,N,5);
    for(const s of [-1,1]) at(-18+s*44,33,1,s*(-.32-.47*stride),()=>{
      shape('M-15-4Q-22 15-19 26Q-18 32-10 32H22Q34 27 22 17L11 6L12-4',skin,N,5);
      shape('M8 29L8 23M19 29L17 24',null,N,3);
    });
    at(76,-13+(cast?-5:9)+stride*4,1,cast?-.09:.06,()=>{
      shape('M-40 11Q-49-41-1-46Q39-49 42-13Q64 2 41 21Q12 43-21 24',skin,N,5);
      shape('M-28-8Q-30-35-2-35Q8-35 12-15Q17 8-3 8Q-24 10-28-8Z',W,N,4);
      disc(1,-12,9,N,null,0,13);disc(4,-18,3.6,W);
      if(cast)shape('M-32-37L11-28M12 13Q28 21 43 7',null,N,4);
      else shape('M-28-28L11-38M17 17Q24 9 35 14',null,N,4);
      disc(34,-7,2.5,N); disc(-16,13,8,'#ff8a57',null,0,4);
      if(!cast)shape('M-38-21Q-54-4-42 2Q-30 5-38-21Z',C,N,2);
      if(cast)at(-12,-50,1,-.17,()=>{
        shape('M-32-7L-52-50L-12-42L25-3Z',grad(-50,0,'#b060fd','#3b35bd'),N,5);
        shape('M-35-18H13L24-5H-32Z',Y,N,3);
        box(-51,-8,94,16,7,'#8253ff',N,5);
        glint(-53,-50,17,0,Y); disc(-9,-11,7,C,N,3);
      });
    });
    shape('M-92 20Q-88-55-19-55Q39-55 46 21Z',grad(-55,22,'#a8ffc5','#1bcf81','#047975'),N,6);
    shape('M-45-19L-18-40L11-21L4 7H-38ZM-45-19L-72-26M-18-40V-54M11-21L30-27M-38 7L-44 19M4 7L17 17',null,'#05505e',5);
    shape('M-74-11Q-62-36-40-41',null,'#daffdd',6);
    shape('M-91 10Q-30 21 45 10Q59 13 53 26Q-17 43-96 26Q-102 17-91 10Z',grad(10,34,'#fff9b7',Y,A),N,5);
    glint(-17,-14,18,.16,Y);
  }
  function ooze(t) {
    const slump=ease(t,.42,.69);
    at(0,0,1,0,()=>{
      for(let j=0;j<9;j++) {
        const x=-192+j*48, len=(12+(17*j)%55)*slump;
        box(x,-8,28,32+len,14,grad(-8,24+len,'#79ef47','#289852'),N,4);
        disc(x+10,13+len,4,'#caff88');
      }
      shape('M-218-8Q-172-33-113-14Q-78-21-33-9Q47-32 103-17Q160-25 212-9L207 10H-219Z','#8afa48',null);
      beam(-185,-5,-134,-5,'#edff90',5);
    });
  }
  function slow2x(c,t,hit) {
    stage(c,()=>{
      if(!hit){
        const cast=ease(t,.31,.44),x=238+37*cast;
        at(x,182,pop(t,.01,.31),-t*.52,()=>{
          for(let i=0;i<3;i++)at(0,0,1,i*tau/3,()=>{
            arc(0,0,132,-.62,.78,'#84fd83',6);
            arc(0,0,142,-.89,.61,'#48bdee',3);
            glint(94,90,19,.4,Y);
          });
        });
        at(x,200-28*pulse(t,.25,.57)+6*sin(32*t),1.3*pop(t,.01,.28),-.11+.18*pulse(t,.12,.37),()=>turtle(t,true));
        const z=ease(t,.36,.81);
        const xo=397+118*z, yo=143-29*z;
        at(xo,yo,.01+pop(t,.16,.47),t*-5,()=>{
          aura(0,0,100,'#00ffae');
          for(let k=0;k<3;k++)at(0,0,1,k*tau/3,()=>{
            shape('M0 0Q80 10 59-67Q100-29 45 19Q27 31 0 0Z',grad(-65,21,W,G,'#0ca979'),N,4);
          });
          disc(0,0,36,G,N,5); disc(0,0,26,'#2689a0');
          at(0,0,1,5*t,()=>glint(0,0,24,0,W));
        });
        pulseRing(t,417,145,G,.81); spray(t,398,146,0,2.6,G,.8);
        shine(t,191,101,1,23);shine(t,130,209,2,18,Y);
      }else{
        const k=ease(t,.395,.56);
        const x=252+136*ease(t,.01,.41)+34*smooth(t,.41,1);
        at(320,232,1,0,()=>{
          shape('M-221-23H177V-53L244-1L177 53V22H-221Z',grad(-36,23,C,B),N,8);
          beam(-205,-13,166,-13,W,4);
          at(0,6,pop(t,.36,.61),0,()=>ooze(t));
        });
        at(x+shake(t),156+19*k+4*sin(11*t),1.12,.17*pulse(t,.4,.55),()=>turtle(t,false));
        at(180,131,pop(t,.34,.58),-.15,()=>{
          disc(0,8,85,'#083339',N,6); disc(0,0,85,'#58ed81',N,6);
          disc(0,0,73,'#183657',W,3);
          digits('1',-25,-15,71);digits('2',28,27,71,Y);
          beam(-25,48,22,-48,'#7cecff',7);
          for(const s of [-1,1])at(s*66,-25,1,0,()=>disc(0,0,4,W));
        });
        spray(t,371,202,-PI/2,3.4,G,1.06);
        for(let i=0;i<5;i++){
          const u=(2*t+i*.61)%1;
          at(310+i*47,236-u*95,k*(1-u),0,()=>{disc(0,0,10,G,N,3);disc(-3,-3,3,W);});
        }
        shine(t,119,81,3);shine(t,373,131,2,16);
      }
    });
  }

  function stopwatch(t,broken) {
    const press=13*pulse(t,.31,.49),turn=ease(t,.04,.42);
    for(const s of [-1,1])at(0,0,1,s*.71,()=>{
      box(-12,-119,24,37,5,'#66bbff',N,6);
      box(-21,-121,42,20,5,grad(-121,-101,'#f5ffff','#589cdb'),N,5);
    });
    at(0,press,1,0,()=>{
      box(-18,-131,36,42,6,'#7cb4f3',N,6);
      box(-34,-138,68,27,8,grad(-138,-111,'#ffb089',R,'#b80038'),N,6);
      beam(-18,-131,18,-131,W,4);
    });
    disc(0,7,111,'#164888',N,8);
    disc(0,0,111,grad(-111,111,W,C,'#4493dd','#c9f7ff'),N,6);
    disc(0,0,98,grad(-91,93,'#3562ce',N),N,5);
    disc(0,0,86,grad(-90,90,W,'#a4e7ff'),N,3);
    if(!broken){
      g.beginPath();g.moveTo(0,0);g.arc(0,0,85,-PI/2,-PI/2+turn*1.9);g.closePath();
      paint(grad(-88,20,'#ff9e35',R),null);
    }
    for(let i=0;i<40;i++)at(0,0,1,tau*i/40,()=>{
      beam(0,-79,0,i%5?-72:-61,N,i%5?2.6:6);
    });
    at(0,0,1,broken?-.88:turn*(tau+1.9)+shake(t)*.012,()=>{
      shape('M0-76L10 6L6 28H-6L-11 6Z',R,N,4);
      beam(0,-49,-2,-20,'#ffd6b0',3);
    });
    disc(0,0,14,Y,N,5);
    disc(-3,-4,4,W);
    arc(0,0,104,-2.75,-2.09,W,6);
    if(broken)shape('M-84-53L-46-24L-29-27L-15-12M10 14L28 35L27 55L66 81M69-73L55-52L58-37L25-13',null,N,4);
  }
  function timestop(c,t,hit){
    stage(c,()=>{
      if(!hit){
        const fly=pop(t,.015,.33);
        at(320,192,fly,0,()=>{
          for(const s of [-1,1])flip(s,()=>{
            at(56,0,.2+.8*pop(t,.17,.47),-.12,()=>{
              shape('M21-59L132-85L106-47L224-83L123 7L164-4L61 71L18 49Z',grad(-84,57,'#fffca2',Y,A,R),N,7);
              shape('M34-32L100-56L80-28L161-54L80 17L98 15L31 53Z',W,null);
              shape('M95 48L161 16L216-24L156 34Z',C,N,4);
            });
          });
          pulseRing(t,0,0,W,.84);
          at(0,-12*pulse(t,.1,.4)+10*kick(t),1+.09*kick(t),-.16+.48*(1-fly),()=>stopwatch(t,false));
          spray(t,0,-20,0,tau,C,1.15);
        });
        shine(t,232,107,2,23);shine(t,441,246,4,21);shine(t,416,68,1,13,Y);
      }else{
        const cut=ease(t,.39,.6);
        const gash='M-238 73L-12-12L-35-27L246-93L18 5L45 16Z';
        at(285-52*cut+shake(t),189+6*cut,.99,-.1,()=>{
          for(const s of [-1,1])at(10*s*cut,15*s*cut,1,-s*.13*cut,()=>{
            g.save();
            g.rotate(-.34);
            g.beginPath();g.rect(-190,s<0?-200:0,380,200);g.clip();g.rotate(.34);
            stopwatch(t,cut>.1);
            g.restore();
          });
        });
        at(323,176,.01+pop(t,.35,.52),-.12,()=>{
          alpha(1-.65*ease(t,.47,.87),()=>{
            shape(gash,R,N,6);
            shape('M-223 68L0-14L-17-24L203-76L5 0L31 15Z',Y,null);
          });
        });
        pulseRing(t,317,178,'#ff7d52');
        spray(t,307,180,-.32,tau*.86,R,1.26);
        at(407+90*(1-cut),170+shake(t),pop(t,.4,.63),-.14,()=>{
          shape('M-129-24L-62-47L-42-106L-11-60L63-106L59-61L141-52L105-3L150 28L91 44L98 102L32 76L-24 101L-32 64L-131 71L-101 31L-152 6Z',grad(-89,86,Y,'#ff610e','#be1839'),N,7);
          digits('−3',0,9,145,grad(-53,49,W,'#fff9d8','#ffd276'));
        });
        shine(t,465,76,0,24);shine(t,353,256,2,16);
      }
    });
  }
  function crest(t){
    const form='M0-122Q41-94 104-91Q123 72 0 129Q-123 72-104-91Q-41-94 0-122Z';
    at(0,8,1,0,()=>shape(form,'#204177',N,8));
    shape(form,grad(-118,126,'#fffead',Y,A,'#ffee67'),N,7);
    at(0,0,.87,0,()=>shape(form,grad(-118,126,W,C,B),N,6));
    at(0,0,.78,0,()=>{
      shape(form,grad(-110,120,'#1b9afa','#2449d0','#13226f'),N,4);
      g.save();
      g.clip(paths.get(form));
      g.fillStyle='#0cbcff63';g.fillRect(-114,-130,114,277);
      for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)hex(54*i,62*j+31*(i%2),36,null,'#8ceeff4d',2);
      const x=-200+470*span(t,.47,.94);
      at(x,0,1,.5,()=>{
        box(-24,-200,44,400,0,'#e9ffff8b',null);
        box(29,-200,9,400,0,'#ffffff64',null);
      });
      g.restore();
    });
    for(const s of [-1,1])flip(s,()=>{
      pin(94,-80);
      shape('M9-107Q49-85 79-84M95-58Q95-5 86 16',null,W,4);
    });
    pin(0,112);
    at(0,0,.94+.04*sin(11*t),0,()=>{
      shape('M0-77L17-22L64-12L21 10L0 77L-21 10L-64-12L-17-22Z',Y,N,6);
      shape('M0-67L0-7L-45-12L-13-17Z',W,null);
      shape('M0-7L47-10L16 7L0 64Z',A,null);
      shape('M0-25L13-8L0 13L-13-8Z',W,N,3);
    });
  }
  function strike(x,y,size,angle) {
    at(x,y,size,angle,()=>{
      shape('M-93-2L-18-47L-25-25L65-48L23-18L82-16L7 8L20 21L-28 23L-30 39Z',grad(-30,35,Y,R,'#b20a38'),N,5);
      shape('M-78-2L-24-32L-32-12L29-29L-3-7L34-7L-27 10L-35 24Z','#fff88d',null);
      shape('M-71-3L-35-12L-46-4L-23-3L-39 8Z',W,null);
    });
  }
  function shield(c,t,hit){
    stage(c,()=>{
      if(!hit) {
        const s=pop(t,.02,.37);
        at(320,173,s*(1+.13*kick(t)),0,()=>{
          aura(0,0,206,'#0efcf3');
          for(let k=0;k<12;k++){
            const a=k*PI/6+.13*t;
            const r=157+12*sin(12*t+3*k);
            at(r*cos(a),r*.81*sin(a),pop(t,k*.02,.41),a+t,()=>{
              hex(0,0,26,'#136ee199',C,3); hex(0,0,19,null,'#ffffff88',2);
            });
          }
          pulseRing(t,0,0,C);
          const a=span(t,.03,.4);
          at(0,111*(1-s)+5*sin(t*13),1,-.15+.4*(1-a),()=>{
            g.scale(.16+.84*abs(cos(PI*a)),1);crest(t);
          });
          spray(t,0,0,0,tau,C,1.13);
        });
        shine(t,214,106,1,28);shine(t,427,235,3,17);shine(t,370,83,4,14,Y);
      }else{
        const deflect=ease(t,.415,.94);
        const wind=span(t,.1,.425)**2;
        const impact=kick(t);
        const cx=342,cy=177;
        at(cx-24*impact,cy,1,0,()=>{
          for(let i=-3;i<=3;i++)for(let j=0;j<2;j++){
            const depth=pop(t,.08+.05*abs(i)+.04*j,.43+.03*j);
            if(depth>0)hex(-60*j-6*i*i,i*68+34*j,39*depth,'#2bfbff44',C,3.4);
          }
          alpha(.85,()=>{
            arc(-192,0,218,-.75,.75,C,10);
            arc(-192,0,218,-.75,.75,W,3);
            arc(-192,0,232,-.6,.6,'#70faff',3);
          });
        });
        at(225+shake(t)-20*impact,173,pop(t,.01,.29),.16+.23*impact,()=>{
          g.scale(.9,1);
          crest(t);
        });
        if(t<.42)strike(745-296*wind,97+78*wind,1.05,-.23);
        else{
          for(const s of [-1,1]){
            const a=.45+deflect*.18;
            const x=395+172*deflect,y=cy+s*(19+99*deflect);
            alpha(.82,()=>beam(cx+22,cy,x,y,s<0?Y:'#ff8c43',5-4*deflect));
            strike(x,y,.83-.21*deflect,PI+s*a);
          }
        }
        pulseRing(t,370,cy,C,.83);
        spray(t,370,cy,0,PI*1.05,R,1.3);
        at(369-15*impact,cy,1,0,()=>{
          glint(0,0,88*pulse(t,.405,.62)+20*deflect,.11,Y);
          glint(0,0,54*pulse(t,.405,.67)+10*deflect,.21,W);
        });
        shine(t,167,71,2,18);shine(t,286,252,4,17);
      }
    });
  }
  Object.assign(scenes,{delay5,slow2x,timestop,shield});
})();

// Illusions, drawn as independent props bouncing on the same stage.
(() => {
  const ink='#0a1642', gold='#ffdb43', sky='#5be8ff', red='#ff4735', white='#fffdee', blue='#243aca';
  const {sin,cos,PI,abs}=Math;
  const f=(t,a,b)=>Math.min(1,Math.max(0,(t-a)/(b-a)));
  const ease=(t,a,b)=>.5-.5*cos(PI*f(t,a,b));
  const pop=(t,a,b)=>{let v=f(t,a,b)-1;return 1+2.6*v*v*v+1.6*v*v};
  const jump=(t,a,b)=>sin(PI*f(t,a,b));
  function at(c,x,y,s,r,fn){
    if(s<.001)return;c.save();c.translate(x,y);c.scale(s,s);c.rotate(r);fn();c.restore();
  }
  function draw(c,col,edge,w=6){
    if(col){c.fillStyle=col;c.fill()}
    if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke()}
  }
  function path(c,points,col,stroke,w){
    c.beginPath();for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);c.closePath();draw(c,col,stroke,w);
  }
  function box(c,x,y,w,h,r,col,edge,lw){
    c.beginPath();c.roundRect(x,y,w,h,r);draw(c,col,edge,lw)
  }
  function oval(c,x,y,rx,ry,col,edge,lw){
    c.beginPath();c.ellipse(x,y,rx,ry,0,0,2*PI);draw(c,col,edge,lw)
  }
  function grad(c,y1,y2,...cs){
    const g=c.createLinearGradient(0,y1,0,y2);cs.forEach((col,i)=>g.addColorStop(i/(cs.length-1),col));return g;
  }
  function text(c,label,x,y,size,fill,edge,w=5){
    c.font='900 '+size+'px "Yu Gothic UI","Yu Gothic",Meiryo,sans-serif';c.textBaseline='middle';c.textAlign='center';
    if(edge){c.strokeStyle=edge;c.lineWidth=w;c.strokeText(label,x,y)}
    c.fillStyle=fill;c.fillText(label,x,y);
  }
  function sparkle(c,x,y,s,a=0,col=white){
    at(c,x,y,s,a,()=>path(c,[0,-1,.16,-.19,.79,0,.16,.19,0,1,-.16,.19,-.79,0,-.16,-.19],col))
  }
  function gleam(c,t,range=200){
    const x=range*(f(t,.49,.9)*2-1);
    for(const dx of [0,55])path(c,[x+dx,-180,x+dx+38,-180,x+dx-118,180,x+dx-156,180],dx?'#ffffff47':'#ffffff95')
  }
  function flare(c,t,color){
    const v=f(t,.38,.78);if(v===0||v===1)return;
    for(let i=0;i<20;i++){
      const a=i*PI/10+.04;const r=70+200*(1-(1-v)**2);
      at(c,r*cos(a),r*sin(a)*.63,Math.sqrt(sin(PI*v)),a,()=>path(c,[-25,-4,25+i%3*14,-2,-20,5],i%3?color:white))
    }
  }
  function frame(c,t,inside){
    const wobble=jump(t,.39,.62)*sin(t*102)*5;
    at(c,320+wobble,177-4*sin(PI*t),1+.045*jump(t,.36,.55),0,inside);
  }
  // A rotating gimbal with the two lenses of a pair of goggles.
  function goggles(c,t){
    const angle=-.16-.96*(1-ease(t,.01,.29))+.19*jump(t,.24,.48);
    at(c,0,3,pop(t,0,.31),angle,()=>{
      for(const side of [-1,1]){
        at(c,side*174,0,1,side*PI/2,()=>{
          box(c,-34,-21,68,44,12,red,ink);box(c,-24,-12,48,12,4,'#ff9878');
        })
      }
      box(c,-171,-80,342,165,55,ink,ink);
      box(c,-170,-85,340,157,56,grad(c,-85,70,white,'#9cbbfa','#576bb5'),ink);
      box(c,-153,-68,306,126,48,ink,ink);
      for(const side of [-1,1]){
        const py=cos(ease(t,.24,.56)*PI);
        at(c,side*77,-6,1,0,()=>{
          oval(c,0,0,60,57,grad(c,-57,57,'#001777','#145de1',sky),sky,4);
          c.save();c.clip();gleam(c,t,180);c.restore();
          c.scale(1,py*side);path(c,[0,-41,36,-2,14,-2,14,34,-14,34,-14,-2,-36,-2],side<0?gold:white,ink,4)
        })
      }
      box(c,-20,-36,40,59,14,red,ink,5);box(c,-14,-30,28,12,6,'#ffa896');
      sparkle(c,128,-70,27+10*sin(t*8),t*.25)
    })
    for(const side of [-1,1])at(c,0,0,pop(t,.24,.58),.1*side+PI*(side<0)+ease(t,.29,.67)*PI,()=>{
      c.beginPath();c.moveTo(-92,-108);c.quadraticCurveTo(-27,-149,76,-118);draw(c,null,ink,21);draw(c,null,gold,11);
      path(c,[58,-144,113,-105,50,-96],gold,ink,5);
    });
  }
  function glass(c,t){
    at(c,0,0,pop(t,0,.31),-.68+1.16*ease(t,.03,.43)-.12*jump(t,.41,.65),()=>{
      box(c,-19,45,38,121,15,grad(c,45,160,gold,'#ff9f13',gold),ink);
      for(let j=0;j<3;j++)box(c,-19,89+18*j,38,6,3,'#ba520f');
      box(c,-32,68,64,22,8,gold,ink,5);
      oval(c,0,-34,116,131,'#ae5208',ink,8);
      oval(c,0,-39,116,129,grad(c,-168,90,'#fff9b8',gold,'#ff8d10',gold),ink,6);
      oval(c,0,-39,96,110,grad(c,-140,65,white,sky,'#4164eb','#081453'),ink,7);
      c.save();c.clip();
      path(c,[-112,28,75,-146,107,-104,-68,63],'#fff7');
      path(c,[-139,22,37,-147,52,-138,-120,30],'#fff5');
      gleam(c,t);c.restore();
      at(c,0,-39,1,-.23,()=>{
        c.scale(cos(PI*ease(t,.17,.5)),1);
        text(c,'?',0,2,112,white,ink,10)
      });
      for(const side of [-1,1])oval(c,105*side,-35,9,14,'#ff5376',ink,4);
      sparkle(c,-84,-109,32+14*sin(t*9));sparkle(c,73,49,20+9*cos(t*11));
    });
    for(const side of [-1,1])at(c,side*(146+33*ease(t,.31,.51)),0,pop(t,.25,.58),0,()=>{
      c.scale(side,1);
      path(c,[55,0,-4,-42,-4,-16,-46,-16,-46,16,-4,16,-4,42],gold,ink);
    });
  }
  // A real question samples the same vertical/horizontal reflection as the player board.
  function panel(c,t,axis,match){
    const turn=ease(t,.18,.64);
    const edge=cos(PI*turn);
    const squash=sin(PI*turn);
    const light=axis==='y'?gold:sky;
    for(const side of [-1,1])at(c,0,0,pop(t,.16,.45),axis==='y'?side*PI/2:side<0?PI:0,()=>{
      const x=(axis==='y'?117:213)+14*sin(t*16);
      path(c,[x+32,0,x,-22,x+3,-7,x-25,-7,x-25,7,x+3,7,x,22],light,ink,4)
    });
    at(c,0,0,pop(t,0,.18),-.048+.29*squash,()=>{
      const sx=axis==='x'?edge:1,sy=axis==='y'?edge:1;
      box(c,-200*abs(sx)-7,-98*abs(sy)-7,400*abs(sx)+14,196*abs(sy)+20,12,'#768de9',ink,6);
      c.transform(sx,.10*squash*sy,-.15*squash*sx,sy,0,0);
      box(c,-198,-99,396,198,17,white,ink,6);
      box(c,-181,-82,362,49,9,blue);
      text(c,match?'問題文':'第 1 問',0,-56,match?35:27,white);
      text(c,match?'クイズ？':'日本で一番高い山は？',0,9,match?61:33,ink,ink,1);
      for(let k=-1;k<=1;k++)box(c,k*120-52,52,104,26,6,k===0?light:'#b5c8fb');
      c.save();box(c,-195,-95,390,187,15,null);c.clip();gleam(c,t,310);c.restore();
    });
    if(axis==='x'){
      for(let j=0;j<13;j++){
        const angle=(j+.3)*PI*2/13;
        const r=80+ease(t,.34,.79)*(181+j%3*19);
        at(c,cos(angle)*r,sin(angle)*r*.57,jump(t,.35,.96),j+t*3,()=>{
          path(c,[-10,-22,17,-5,-6,17],'#8febffde',white,2);path(c,[-10,-22,2,-9,-6,17],'#297be7')
        })
      }
    }else for(const side of [-1,1])at(c,side*229,0,pop(t,.25,.6),PI*turn,()=>{
      oval(c,0,0,16,16,gold,ink);box(c,-8,-3,16,6,2,ink)
    });
    sparkle(c,187,-102,29*pop(t,.6,.78));
  }
  function camera(c,t){
    at(c,0,14+12*jump(t,.37,.51),pop(t,0,.29),-.12+.08*jump(t,.34,.56),()=>{
      box(c,73,-117+12*jump(t,.34,.46),60,34,9,red,ink);
      box(c,-90,-139,167,89,15,'#697cdc',ink);
      box(c,-77,-126,141,55,8,white,ink,4);
      for(let i=0;i<7;i++)box(c,-60+i*17,-120,5,32,2,'#b7ddff');
      box(c,-161,-89,322,208,29,'#35467b',ink,9);
      box(c,-161,-94,322,196,24,grad(c,-94,110,white,'#bddbff','#7792dc'),ink,6);
      box(c,-161,-34,322,114,9,red,ink,6);
      for(let i=0;i<3;i++)box(c,109+i*12,-12,6,66,3,'#991c3b');
      oval(c,-125,-62,12,12,gold,ink,4);
      at(c,-8,9,1+.13*jump(t,.32,.54),t*.34,()=>{
        oval(c,0,0,96,96,ink);
        oval(c,0,-4,84,84,'#455ba2',white,4);
        oval(c,0,-4,68,68,grad(c,-65,55,'#12255f','#1462dc',sky),ink,7);
        for(let j=0;j<7;j++){
          c.rotate(PI*2/7);
          path(c,[0,-57,38,-43,11,-14,3,-14,-19,-40],'#191c598e')
        }
        oval(c,0,-2,38-28*jump(t,.31,.49),38-28*jump(t,.31,.49),ink,sky,4);
        oval(c,-26,-29,18,14,'#ffffffc9');oval(c,29,28,7,7,white);
      });
      sparkle(c,-9,-102,34+121*jump(t,.35,.55),0,gold);
      sparkle(c,-9,-102,29+91*jump(t,.36,.55),.51)
    });
    const a=jump(t,.35,.62); if(a>0)path(c,[-33,-101,-278*a,-239,280*a,-239,22,-101],'#fff3a89e')
  }
  function flashText(c,t,match){
    const boom=jump(t,.39,.61);
    at(c,0,0,.96+boom*.055,0,()=>{
      box(c,-217,-102,434,210,18,'#f8a21c',ink,8);
      box(c,-217,-110,434,206,17,'#fff8df',ink,7);
      box(c,-190,-87,380,55,11,ink);
      text(c,match?'問題文':'第 1 問',0,-60,30,white);
      const q=match?'全文表示':'日本で一番高い山は？';
      text(c,t<.04?'':t<.52?q:q.slice(0,Math.floor(f(t,.59,1)*q.length)),-4,22,match?58:36,ink,ink,1.5);
      if(t>.52)box(c,-157,65,316*f(t,.59,1),6,3,red);
      const shutter=jump(t,.43,.65);
      if(shutter)for(const side of [-1,1])at(c,0,-6,1,side<0?PI:0,()=>{
        box(c,-218,-105,436,107*shutter,12,blue,ink,4);
        box(c,-174,-105+87*shutter,348,6,3,sky)
      });
      for(const side of [-1,1]){
        for(const k of [-1,1])at(c,side*235,k*121,1,0,()=>{
          c.scale(-side,-k);path(c,[0,0,47,0,47,8,8,8,8,44,0,44],gold,ink,3)
        }
        )
      }
      const x=166-330*f(t,.18,.52);
      if(t<.53)box(c,x,-98,12,183,6,'#ffd0449e');
    });
    at(c,154,-105,pop(t,0,.19),-.08,()=>{
      box(c,-72,-36,144,72,13,red,ink);
      text(c,'1秒',0,2,43,white,ink,3)
    })
  }
  function effect(use,hitArt,color){
    return (c,t,hit,match)=>frame(c,t,()=>{
      flare(c,t,color);
      (hit?hitArt:use)(c,t,match)
    });
  }
  Object.assign(scenes,{
    flip:effect(goggles,(c,t,match)=>panel(c,t,'y',match),gold),
    mirror:effect(glass,(c,t,match)=>panel(c,t,'x',match),sky),
    flash:effect(camera,flashText,white)
  });
})();

/* Score transfer illustrations. Geometry is in a 640 × 360 design space.
 * Each frame depends only on the public preview controls (time and side).
 */
(() => {
  'use strict';

  const ink = '#0b153c', paper = '#fffefd', aqua = '#5be8ff', blue = '#3454db';
  const gold = '#ffdb43', orange = '#ff8a1e', red = '#ff4735', ruby = '#ba1642';
  const { PI, sin, cos } = Math;
  const TAU = PI * 2;
  const clip = x => Math.max(0, Math.min(1, x));
  const part = (t, start, end) => clip((t - start) / (end - start));
  const ease = (t, start, end) => .5 - .5 * cos(PI * part(t, start, end));
  const out = (t, start, end) => 1 - (1 - part(t, start, end)) ** 3;
  const pop = (t, start, end) => {
    const d = part(t, start, end) - 1;
    return 1 + 2.5 * d ** 3 + 1.5 * d ** 2;
  };
  const bump = (t, start, end) => sin(PI * part(t, start, end));
  const impact = t => bump(t, .39, .53);
  const sway = t => sin(7 * t) * 3;

  function at(c, x, y, scale, angle, fn) {
    if (scale <= .001) return;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(scale, scale);
    fn();
    c.restore();
  }
  function gradient(c, y0, y1, ...colors) {
    const g = c.createLinearGradient(0, y0, 0, y1);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  function color(c, d, fill, edge = ink, width = 6) {
    if (fill) { c.fillStyle = fill; c.fill(d); }
    if (edge) { c.lineWidth = width; c.strokeStyle = edge; c.stroke(d); }
  }
  const path = (c, d, ...args) => color(c, new Path2D(d), ...args);
  function oval(c, x, y, w, h, ...args) {
    const d = new Path2D();
    d.ellipse(x, y, w, h, 0, 0, TAU);
    color(c, d, ...args);
  }
  function tile(c, x, y, w, h, r, ...args) {
    const d = new Path2D();
    d.roundRect(x, y, w, h, r);
    color(c, d, ...args);
  }
  function gleam(c, x, y, k, a = 0, tint = paper) {
    at(c, x, y, k, a, () => path(c,'M0 -24 Q2 -2 20 0 Q2 2 0 24 Q-2 2 -20 0 Q-2 -2 0 -24Z',tint,null));
  }
  function shine(c, t, x, y, radius, n = 7) {
    for (let i = 0; i < n; i++) {
      const a = TAU * i / n + t * .34;
      const s = (.56 + .4 * sin(14 * t + 4 * i)) * out(t,.16,.47);
      gleam(c, x + cos(a) * radius, y + sin(a) * radius * .76, s, a * .3, i % 2 ? gold : paper);
    }
  }
  function scatter(c, t, x, y, tint) {
    const k = out(t, .39, .89);
    if (!k || k >= 1) return;
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4;
      const r = 20 + (112 + 117 * Math.abs(sin(i * 4.17))) * k;
      at(c, x + r * cos(a), y + .8 * r * sin(a) + 34 * k * k, sin(PI * k), a + 4 * k, () =>
        path(c, 'M-17 -5L24 -2L-8 8Z', [tint, paper, gold][i % 3], null));
    }
  }
  function boom(c, x, y, scale, t) {
    at(c, x, y, scale, .2 * t, () => {
      const rays = new Path2D();
      for (let i = 0; i < 32; i++) {
        const r = i % 2 ? 78 : i % 4 ? 136 : 169;
        rays.lineTo(r * cos(TAU * i / 32), r * .82 * sin(TAU * i / 32));
      }
      rays.closePath();
      color(c, rays, gold, ink, 6);
      c.scale(.82, .82);
      color(c, rays, orange, null);
    });
  }
  // The numerals stay the same on every browser, including offline previews.
  const digits = {
    '1': 'M-31 -30 L-9 -50 H15 V26 H31 V50 H-30 V26 H-12 V-15 L-31 -4Z',
    '2': 'M-36 -17 Q-36 -51 1 -51 Q36 -51 36 -22 Q36 -4 12 11 L-9 26 H36 V50 H-36 V27 Q-36 11 -7 -7 Q10 -17 10 -22 Q10 -30 0 -30 Q-10 -30 -10 -17 Z',
    '5': 'M-30 -50 H32 V-28 H-9 L-11 -14 Q-3 -19 9 -19 Q37 -19 37 14 Q37 52 0 52 Q-36 52 -36 21 H-10 Q-9 31 0 31 Q12 31 12 15 Q12 2 1 2 Q-8 2 -10 8 H-34Z',
    '8': 'M-24 -3 C-48 -22 -32 -52 0 -52 C32 -52 48 -22 24 -3 C50 11 40 52 0 52 C-40 52 -50 11 -24 -3Z M-10 -21C-10 -8 10 -8 10 -21C10 -34 -10 -34 -10 -21Z M-12 18C-12 35 12 35 12 18C12 2 -12 2 -12 18Z'
  };
  function points(c, value, x, y, scale, angle, fill = paper) {
    at(c, x, y, scale, angle, () => {
      c.transform(1, 0, -.08, 1, 0, 0);
      const signed = value.length === 2;
      const face = new Path2D();
      face.addPath(new Path2D(digits[value.slice(-1)]), new DOMMatrix().translate(signed ? 36 : 0, 0));
      if (signed) {
        face.rect(-75, -10, 64, 20);
        if (value[0] === '+') face.addPath(new Path2D('M-53 -32H-33V32H-53Z'));
      }
      c.save();
      c.translate(0, 7);
      color(c, face, ink, ink, 12);
      c.restore();
      color(c, face, ink, ink, 10);
      color(c, face, fill, null);
    });
  }
  function coin(c, x, y, size, rotation, spin = 0) {
    at(c, x, y, size, rotation, () => {
      c.scale(.1 + .9 * Math.abs(cos(spin)), 1);
      oval(c, 0, 9, 57, 57, '#ce5618', ink, 6);
      for (let k = -3; k <= 3; k++) {
        const cy = Math.sqrt(54 ** 2 - (14 * k) ** 2);
        tile(c, 14 * k - 2, cy - 4, 5, 14, 2, gold, null);
      }
      oval(c, 0, 0, 57, 57, gradient(c, -55, 55, '#fff596', gold, orange), ink, 6);
      oval(c, 0, 0, 43, 43, gradient(c,-42,48, orange, gold, '#fff696'), '#b9521b', 4);
      path(c,'M-46 -18Q-35 -43 -13 -48 M-4 -49L3 -49',null,paper,5);
      path(c,'M0 -29L8 -10L29 -8L13 6L18 27L0 15L-18 27L-13 6L-29 -8L-8 -10Z', '#fffbce','#df6814',4);
    });
  }
  function crown(c, x, y, size, angle) {
    at(c, x, y, size, angle, () => {
      path(c, 'M-80 -29L-36 -3L0 -50L36 -3L80 -29L59 35H-59Z', gradient(c,-44,33,'#fff899', gold, orange),ink,7);
      path(c,'M-68 -16L-50 22H-30L-37 -1ZM68 -16L50 22H30L37 -1Z','#ec7618',null);
      for (const dx of [-80,0,80]) oval(c, dx, dx ? -31 : -52, 10,10, gold, ink, 5);
      tile(c,-64,23,128,19,9, gold,ink,6);
      path(c,'M0 -24L18 -2L0 19L-18 -2Z',red,ink,4);
      path(c,'M0 -16L-10 -3H0Z',paper,null);
    });
  }
  function cat(c, x, y, scale, t, wink) {
    at(c, x, y, scale, -.12 + .06 * sin(8 * t), () => {
      // Ribbon runs behind the hood, with a delayed flutter at the free ends.
      at(c, -61,62,1,.14*sin(16*t), () => {
        path(c,'M0 -6 Q-51 -2 -112 -34 L-91 -3 L-120 12 Q-55 39 0 15Z',red);
        path(c,'M-8 2 Q-47 15 -78 55L-50 47L-45 68Q-12 26 11 18Z',ruby);
      });
      path(c,'M-64 124Q-77 48 -8 47Q55 42 66 119Q12 146 -64 124Z', '#23377c');
      path(c,'M-68 53Q-4 78 66 50L58 86Q5 106 -62 87Z',gradient(c,51,90,'#ff8364',red,ruby));
      path(c,'M-89 -43L-88 -103L-35 -81Q6 -94 41 -81L94 -104L94 -39C136 86 -130 130 -89 -43Z',gradient(c,-96,84,'#5263d3','#1d2b76','#11173c'),ink,8);
      path(c,'M-76 -83L-54 -74L-76 -60ZM82 -85L62 -75L82 -61Z',aqua,null);
      path(c,'M-64 -17Q1 -59 91 -31C113 33 36 45 -29 35Q-68 32 -64 -17Z',ink,'#637fea',4);
      for (const dx of [-20,56]) {
        const blink = wink && t > .5 ? bump(t, .51,.72) : 0;
        oval(c,dx,0,11,2 + 18 * (1 - blink),gold,null);
        oval(c,dx + 4,-6,4,4 * (1-blink),paper,null);
      }
      path(c, 'M9 15L18 21L27 13 M-57 17L-93 9M-55 32L-94 37M80 15L113 2M79 27L113 28', null,aqua,4);
      path(c, 'M-64 -49Q-38 -73 4 -73',null,'#a7cbff',5);
    });
  }
  function steal_stealth(c,t,hit) {
    const leap = out(t,.07,.47);
    if (!hit) {
      at(c,399,143,1,.12, () => {
        path(c,'M-122 40C-171 -84 -35 -148 40 -87C-39 -84 -69 17 5 63Q-71 115 -122 40Z', '#748afe',ink,5);
        gleam(c,110,-70,1.1,t);
        gleam(c,-36,-13,.65,-t,gold);
      });
      const x = 84 + 165 * leap;
      cat(c, x, 166 + 76 * (1-leap) - 36 * bump(t,.09,.47) + sway(t), 1.11,t,false);
      const reach = pop(t,.23,.54);
      at(c, x + 59, 251, reach, -.15, () => {
        path(c,'M-14 -19 Q29 -25 85 -20C99 -36 122 -44 128 -35Q134 -28 121 -18C148 -28 160 -1 126 15Q113 27 80 19H-12Z',gradient(c,-20,21,'#586ddd','#202655'));
        tile(c,60,-26,26,51,7,red,ink,5);
      });
      coin(c,451,151-17*impact(t)+sway(t),1,-.24,.21*t);
      crown(c,450,64+sway(t),.47,.17);
      shine(c,t,451,146,112,5);
    } else {
      const k = ease(t,.22,.57);
      cat(c, 260 - 56 * k, 320 - 151 * leap, 1.04, t,true);
      at(c,383,221, .92 * pop(t,0,.38), .09, () => {
        path(c,'M-65 -52Q-101 -104 -71 -117L-22 -90L15 -128L45 -87L97 -107L59 -44Q174 100 29 102C-165 123 -138 13 -65 -52Z',gradient(c,-93,110,'#6c8dff',blue,'#17287b'),ink,8);
        tile(c,-78,-64,150,24,12,gold,ink,6);
      });
      coin(c,530 - 157*k, 73 + 72*k - 64*sin(PI*k),.77,-.21,k*TAU);
      scatter(c,t,371,130,aqua);
      points(c,'+1',383,255,1.04*pop(t,.42,.63),-.11,gold);
      shine(c,t,375,184,169);
    }
  }
  function steal_loud(c,t,hit) {
    const thump = impact(t) + .41 * bump(t,.59,.75);
    if (!hit) {
      const swing = pop(t,0,.38);
      at(c, 264 - 24*thump, 180 + 129*(1-swing) + sway(t),.82+.18*swing,-.12-.14*thump,() => {
        for (let i = 0; i < 3; i++) {
          const k = out(t, .34 + i*.06, .65 + i*.06);
          at(c, 132 + (51*i + 42) * k, -8, k,0,()=>{
            path(c, 'M0 -82 Q69 -4 0 80', null,ink,27);
            path(c, 'M0 -82 Q69 -4 0 80', null, i===1 ? paper : gold,16);
          });
        }
        path(c,'M-96 14L-45 10L-27 105Q-30 128 -77 116Z',gradient(c,21,100,'#6182ff',blue,'#243984'),ink,8);
        tile(c,-147,-43,97,83,23,blue,ink,8);
        tile(c,-121,-26,28,54,10,ink,null);
        path(c,'M-101 -40Q-26 -33 81 -116V104Q-16 41 -101 39Z', gradient(c,-100,98,'#fffed7', paper,'#a1c7ff'),ink,8);
        path(c,'M-29 -57L-22 48L-3 52L-7 -68Z',red,null);
        tile(c,-109,-46,42,91,10,gradient(c,-36,38,'#ff9670', red,ruby),ink,7);
        oval(c,84,-7,58,121,gradient(c,-121,116,'#ff9475',red,ruby),ink,8);
        oval(c,95,-7,40,94,gradient(c,-102,88,'#851843',ink),ink,5);
        path(c,'M63 -42L105 -29C133 -20 131 10 104 15L60 23Z',gold,ink,5);
        oval(c,106,-7,12,21,orange,ink,4);
        path(c,'M42 -57Q49 -104 78 -112',null,paper,7);
        scatter(c,t,209,-3,gold);
      });
    } else {
      const take = pop(t,.39,.73);
      for (let i=0; i<3; i++) {
        const k = out(t,i*.09,.44 + i*.07);
        at(c, 14 + 251*k - i*69, 181, .6 + .5*k,0,() => {
          path(c,'M-57 -98L-3 -98L52 0L-3 98H-57L-13 0Z',i===1 ? orange : gold,ink,7);
        });
      }
      const x = 331 + 14*thump;
      boom(c,x,197, take, t);
      scatter(c,t,x,186,orange);
      crown(c, x - 28* take,136 - 62 * take - 31 * bump(t,.39,.7),1.03,-.12 - take * .24);
      coin(c, x + 181*take,197 - 22*take - 84*bump(t,.39,.72),1.19-.34*take,.48*take,TAU*take);
      points(c,'-1',x,202,1.6 * take,-.09);
      gleam(c, x + 228, 128, take, t);
    }
  }
  function scope(c, x, y, k, t, r) {
    at(c,x,y,k,r,()=>{
      oval(c,0,0,116,116,'#0ddcf81a',ink,21);
      oval(c,0,0,116,116,null,aqua,10);
      for (let i=0;i<24;i++) {
        const main = i%6===0;
        path(c, main ? 'M0 -136V-72' : 'M0 -99V-91', null, main ? paper : aqua,main?7:3);
        c.rotate(TAU/24);
      }
      c.rotate(-r);
      const move = ease(t,.06,.43);
      for (let j=0;j<4;j++) {
        at(c, 0, -60 - 23*(1-move), 1,0,() =>
          path(c, 'M-13 -8L0 6L13 -8Z', gold, ink, 3));
        c.rotate(PI/2);
      }
    });
  }
  function snipe(c,t,hit) {
    if (!hit) {
      const k = ease(t,.06,.42);
      const cx = 320 + 165 * sin(PI * (k-.5)) * (1-k);
      const cy = 179 - 64 * sin(PI*k) + 6*cos(t*11)*(1-k);
      for (let i=0;i<7;i++) {
        const y = 42 * i + 54;
        path(c,'M83 '+y+'H557', null,'#64dffe40',2);
      }
      for (const side of [-1,1]) {
        at(c,320,179,1,0,()=>{
          c.scale(side,1);
          const dx = 93*(1-k);
          c.translate(dx,0);
          path(c,'M143 -66H175V-34 M143 66H175V34 M158 0H232', null, aqua,5);
          path(c,'M205 -18L180 0L205 18Z',gold,ink,3);
        });
      }
      coin(c, 293 - 73 * (1-k), 190, .86,-.36,PI*k);
      coin(c, 346 + 73 * (1-k), 163, .86,.36,PI*k);
      scope(c,cx,cy,1.08 - .16*impact(t),t,(1-k)*1.93);
      scatter(c,t,cx,cy,aqua);
      gleam(c,383,83,.7+.4*cos(17*t),t);
    } else {
      const cut = pop(t,.39,.69);
      const x=320 + 9*impact(t);
      at(c,x,181,.83 + .17*out(t,0,.36),-.21,()=>{
        oval(c,0,0,145,145,blue,ink,9);
        oval(c,0,0,121,121,red,paper,15);
        oval(c,0,0,70,70,red,paper,23);
        for(const s of [-1,1]) {
          c.save();c.scale(s,s);
          const shot=out(t, .24+(s+1)*.03,.44+(s+1)*.03);
          c.translate(-595*(1-shot),-16);
          path(c,'M-420 -72L60 0L-420 14L-206 -26Z',ruby,ink,5);
          path(c,'M-420 -52L60 0L-420 -8L-206 -25Z',gold,null);
          path(c,'M-360 -36L60 0L-360 -27Z',paper,null);
          c.restore();
        }
      });
      for (const side of [-1,1]) {
        coin(c,x + side*(28 + 184*cut),180 - side*(17 + 35*cut)-83*bump(t,.41,.68),.88,side*cut,TAU*cut);
      }
      boom(c,x,180,.86*cut,t);
      scatter(c,t,x,180,red);
      points(c,'-2',x,180,1.47*cut,-.12);
    }
  }
  function tax_leader(c,t,hit,match) {
    if (!hit) {
      const strike = ease(t,.23,.42);
      const bounce = bump(t,.42,.65);
      const y = 251 + 9*impact(t);
      at(c,248,y,1,0,()=>{
        oval(c,0,41,154,23,'#09104277',null);
        tile(c,-142,-6,284,45,20,gradient(c,-5,39,blue,'#131d52'),ink,7);
        oval(c,0,0,142,38,gradient(c,-38,37,'#a8ceff',blue),ink,7);
        oval(c,0,0,117,26,'#1a276e',aqua,4);
      });
      boom(c,248,y,impact(t)*1.09,t);
      scatter(c,t,248,y,gold);
      at(c,253+(1-strike)*61, y-89-96*(1-strike)-55*bounce,1,.69*(1-strike)-.19*bounce-.15,()=>{
        // Gold official seal on the face of a heavy lacquered gavel.
        tile(c,41,-20,234,47,16,gradient(c,-20,27,'#7198ff',blue,'#131951'),ink,8);
        tile(c,243,-30,38,67,12,gold,ink,7);
        tile(c,-76,-75,152,150,14,gradient(c,-75,75,'#ff9069',red,ruby),ink,8);
        for (const dy of [-90,58]) {
          tile(c,-93,dy,186,31,9,gradient(c,dy,dy+31,'#fff4a0',gold,orange),ink,7);
          path(c,'M-77 '+(dy+9)+'h94',null,paper,4);
        }
        crown(c,0,1,.64,0);
        gleam(c,-75,-68,.7+.44*sin(16*t),.4);
      });
      for (const side of [-1,1]) at(c,249,y-23,1,0,()=>{
        c.scale(side,1);
        at(c,147,1,pop(t,.39,.57),.12,()=>path(c,'M-12 0L38 -50L39 -21L85 -42L34 5L27 -12Z',gold,ink,4));
      });
    } else {
      const exit = ease(t,.38,.75);
      const lift = 143+28*exit+19*impact(t);
      const n = match ? match.amount : 2;
      const recipients = n === 1 ? [1] : [-1,1];
      for (const side of recipients) {
        at(c,320,0,1,0,()=>{
          c.scale(side,1);
          const tint = side<0 ? aqua : gold;
          path(c,'M49 154Q182 31 207 211',null,'#101749',13);
          path(c,'M49 154Q182 31 207 211',null,tint,6);
          path(c,'M184 202L209 228L229 197Z',tint,ink,4);
          tile(c,142,243,137,49,16,gradient(c,243,294,tint,blue),ink,7);
          oval(c,210,243,68,16,ink,tint,5);
        });
      }
      at(c,320,lift,1-.07*impact(t),-.04,()=>{
        crown(c,0,-74,.88,0);
        tile(c,-94,-30,188,129,20,gradient(c,-31,100,'#ff8762',red,ruby),ink,8);
        tile(c,-79,-15,158,98,12,null,'#ffd7a2',3);
        tile(c,-57,-39,114,19,9,ink,null);
        if (n) points(c,'-' + n,0,35,.79*pop(t,.4,.64),-.09);
        else coin(c,0,35,.68,0);
      });
      for (const s of recipients) {
        const k = ease(t,.28+(s+1)*.05,.64+(s+1)*.05);
        const x = 320 + s*(35 + 175*(1-(1-k)**2));
        const y = lift - 31 + 43*k - 93*sin(k*PI);
        coin(c,x,y,.73,.15*s,TAU*k);
        if (n) points(c,'+1',320+s*210,88,.66*pop(t,.50+(s+1)*.04,.76+(s+1)*.04),s*.08,gold);
        scatter(c,t-.18,x,218,s<0?aqua:gold);
      }
    }
  }

  function card(c,x,y,k,a,leading,faceUp,match) {
    at(c,x,y,k,a,()=>{
      const border = leading ? gold : aqua;
      tile(c,-81,-103,162,223,18,ink,ink,7);
      tile(c,-81,-112,162,223,18,gradient(c,-112,110,paper,border),ink,7);
      tile(c,-67,-97,134,195,10,
        gradient(c,-97,99,...(leading ? ['#ff9262',red,ruby] : [aqua,blue,'#2b277a'])),ink,4);
      path(c,'M-63 -20L16 -94H57L-63 22ZM-63 42L63 -74V-55L-63 61Z','#ffffff33',null);
      if (faceUp) {
        if (leading) crown(c,0,-70,.37,0);
        else path(c,'M-23 -49L3 -89H24L7 -69H24L-12 -40L-5 -59Z',gold,ink,4);
        if (!match) points(c, leading?'8':'5',0,13,1.04,0);
        else if (leading) crown(c,0,13,.64,-.08);
        else coin(c,0,14,.73,.23);
        for (const dx of [-36,0,36]) gleam(c,dx,82,.36,0,border);
      } else {
        path(c,'M0 -60L48 0L0 60L-48 0Z',border,ink,6);
        gleam(c,0,0,1.55);
      }
    });
  }
  function swap_leader(c,t,hit,match) {
    if (!hit) {
      const change = ease(t,.22,.62);
      const spin = PI * change;
      // The two cards follow opposite halves of an ellipse and trade depth.
      for (const s of [-1,1]) {
        at(c,320,180,1,spin+(s===1?0:PI),()=>{
          const d='M-218 39 Q-249 -71 -89 -109L-97 -135L-28 -104L-86 -59L-85 -79Q-200 -57 -218 39Z';
          path(c,d,s===1?gold:aqua,ink,5);
        });
      }
      for (const s of [1,-1]) {
        const front = s < 0;
        const x = 320 + s * 122 * cos(spin);
        const z = sin(spin);
        const skew = .16*s*cos(spin) + .28*s*z;
        // Narrow the card at mid-turn, revealing the card behind it.
        at(c,x,181 - s*37*z + s*sway(t), .94 - .17*s*z,skew,()=>{
          c.scale(.1 + .9*Math.abs(cos(spin)),1);
          card(c,0,0,1,0,!front,Math.abs(cos(spin))>.2,match);
        });
      }
      gleam(c,320,180,3.4*impact(t),-.38);
      scatter(c,t,320,181,aqua);
      shine(c,t,320,180,256,6);
    } else {
      const flip = ease(t,.25,.63);
      const turn = PI*flip;
      const exit = out(t,.41,.75);
      for (const s of [-1,1]) {
        at(c,320+s*184,186, .92-.16*impact(t),s*-.05,()=>{
          const drop = ((t*2)%1)*64;
          for(let i=-1;i<=1;i++){
            at(c,0,64*i + drop - 30,1,0,()=>{
              path(c,'M-49 -34L0 -7L49 -34V1L0 32L-49 1Z', i===0 ? gold : red, ink,6);
            });
          }
        });
      }
      at(c,320,179+15*impact(t),1.25+.13*bump(t,.26,.58),-.18+.31*flip,()=>{
        c.scale(.06+.94*Math.abs(cos(turn)),1);
        card(c,0,0,1,0,flip<.5,Math.abs(cos(turn))>.22,match);
      });
      gleam(c,320,180,4.4*impact(t),.42);
      scatter(c,t,320,168,red);
      if (exit>0) {
        crown(c,320+151*exit,94-52*bump(t,.41,.68),.79*exit,.42+exit*.32);
        gleam(c,515,66,.87*exit,t);
      }
    }
  }
  const scoreScenes = { steal_stealth, steal_loud, snipe, tax_leader, swap_leader };
  for (const [id, render] of Object.entries(scoreScenes)) {
    scenes[id] = (c,t,hit,match) => {
      c.save();
      c.lineJoin = 'round';
      c.lineCap = 'round';
      render(c, clip(t), hit, match);
      c.restore();
    };
  }
})();

/* Original animated score rewards. Fixed 640 x 360 stage, no timers, images or fonts. */
(() => {
  'use strict';
  const ink = '#0b1946', paper = '#fffdee', gold = '#ffdb43', honey = '#ff9e0b',
    red = '#ff4735', aqua = '#5be8ff', sea = '#1372ff', lime = '#97f040';
  const { sin, cos, PI, abs } = Math, tau = PI * 2;
  const clamp = n => Math.max(0,Math.min(1,n));
  const f = (v,a,b) => clamp((v-a)/(b-a));
  const out = (t,a,b) => 1-(1-f(t,a,b))**3;
  const smooth = (t,a,b) => {const x=f(t,a,b); return x*x*(3-2*x);};
  const pop = (t,a,b) => {const x=f(t,a,b)-1; return 1+2.6*x**3+1.6*x*x;};
  const bump = (t,a,b) => sin(PI*f(t,a,b));
  const store = new Map();
  const curve = d => {if(!store.has(d))store.set(d,new Path2D(d));return store.get(d);};
  function move(c,x,y,s,r,fn,sy=s) {
    if(abs(s)<.0001 || abs(sy)<.0001)return;
    c.save();
    c.translate(x,y); c.rotate(r); c.scale(s,sy);
    c.lineJoin='round'; c.lineCap='round';
    fn();
    c.restore();
  }
  function fill(c,body,edge,w=4,p) {
    if(body){c.fillStyle=body; if(p)c.fill(p);else c.fill();}
    if(edge){c.lineWidth=w;c.strokeStyle=edge;if(p)c.stroke(p);else c.stroke();}
  }
  function art(c,d,body,edge,w){fill(c,body,edge,w,curve(d));}
  function grad(c,y1,y2,...colors){
    const g=c.createLinearGradient(0,y1,0,y2);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  function oval(c,x,y,rx,ry,body,edge,w) {
    c.beginPath(); c.ellipse(x,y,rx,ry,0,0,tau); fill(c,body,edge,w);
  }
  function box(c,x,y,w,h,r,body,edge,l) {
    c.beginPath(); c.roundRect(x,y,w,h,r);fill(c,body,edge,l);
  }
  function star(c,x,y,size,r=0,col=paper){
    move(c,x,y,size/20,r,()=>art(c,'M0 -23 Q2 -3 20 0 Q2 3 0 23 Q-2 3 -20 0 Q-2 -3 0 -23Z',col));
  }
  function glints(c,t,coords) {
    coords.forEach(([x,y,r],i)=>{
      const k=sin(t*12+i*1.9);
      star(c,x,y,r*(.16+.84*k*k),.22*k,i%3?paper:gold);
    });
  }
  function burst(c,t,x,y,col=gold,at=.42) {
    const v = f(t,at,at+.31);
    if(v<=0||v>=1)return;
    const travel = 1-(1-v)**3;
    move(c,x,y,1,0,()=>{
      c.globalAlpha*=1-v;
      oval(c,0,0,34+198*travel,34+198*travel,null,col,12*(1-v));
      for(let k=0;k<18;k++){
        const angle = k*tau/18+.11;
        const rad = 46+(130+(k*47)%119)*travel;
        move(c,rad*cos(angle),rad*sin(angle),1,angle,()=>{
          const w = (k%3?66:104)*(1-v);
          box(c,-w,-4,w+1,8,4,k%2?paper:col);
        });
      }
    });
  }
  // Hand-cut figures share one dark extrusion and a narrow enamel rim.
  const glyph = {
    '+':'M27 -39 H55 V-14 H80 V14 H55 V39 H27 V14 H2 V-14 H27Z',
    'Q':'M42-53Q84-53 84-1Q84 21 76 33L91 47L74 63L59 49Q53 52 42 52Q0 52 0-1Q0-53 42-53ZM42-29Q26-29 26-1Q26 28 42 28L31 17L48 1L57 11Q61-29 42-29Z',
    '2':'M0 -21 Q4 -53 42 -53 Q82 -53 82 -22 Q82 -3 56 12 L39 23 H82 V49 H1 V27 Q2 12 27 -3 L44 -14 Q56 -21 50 -27 Q37 -36 29 -16Z',
    '3':'M0 -27 Q9 -54 43 -53 C82 -53 89 -19 65 -3 C94 10 82 52 40 52 Q6 52 -1 24 L26 16 Q29 29 43 27 C59 25 57 11 41 11 H26 V-11 H40 C55 -11 53 -30 41 -29 Q30 -29 26 -19Z',
    '5':'M6 -50 H79 V-25 H31 L30 -11 Q42 -17 56 -14 C94 -10 94 52 41 52 Q5 52 -1 26 L27 17 C35 35 58 29 52 13 Q46 1 27 13 L2 8Z'
  };
  function digits(c,str,x,y,s,angle=0,white=false){
    const glyphs = [...str];
    move(c,x,y,s,angle,()=>{
      c.transform(1,0,-.12,1,0,0);
      const face=white?grad(c,-46,52,paper,paper,'#9cddff'):grad(c,-48,52,'#fff69a','#ffde34','#ffa113');
      function layer(dy,body,edge,w){
        glyphs.forEach((g,i)=>move(c,(i-(glyphs.length-1)/2)*95,dy,1,g==='×'?PI/4:0,()=>{
          c.translate(-41,0);
          art(c,glyph[g==='×'?'+':g],body,edge,w);
        }));
      }
      layer(10,ink,ink,16);
      layer(6,'#d34b19',ink,13);
      layer(0,ink,ink,13);
      layer(0,face,white?aqua:paper,3);
    });
  }
  function clover(c,x,y,s,turn,open) {
    move(c,x,y,s,turn,()=>{
      for(let j=0;j<4;j++){
        const q=open===1?1:pop(open,.06*j,.63+.06*j);
        move(c,0,0,q,j*PI/2+.3*(1-q),()=>{
          const d='M0 4 C-14 -21 -64 -63 -39 -91 Q-20 -110 0 -87 Q18 -110 39 -91 C64 -63 14 -21 0 4Z';
          art(c,d,grad(c,-100,0,'#b2ff53','#13da80','#02875f'),ink,6);
          art(c,'M0 -2 Q14 -45 42 -80 Q57 -60 0 -2Z','#00ac78');
          art(c,'M-35 -64 Q-44 -94 -20 -90 M10 -88 Q25 -98 33 -88',null,'#e7ffb5',6);
          art(c,'M0 -16 L0 -65 M0 -36 L-15 -51 M0 -48 L13 -60',null,'#adec58',4);
        },q);
      }
      oval(c,0,0,19,19,honey,ink,5);
      oval(c,-1,-3,15,14,gold);
      star(c,-2,-4,12);
    });
  }
  function medal(c,x,y,s,turn){
    move(c,x,y,s,turn*.21,()=>{
      const k=Math.max(.09,abs(cos(turn)));
      oval(c,3,4,49*k+4,50,'#cc5f0b',ink,5);
      move(c,0,0,k,0,()=>{
        oval(c,0,0,50,50,grad(c,-48,50,'#fff9a0',gold,honey),ink,4);
        oval(c,0,0,39,39,'#ffec88','#ce6705',4);
        clover(c,0,0,.32,.3,1);
        art(c,'M-39 -19 Q-32 -35 -14 -41',null,paper,5);
      },1);
    });
  }
  function lucky3(c,t,hit) {
    if(!hit){
      const stem=pop(t,.04,.5), tilt=sin(7*t)*.06;
      const x=320+22*sin(6*t),y=252-121*stem;
      oval(c,320,318,105,15,'#040d4188');
      c.beginPath(); c.moveTo(319,276);c.bezierCurveTo(393,213,292,194,x,y);
      fill(c,null,ink,23);fill(c,null,'#36d989',13);fill(c,null,'#c5ff6e',4);
      move(c,320,289,1-.1*bump(t,.08,.22),0,()=>{
        art(c,'M-72 -20 Q-68 43 0 40 Q68 43 72 -20Z',grad(c,-20,39,lime,'#0bba6f','#025571'),ink,6);
        box(c,-83,-33,166,32,13,grad(c,-33,-1,'#fff9a4',gold,honey),ink,6);
        box(c,-67,-26,57,6,3,paper);
        art(c,'M0 -10L18 9L0 28L-18 9Z',gold,ink,4);
        star(c,0,8,10);
      });
      burst(c,t,x,y,lime,.34);
      clover(c,x,y,1.03,-.76+1.1*stem+tilt,f(t,.09,.62));
      for(const side of [-1,1]) {
        move(c,320+side*83,243,side*pop(t,.24,.55),-.24*side,()=>{
          art(c,'M-40 6 Q-14 -50 51 -31 Q27 15 -40 6Z',grad(c,-35,9,lime,'#1dcc70'),ink,5);
          art(c,'M-39 6 Q-2 -12 23 -19',null,'#d5ff91',4);
        },pop(t,.24,.55));
      }
      glints(c,t,[[157,149,22],[449,66,22],[458,192,26],[197,38,12],[194,293,14]]);
    }else{
      const beam=out(t,.04,.61);
      ['#ff4f5c',honey,gold,'#89ee53',aqua,'#8a70ff'].forEach((col,i)=>{
        c.beginPath();c.arc(320,263,221-i*14,PI,PI+PI*beam);
        c.lineCap='round';fill(c,null,col,15);
      });
      const a=PI+PI*beam;
      star(c,320+190*cos(a),263+190*sin(a),56*(1-beam));
      burst(c,t,320,163,gold);
      [-1,1].forEach(side=>{
        const q=out(t,.13,.55);
        clover(c,320+side*199*q,269-5*sin(9*t),.59*q,side*(1.6-.96*q),1);
      });
      digits(c,'+3',320,159-31*(1-out(t,.33,.53)),1.17*pop(t,.32,.57),-.07);
      for(let j=0;j<3;j++){
        const k=j-1,u=out(t,.23+abs(k)*.06,.71+abs(k)*.06);
        medal(c,320+116*k*u,360-90*u+abs(k)*13-96*sin(u*PI),.99*u,(1-u)*tau+.11*k);
      }
      glints(c,t,[[170,137,19],[229,100,24],[418,218,21],[491,92,18],[351,234,12]]);
    }
  }

  function jewel(c,x,y,s,r=0,pink=false) {
    const [a,b,d,e,g]=pink?['#ffabe9','#ff6190','#df297a','#871b80','#ffdcee']:[aqua,'#19bdff','#0877ff','#3443c2','#e0ffff'];
    move(c,x,y,s,r,()=>{
      art(c,'M-98 -18 L-62 -64 H62 L98 -18 L0 77Z',d,ink,10);
      art(c,'M-98 -18 L-62 -64 H62 L98 -18Z',a);
      art(c,'M-98 -18 L-62 -64 L-39 -18Z M-39 -18 L0 -64 L39 -18Z',g);
      art(c,'M39 -18 L62 -64 L98 -18Z M0 -64 L62 -64 L39 -18Z',b);
      art(c,'M39 -18 L98 -18 L0 77Z',e);
      art(c,'M-98 -18 H-39 L0 77Z',b);
      art(c,'M-39 -18 H39 L0 77Z',a);
      art(c,'M0 77 L-39 -18 H0Z',g);
      art(c,'M-96 -18 H96 M-60 -63 L-39 -18 L0 73 L39 -18 L60 -63 M-39 -18 L0 -63 L39 -18',null,paper,3);
      art(c,'M-98 -18 L-62 -64 H62 L98 -18 L0 77Z',null,ink,4);
    });
  }
  function jackpot(c,t,hit){
    if(!hit){
      const pull=smooth(t,.07,.22)-smooth(t,.33,.54);
      const size=.81+.19*pop(t,0,.25)+.04*bump(t,.4,.55);
      burst(c,t,305,176,aqua,.44);
      move(c,299,187+58*(1-out(t,0,.34))+4*pull,size,-.085*(1-out(t,0,.38)),()=>{
        box(c,163,-7,62,70,19,sea,ink,7);
        move(c,212,25,1,.24+1.18*pull,()=>{
          box(c,-10,-128,20,123,9,'#87c5ff',ink,5);
          box(c,-6,-108,5,96,2,paper);
          oval(c,0,-113,24,24,red,ink,6);
          oval(c,-6,-121,9,6,paper);
        });
        oval(c,212,25,21,21,gold,ink,6);
        box(c,-179,-107,358,239,26,'#9b291f',ink,8);
        box(c,-184,-116,368,230,27,grad(c,-112,112,'#ff8851',red,'#b52342'),ink,7);
        box(c,-177,-108,354,213,24,null,gold,5);
        box(c,-159,-74,318,142,16,ink,ink,4);
        for(let j=0;j<3;j++){
          const x=(j-1)*103;
          const roll=1-out(t,.155,.36+.08*j);
          move(c,x,-3,1,0,()=>{
            box(c,-48,-65,96,130,10,grad(c,-64,65,'#9dafd0','#f1f7ff',paper,'#f8faff','#9fb4d7'));
            c.clip();
            for(let n=-6;n<=1;n++){
              const y=(n+roll*5)*111;
              if(abs(y)>115)continue;
              if(n%3===-1)clover(c,0,y,.39,.18,1);
              else if(n%3===-2)medal(c,0,y,.78,.22);
              else jewel(c,0,y,.43+.04*bump(t,.35+.08*j,.49+.08*j));
            }
            box(c,-45,-58,7,106,4,'#7580a43b');
          });
        }
        art(c,'M-182 -21 L-156 -3 L-182 15Z M182 -21 L156 -3 L182 15Z',gold,ink,4);
        for(let i=0;i<13;i++){
          const lit=(Math.floor(22*t)+i)%3!==0;
          oval(c,-144+24*i,85,7,7,lit?'#fff9a7':'#b92d44',ink,2.5);
        }
        art(c,'M-104 -84 L-118 -147 L-62 -117 L0 -163 L62 -117 L118 -147 L104 -84Z',grad(c,-155,-78,'#fff8a4',gold,honey),ink,7);
        box(c,-119,-92,238,18,9,honey,ink,5);
        jewel(c,0,-119,.47,.03);
        for(const k of [-1,1]){
          oval(c,118*k,-147,10,10,gold,ink,5);
          oval(c,70*k,-105,7,7,red,ink,3);
        }
      });
      glints(c,t,[[99,88,19],[453,94,20],[481,283,25],[303,43,17]]);
    } else {
      const rise=out(t,.04,.5);
      const y=297-rise*179+5*sin(10*t);
      const hero=(.24+1.24*pop(t,.08,.54))*(1-.17*bump(t,.32,.42));
      burst(c,t,320,139,aqua);
      for(const side of [-1,1]){
        for(let i=0;i<4;i++) {
          const u=out(t,.25+.038*i,.71+.071*i);
          const h=132+(i*187%148);
          const x=320+side*(106+i*48)*u;
          const z=138-68*sin(PI*u)+u*(h-138)+9*sin(t*7+i);
          jewel(c,x,z,u*(i%2?.41:.31),side*(2.8*(1-u)+.18*i),i%2===0);
        }
      }
      move(c,320,y,hero,0,()=>{
        const turn=Math.max(.06,abs(cos((1-rise)*PI*1.5)));
        move(c,0,0,turn,.02*sin(8*t),()=>jewel(c,0,0,1),1);
        star(c,-51,-60,10+10*abs(sin(10*t)));
        star(c,67,-44,14+8*abs(cos(14*t)));
      });
      digits(c,'×2',320,251+137*(1-out(t,.34,.59)),1.38*pop(t,.3,.59),-.075);
      glints(c,t,[[172,242,26],[403,297,21],[161,71,16],[489,56,17],[325,156,22]]);
    }
  }

  function flight(c,x,y,s,angle){
    move(c,x,y,s,angle,()=>{
      art(c,'M20 -6 H172 L193 0 L172 6 H20Z',honey,ink,5);
      art(c,'M22 -2 H152',null,paper,3);
      art(c,'M-2 0 L43 -16 L37 0 L43 16Z',paper,ink,5);
      art(c,'M7 0 H34 L38 11Z',aqua);
      art(c,'M103 0 L145 -30 H205 L169 0 L205 30 H145Z',red,ink,6);
      art(c,'M111 0 H167 L195 27 H146Z','#c61f42');
      art(c,'M121 0 H170 M136 -7 L153 -23 H176',null,gold,5);
    });
  }
  function bullseye(c,x,y,s,digit) {
    move(c,x,y,s,0,()=>{
      oval(c,-9,7,130,130,'#971d4b',ink,7);
      [gold,red,paper,red,paper,red].forEach((col,i)=>{
        const radius=[131,117,98,81,62,45][i];
        oval(c,0,0,radius,radius,col,ink,i?3:7);
      });
      for(let i=0;i<12;i++){
        const a=i*PI/6;
        oval(c,124*cos(a),124*sin(a),3,3,i%2?ink:paper);
      }
      if(digit)digits(c,digit,0,-2,.59,0,true);
    });
  }
  function bonusQ(c,t,hit,match){
    if(!hit){
      const enter=out(t,0,.27),arrival=smooth(t,.175,.42);
      const pulse=bump(t,.409,.514),vib=sin(f(t,.415,.66)*tau*2)*(1-f(t,.415,.66));
      const x=271-310*(1-enter)-pulse*16,y=176+6*pulse+3*vib;
      move(c,x,y,.97+.04*pulse,-.65*(1-enter),()=>{
        move(c,0,0,.91,0,()=>bullseye(c,0,0,1,match?'Q':'5'),1);
      });
      const angle=-.45-.1*arrival+.059*vib;
      const dx=460*(1-arrival);
      const ax=x+30+dx,ay=y-21-dx*.48;
      if(t>.18 && t<.42) {
        move(c,ax,ay,1,angle,()=>{
          box(c,95,-44,185,6,3,aqua);
          box(c,67,28,229,5,2,paper);
          box(c,192,0,165,8,4,gold);
        });
      }
      burst(c,t,x+33,y-23,gold);
      flight(c,ax,ay,1.12,angle);
      star(c,ax,ay,43*bump(t,.395,.56));
      glints(c,t,[[157,97,17],[153,236,15],[353,258,24],[464,89,16]]);
    }else{
      // The end coupon breaks away, then the score is struck into the foil.
      const slide=out(t,0,.34), rip=out(t,.32,.71), kick=bump(t,.42,.54);
      burst(c,t,320,175,gold);
      for (const side of [-1,1]){
        const sweep=out(t,.18,.72);
        move(c,320+side*274*sweep,175+side*40,side*sweep,side*.29,()=>{
          art(c,'M-130 -25 L21 -67 L-5 -20 L37 18 L-130 34Z',red,ink,6);
          art(c,'M-124 -9 L-3 -46 M-115 15 L3 8',null,gold,5);
        },1);
      }
      move(c,310-480*(1-slide)+10*rip,177+8*kick,1-.06*kick,-.12+.4*(1-slide),()=>{
        move(c,169+rip*183,0-87*rip,rip>.96?.16:1-rip*.84,rip*2,()=>{
          art(c,'M0 -89 H75 V-20 Q44 0 75 20 V89 H0Z',gold,ink,6);
          for(let k=0;k<10;k++)box(c,16,-59+k*13,32,k%2?4:8,1,ink);
        });
        art(c,'M-193 -100 H177 V-19 Q149 0 177 19 V100 H-193 V19 Q-165 0 -193 -19Z',grad(c,-100,100,'#fff49b',gold,'#f59917'),ink,8);
        art(c,'M-179 -86 H163 V-23 Q136 0 163 23 V86 H-179 V23 Q-149 0 -179 -23Z',grad(c,-86,86,red,'#d82844'),ink,4);
        art(c,'M-171 -78 H-24 V78 H-171 V31 Q-144 0 -171 -31Z',paper);
        for(let k=0;k<9;k++)oval(c,-24,-82+k*20.5,4,4,ink);
        bullseye(c,-99,-2,.39,false);
        flight(c,-98,-4,.41,-.73);
        for(let k=0;k<5;k++)star(c,66+(k-2)*35,72,6,0,gold);
        const print=f(t,.29,.43);
        move(c,66,-4,1,0,()=>{
          c.globalAlpha*=out(t,.27,.39);
          const y=-275*(1-print)**2;
          if (match?.amount) {
            c.translate(0,y);
            c.transform(1,0,-.1,1,0,0);
            c.font='900 108px Arial, sans-serif';
            c.textAlign='center';
            c.textBaseline='middle';
            c.strokeStyle=ink;
            c.lineWidth=15;
            c.strokeText('+'+match.amount,0,3,165);
            c.fillStyle=gold;
            c.fillText('+'+match.amount,0,3,165);
          } else digits(c,match?'Q+':'+5',0,y,.89+1.5*(1-print),0);
        });
      });
      glints(c,t,[[117,151,23],[506,57,25],[426,242,19],[265,288,16]]);
    }
  }

  function rocket(c,x,y,s,r,t,burn){
    move(c,x,y,s,r,()=>{
      if(burn>.001)move(c,0,69,1,0,()=>{
        art(c,'M-24 0 Q-28 34 -14 53 L-10 44 L0 97 L13 43 L18 51 Q30 23 24 0Z',grad(c,0,95,'#fff9a6','#ff9505',red),ink,5);
        art(c,'M-16 0 L-10 37 L-5 31 L0 65 L14 0Z',paper);
      },burn*(.89+.11*sin(76*t)));
      for(const k of [-1,1])move(c,0,0,k,0,()=>{
        art(c,'M33 -2 Q79 13 69 88 L28 52Z',red,ink,6);
        art(c,'M47 19 Q62 34 62 65 L53 48Z',honey);
      },1);
      box(c,-32,51,64,22,5,'#495aa2',ink,6);
      box(c,-24,64,48,8,2,aqua);
      art(c,'M0 -117 Q70 -61 36 53 H-36 Q-70 -61 0 -117Z',grad(c,-92,53,paper,paper,'#95cfff'),ink,6);
      art(c,'M0 -117 Q23 -99 35 -63 Q0 -51 -35 -63 Q-23 -99 0 -117Z',red,ink,6);
      art(c,'M-18 -76 Q-12 -93 0 -103',null,'#ffb664',6);
      art(c,'M-37 21 L0 31 L37 21 L32 44 H-32Z',honey,ink,4);
      oval(c,0,-22,29,29,gold,ink,5);
      oval(c,0,-22,21,21,grad(c,-42,-1,aqua,sea,ink),ink,4);
      art(c,'M-12 -25 Q-11 -32 -5 -34',null,paper,5);
      art(c,'M0 7 Q-22 39 0 81 Q22 39 0 7Z',red,ink,5);
    });
  }
  function underdog2x(c,t,hit){
    if(!hit){
      const fire=out(t,.24,.53), ascent=out(t,.365,.62);
      const charge=bump(t,0,.39);
      const y=189-56*ascent+10*charge+5*sin(12*t);
      const angle=.08*sin(6*t)+.1*ascent;
      burst(c,t,320,217,honey);
      oval(c,320,313,174,18,'#08124896');
      box(c,181,286,278,30,12,'#3f5bc7',ink,7);
      box(c,168,270,304,29,9,gold,ink,6);
      for(let i=0;i<9;i++){
        move(c,201+31*i,284,1,0,()=>art(c,'M-7 9 L2 -9 H15 L6 9Z',ink));
      }
      for(let k=0;k<7;k++){
        const u=(1.65*t+k/7)%1;
        for(const side of [-1,1]){
          oval(c,320+side*(22+134*u),269-21*u+11*sin(k*17+6*t),(21+11*u)*fire,(18-7*u)*fire,
            k%2?'#b5e4ff':paper);
        }
      }
      for(const side of [-1,1]){
        for(let i=0;i<3;i++){
          const w=(t*1.3+i/3)%1;
          move(c,320+139*side,247-164*w,sin(w*PI)**.5,0,()=>{
            art(c,'M-38 22 V0 L0 -24 L38 0 V22 L0 -2Z',i%2?gold:aqua,ink,5);
          });
        }
      }
      rocket(c,320+4*charge*sin(115*t),y,.97,angle,t,.05+.89*fire);
      glints(c,t,[[166,90,21],[418,45,14],[221,200,14],[482,274,22]]);
    }else{
      const lift=out(t,.14,.69),dwell=bump(t,.27,.53);
      const x=75+431*lift,y=381-286*lift-26*sin(PI*lift);
      move(c,0,0,1,0,()=>{
        c.beginPath(); c.rect(0,0,640,360); c.clip();
        const d='M-5 363 L190 198 L278 228 L445 81 L400 64 L567 18 L525 192 L492 153 L291 305 L208 280 L107 392Z';
        // A stepped rank arrow is revealed behind the climbing rocket.
        c.beginPath();c.rect(0,0,x+15,360);c.clip();
        art(c,d,grad(c,20,342,'#ecff5a','#67e669','#08b2c9'),ink,11);
        art(c,'M0 375 L202 226 L286 258 L509 73',null,paper,7);
      });
      for(let k=0;k<9;k++){
        const v=(k*.11+t*.97)%1;
        const r=19*(1-v);
        oval(c,x-42-230*v,y+32+155*v+12*sin(8*k),r,r,k%2?paper:aqua);
      }
      burst(c,t,298,191,lime,.4);
      rocket(c,x,y,.77+.13*dwell,.96,t,1);
      const reveal=pop(t,.31,.575);
      digits(c,'×2',263,178+64*(1-reveal),1.6*reveal,-.16);
      glints(c,t,[[133,119,29],[383,231,23],[493,181,17],[572,91,19],[224,294,16]]);
    }
  }
  Object.assign(scenes,{lucky3,jackpot,bonusQ,underdog2x});
})();

const effects=[
  ['shield','シールド','シールドを装備','妨害をブロック！','防御成功','妨害を受けると、盾を1枚消費して防ぎます。'],
  ['flip','さかさまビジョン','上下を反転','問題文がさかさま！'],
  ['delay5','時の砂時計','砂時計を発動','問題の表示が5秒遅れる'],
  ['timestop','タイムストップ','相手の回答時間を削る','回答時間が3秒短縮'],
  ['mirror','ミラー文字','鏡をかざす','問題文が左右反転'],
  ['slow2x','のろまの呪い','呪いをかける','文字の速さが半分に'],
  ['flash','一瞬だけ全文','フラッシュをたく','全文が1秒だけ見える','受けた人','問題文が約1秒だけすべて表示され、消えたあとに冒頭から流れます。'],
  ['snipe','スナイプ2点','2点を狙う','持ち点 −2点'],
  ['steal_loud','堂々1点奪取','首位から1点奪取','持ち点 −1点','受けた人','単独1位から1点奪い、全員に知らせます。'],
  ['steal_stealth','こっそり1点奪取','そっと狙いを定める','ひそかに ＋1点','本人だけに表示','奪った人だけに成功を知らせます。相手や観覧者に演出は出ません。'],
  ['tax_leader','トップ課税','首位の得点を分配','2人に1点ずつ渡す','受けた人','首位から次の2人に1点ずつ配る例です。首位の持ち点が1点なら1人に配ります。'],
  ['swap_leader','逆転のカード','首位と持ち点を交換','持ち点が8点から5点に','受けた人','5点の人が、単独1位の人の8点と自分の得点を入れ替える例です。'],
  ['lucky3','ラッキー+3','幸運の四つ葉を予約','ボーナス ＋3点','正解したとき'],
  ['bonusQ','問題番号ボーナス','第5問で使う','問題番号の分だけ ＋5点','正解したとき','第5問で正解した場合の例です。通常の配点に問題番号の分だけ加点されます。'],
  ['underdog2x','下克上ダブル','4位以下で予約','獲得点が2倍に','正解したとき'],
  ['jackpot','ジャックポット','宝石をそろえる','獲得点が2倍に','正解したとき']
].map(([id,name,use,hit,role='受けた人',desc])=>({id,name,use,hit,role,desc}));
const clamp=x=>Math.max(0,Math.min(1,x)), PI=Math.PI;
// The tiny print dots never change. Keep one outline instead of issuing
// hundreds of path/fill operations for every frame on a student's phone.
let dots;
function halftone() {
  if (dots) return dots;
  dots = new Path2D();
  for (let x=0;x<10;x++) for (let y=0;y<31;y++) {
    for (const side of [-1,1]) {
      const r=(9.4-x)*.31, cx=320+side*(316-x*12);
      dots.moveTo(cx+r,y*12);
      dots.arc(cx,y*12,r,0,2*PI);
    }
  }
  return dots;
}
function draw(c,i,t,hit,match) {
  const e=effects[i], good=e.role!=='受けた人';
  const colors=!hit?['#0e1d66','#2442c0','#408fff','#a2f5ff']:good?['#003752','#087687','#02b8ae','#fff782']:['#3a144b','#9f224f','#f34b3f','#ffbd58'];
  c.save();
  c.beginPath();c.rect(0,0,640,360);c.clip();
  const beat=Math.sin(PI*clamp((t-.33)/.29));
  const g=c.createRadialGradient(320,173,6,320,178,381);
  g.addColorStop(0,colors[2]);g.addColorStop(.66,colors[1]);g.addColorStop(1,colors[0]);
  c.fillStyle=g;c.fillRect(0,0,640,360);
  c.save();c.translate(320,178);c.rotate(.17*t*(hit?-1:1));
  for(let k=0;k<26;k++){
    c.rotate(2*PI/26);c.fillStyle=k%2?'#ffffff0d':'#0a173117';
    c.beginPath();c.moveTo(0,0);c.lineTo(392,1);c.lineTo(390,25+k%4*7);c.fill();
  }
  c.restore();
  c.fillStyle='#fff2';
  if (!match) c.fill(halftone());
  for(let j=0;j<2;j++){
    const a=clamp((t-.36-.06*j)*2.9);
    if(a===0||a===1)continue;
    c.lineWidth=(1-a)*10;c.strokeStyle=colors[3];c.globalAlpha=1-a;
    c.beginPath();c.arc(320,180,70+285*(1-(1-a)**2),0,2*PI);c.stroke();c.globalAlpha=1;
  }
  c.lineCap='round';c.lineJoin='round';
  c.save();
  if(match){
    // A brief wind-up, contact, and recoil stay inside the artwork. The
    // question and any touch targets keep their original position.
    const recoil=Math.sin(PI*clamp((t-.52)/.28));
    const zoom=1+.064*beat-.025*recoil;
    const travel=(1-clamp(t/.25))**3;
    const direction=hit?1:-1;
    c.translate(320+direction*52*travel,180+18*travel);
    c.rotate(direction*.12*travel);
    c.scale(zoom,zoom);
    c.translate(-320,-180);
  }
  if(hit&&!good){
    c.translate(Math.sin(t*116)*beat*3,Math.cos(t*89)*beat*2);
  }
  scenes[e.id](c,t,hit,match);
  c.restore();
  for(let k=0;k<26;k++){
    const velocity=(k*97%23)/23;
    const a=clamp((t-.29-velocity*.09)*1.96);
    if(a===0||a===1)continue;
    const phi=k*2.4, r=116+270*a*(.5+velocity);
    c.save();c.translate(320+Math.cos(phi)*r,179+Math.sin(phi)*r*.64+54*a*a);c.rotate(phi+a*(k%2?3:0));
    c.globalAlpha=Math.sin(PI*a)*.83;c.fillStyle=k%2?'#fff':colors[3];
    c.fillRect(-5,-2,k%2?8:22,4);c.restore()
  }
  c.restore();
}
function timeAt(seconds,hit){return clamp((seconds-(hit?.54:0))/(hit?2.1:1.8))}
function paint(canvas,i,time,hit){
  const c=canvas.getContext('2d');
  c.setTransform(canvas.width/640,0,0,canvas.height/360,0,0);
  draw(c,i,timeAt(time,hit),hit);
}
const sceneIndex = new Map(effects.map((effect,i)=>[effect.id,i]));
// The in-game notification is a single view. Skip the preview's leading
// silence, and ease into a readable hold after the main action.
export function paintMatch(c, match, progress) {
  const i=sceneIndex.get(match.itemId);
  const t=clamp(progress);
  const time=t < .68 ? .06 + t : .74 + .245 * (1 - (1 - (t-.68)/.32)**1.32);
  draw(c,i,time,match.hit,match);
}
const duration=3;

// Synthesize each cue from sine oscillators and filtered noise. 3s at 44.1k.
const sr=44100;
function score(id){
  const channels=[new Float32Array(3*sr),new Float32Array(3*sr)];
  let seed=1399;
  const tau=2*Math.PI;
  function voice(start,len,from,to,level,pan=0,type='tone'){
    let phase=0,low=0,sub=0;
    let offset=Math.floor(start*sr);
    for(let k=0;k<len*sr&&offset+k<channels[0].length;k++){
      const t=k/sr,u=t/len,hz=from*Math.pow(to/from,u),p=phase+=tau*hz/sr;
      const n=(((seed=Math.imul(1664525,seed)+1013904223)|0)/2147483648);
      low+=Math.min(.9,hz*4/sr)*(n-low);sub+=.035*(low-sub);
      const air=type==='air';
      const x=air?(low-sub)*1.6:type==='pluck'?Math.sin(p+.55*Math.exp(-u*6)*Math.sin(2*p))+.28*Math.sin(p*2.01)+.17*Math.sin(p*3.97):type==='reed'?Math.sin(p)+Math.sin(2*p)*.32+Math.sin(3*p)*.18:Math.sin(p);
      const env=air?Math.sin(Math.PI*u)**1.4:Math.min(1,t/.005)*(1-u)**(type==='reed'?1.2:2.7);
      const v=x*env*level;
      channels[0][k+offset]+=v*(1-pan*.38);channels[1][k+offset]+=v*(1+pan*.38);
    }
  }
  const blip=(t,n,volume=.093,pan=-.4,len=.32)=>voice(t,len,n,n*.997,volume,pan,'pluck');
  const air=(t,len=.27,lo=400,hi=5200,pan=0)=>voice(t,len,lo,hi,.105,pan,'air');
  const thump=(t,pan=.4,v=.25)=>{voice(t,.33,154,41,v,pan);voice(t,.094,1010,85,.13,pan,'reed');air(t-.022,.13,7200,800,pan)};
  const fan=(t,ns,gap=.09,pan=.55,v=.105)=>ns.forEach((n,j)=>blip(t+j*gap,n,v,pan,.49));
  const type=({shield:0,flip:1,delay5:2,timestop:3,mirror:4,slow2x:5,flash:6,snipe:7,steal_loud:8,steal_stealth:9,tax_leader:10,swap_leader:11,lucky3:12,bonusQ:13,underdog2x:14,jackpot:15})[id];
  const base=[330,392,294,440,523,220,587,440,349,494,392,523,659,523,294,392][type];
  const hit=1.422;
  voice(.025,.17,234,70,.135,-.5);
  air(.05,.32,420,4600,-.55);
  if(type===9){
    for(const t of [.24,.39,.58])voice(t,.11,410,190,.056,-.4);
    air(.84,.42,4800,580,.3);blip(1.53,1245,.044,.4,.14);blip(1.62,1661,.052,.45,.22);
  }else{
    fan(.15,[base,base*1.5],.11,-.6,.064);
    air(.5,.33,460,4500,-.55);
    if(type!==6)blip(.756,base*2,.115,-.33,.36);
    if(type===0){
      fan(.8,[988,1318,1976],.06,-.45,.056);thump(hit);
      [880,1319,1760,2218].forEach((hz,j)=>voice(hit+.012*j,.81,hz,hz*.991,.072,.45,'pluck'));
      air(1.5,.46,5900,320);
    }else if(type===1||type===4){
      voice(.52,.34,base,base*3,.095,-.55,'reed');
      air(.91,.67,540,5500,.34);
      voice(1.12,.31,260,1100,.094,.35,'reed');voice(hit,.39,1020,165,.11,.64,'reed');
      thump(hit,.4,.184);
      if(type===4)fan(1.49,[1976,2637,1175,1760],.063,.53,.055);
      else blip(1.87,392,.091,.66);
    }else if(type===2||type===3){
      const gap=type===2?.217:.14;
      for(let j=0;j<5;j++){
        voice(hit-(5-j)*gap,.085,1500+(j%2)*400,380,.117,j*.19-.38,'reed');
      }
      if(type===2)air(.69,.72,9700,2700,.35);
      thump(hit);fan(1.46,type===2?[1046,659,523]:[880,660,440],type===2?.18:.11);
    }else if(type===5){
      for(let k=0;k<5;k++)voice(.62+k*.15+k*k*.042,.29,680-k*96,212-k*27,.119,k*.25-.45,'reed');
      air(1.24,.31,1830,270,.5);voice(1.88,.55,196,63,.18,.37);
    }else if(type===6){
      for(const t of [.702,.807,1.49,1.59]){air(t,.078,7900,2100);voice(t,.074,1204,123,.159,t<1?-.4:.4,'reed')}
      fan(.82,[1318,1976],.06,-.4,.072);fan(1.78,[659,880],.086,.53,.077);
    }else if(type<=11){
      if(type===7)fan(.88,[988,988,1319],.128,-.1,.068);
      if(type===8)for(let j=0;j<2;j++)voice(.72+j*.19,.26,348+j*89,351+j*89,.096,-.4,'reed');
      if(type===10)thump(.76,-.46,.2);
      if(type===11)voice(.65,.5,190,820,.12,-.54);
      air(1.04,.46,430,6100,.46);thump(hit);
      const coins=type===7||type===10?2:1;
      for(let j=0;j<coins;j++)fan(1.48+.17*j,[1320,1760],.054,.52-j*.52,.075);
      voice(1.55,.56,376,96,.119,.35,'reed');
    }else{
      if(type===14)air(.51,1.1,430,6300,-.26);
      if(type===15)for(let k=0;k<3;k++)blip(.58+.19*k,740+k*124,.09,-.5+.33*k);
      if(type===13)thump(.75,-.5,.17);
      fan(.83,[base,base*1.25,base*1.5],.11,-.35,.07);
      thump(hit,.26,.152);
      const rise=[[659,830,988,1318],[523,659,784,1046,1568],[587,880,1175,1760],[784,988,1175,1568,1976]][type-12];
      fan(1.46,rise,.084,.56,.112);
      for(const k of [1,1.25,1.5,2])voice(1.77,.88,base*k,base*k,.048,.14,'pluck');
    }
  }
  for(const channel of channels)for(let j=0;j<channel.length;j++){
    const echo=j>5424?channel[j-5424]*.13:0;channel[j]=.78*Math.tanh(1.42*(channel[j]+echo))*Math.min(1,(channel.length-j)/2205);
  }
  return channels;
}

export { effects, paint, duration, score as itemSound };
