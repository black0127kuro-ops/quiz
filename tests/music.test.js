'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { render, tracks, effects } = require('../public/music');
const dir = path.join(__dirname,'../public');

test('all three original scores loop on a bar line at the same level', () => {
  assert.equal(new Set(tracks.map(t => t.id)).size, 3);
  for (const { id, bpm } of tracks) {
    const loop = render(id);
    let next;
    do { next = loop.next(); } while (!next.done);
    const { channels, rate, length } = next.value;
    assert.equal(length,Math.round(rate*240/bpm*16));
    let energy = 0, side = 0, peak = 0;
    for (const ch of channels) {
      assert.ok(Math.abs(ch[0]-ch[length-1]) < .01, id+' loop seam');
      for (let i=0; i<length; i++) {
        energy += ch[i]*ch[i];
        peak = Math.max(peak,Math.abs(ch[i]));
        side += Math.abs(ch[i]-channels[0][i]);
      }
    }
    const rms = Math.sqrt(energy/(length*2));
    assert.ok(rms > .07 && rms < .081, id+' loudness');
    assert.ok(peak < .73, id+' headroom');
    assert.ok(side/length>.002,id+' stereo');
  }
});

test('the nine gallery cues have matching preview and live trims with headroom', () => {
  const folder = path.join(dir,'se');
  const files = fs.readdirSync(folder).filter(file => file.endsWith('.wav'));
  assert.equal(files.length,9);
  for (const file of files) {
    const data = fs.readFileSync(path.join(folder,file));
    const key = file.slice(3,-4);
    assert.equal(data.toString('ascii',0,4),'RIFF');
    assert.equal(data.toString('ascii',36,40),'data');
    assert.equal(data.readUInt16LE(22),2);
    assert.equal(data.readUInt16LE(34),16);
    const duration = (data.length-44)/(4*data.readUInt32LE(24));
    if (key==='roll') assert.equal(duration,2.3);
    if (key==='countdown') assert.ok(duration>3);
    let peak=0;
    for (let offset=44; offset<data.length; offset+=2) {
      peak = Math.max(peak,Math.abs(data.readInt16LE(offset))/32768);
    }
    assert.ok(peak*effects[key]>.15 && peak*effects[key]<.85,file);
  }
});

test('host audio mixes previews and claps, stops all sources, and never autoplays', async () => {
  const sources = [], levels = [], listeners = {};
  class AudioNode {
    constructor(context) { this.context = context; }
    connect(target) { return target; }
    disconnect() {}
  }
  class AudioContext {
    state = 'running';
    currentTime = 1;
    createDynamicsCompressor() {
      return Object.assign(new AudioNode(this),{ threshold:{},knee:{},ratio:{},attack:{},release:{} });
    }
    createGain() {
      return Object.assign(new AudioNode(this),{gain:{setTargetAtTime(){}}});
    }
    createBuffer(count,length,rate) {
      const channels=Array.from({ length:count },()=>new Float32Array(length));
      return { duration:length/rate, getChannelData:i=>channels[i] };
    }
    createBufferSource() {
      return Object.assign(new AudioNode(this),{
        start() { sources.push(this); },
        stop() { this.stopped=true; }
      });
    }
    addEventListener() {}
  }
  const window = { AudioContext,
    addEventListener:(event,listener)=>{listeners[event]=listener;},
    QuizMusic:{mount(){return { effect:v=>levels.push(v),stop(){},update(){} };}}
  };
  vm.runInNewContext(fs.readFileSync(path.join(dir,'sound.js'),'utf8'),{
    window, document:{getElementById:()=>({})}, setTimeout, clearTimeout, performance
  });
  const sound = window.QuizSound;
  assert.equal(sources.length,0);
  sound.playResultsApplause();
  assert.equal(levels.at(-1),true);
  sound.playResultsApplause();
  assert.equal(sources[0].stopped,true);
  assert.equal(sources[1].buffer,sources[0].buffer);
  assert.ok(sources[1].buffer.duration<1.8);
  const preview = sound.createPreview('resultsApplause');
  await preview.play();
  assert.equal(sources.length,3);
  preview.pause();
  assert.equal(levels.at(-1),true);
  assert.equal(sources[2].stopped,true);
  listeners.pagehide();
  assert.ok(sources.every(source=>source.stopped));
  assert.equal(levels.at(-1),false);
});

test('switching to the projector tab only stops trial playback, leaving the host in control', () => {
  for (const preview of [true,false]) {
    const listeners = {};
    const target = {
      addEventListener(name, handler) { listeners[name] = handler; }
    };
    const document = { ...target, hidden:true, getElementById:() => null };
    const window = { ...target };
    vm.runInNewContext(fs.readFileSync(path.join(dir,'music.js'),'utf8'), {
      document, window, Option:class {}, clearTimeout, setTimeout
    });
    const root = {
      ...target, add(){}, nextElementSibling:{}, classList:{ toggle(){} },
      setAttribute(){}, querySelector(){ return this; }
    };
    // Switch tabs while the audio device is still waking up.
    const context = () => ({ state:'suspended', resume:() => new Promise(()=>{}) });
    const music = window.QuizMusic.mount(root, {context, preview, setEffects(){}});
    assert.equal(music.active,false);
    listeners.click();
    assert.equal(music.active,true);
    listeners.visibilitychange?.();
    assert.equal(music.active,!preview);
    listeners.pagehide();
    assert.equal(music.active,false);
    listeners.click();
    music.update({hostConnected:false});
    assert.equal(music.active,false);
    listeners.click();
    music.update({hostConnected:true, results:[]});
    assert.equal(music.active,false);
  }
});
