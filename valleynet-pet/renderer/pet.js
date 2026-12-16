'use strict';
/* ValleyNet Pet — animation state machine + speech.
   States: idle (bob/blink) -> stretch | wave | walk | sleep, happy on click.
   Window stays put; wander nudges the native window along the bottom via IPC. */

const pet = document.getElementById('pet');
const img = document.getElementById('valleyImg');
const fallback = document.getElementById('fallback');
const bubble = document.getElementById('bubble');
const zzz = document.getElementById('zzz');
const btnSleep = document.getElementById('btnSleep');
const btnWave = document.getElementById('btnWave');
const btnGhost = document.getElementById('btnGhost');

img.addEventListener('error', () => {
  img.style.display = 'none';
  fallback.classList.remove('hidden');
});

const LINES = {
  hello: [
    'Hey boss. Build order’s queued — DIE TRYING.',
    'Valley here. Hydration check, then we ship.',
    'On screen and on task. What are we building?',
  ],
  stretch: [
    'Ahh — stretch break! Posture check, boss.',
    'Long render days need long stretches.',
    'Roll those shoulders. I’ll hold the build.',
  ],
  wave: [
    'Hii! Valley’s got you.',
    'Oh, a visitor! Be professional… be cute. Nailed it.',
    'Wave protocol: executed flawlessly.',
  ],
  happy: [
    'Eee! Okay, that one fueled me.',
    'Noted and appreciated, Matthew!',
    'Bounce levels: maximum cute.',
  ],
  sleep: ['Shhh… power-nap mode. Click me to wake up.'],
  wake: ['I’m up! Did I miss a deploy?'],
  wander: [
    'Patrolling the taskbar. All pixels secure.',
    'Just stretching my legs along the bottom here.',
    'Wander mode: supervising every window.',
  ],
};

const state = {
  mode: 'idle', // idle | stretch | wave | sleep | happy | walk
  sleeping: false,
  ghost: false,
  lastInteract: Date.now(),
  facingLeft: false,
};

function say(text, ms = 3200) {
  bubble.textContent = text;
  bubble.classList.remove('hidden');
  clearTimeout(say._t);
  say._t = setTimeout(() => bubble.classList.add('hidden'), ms);
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// Shared with cmdr.js: mail/task/reminder + Commander notices reuse the bubble.
window.petSay = function (text, ms) { say(text, ms); };

function setMode(mode) {
  state.mode = mode;
  pet.classList.remove('state-idle', 'state-stretch', 'state-wave', 'state-sleep', 'state-happy', 'state-walk', 'blink');
  pet.classList.add('state-' + mode);
  zzz.classList.toggle('hidden', mode !== 'sleep');
}

function goIdle() {
  if (state.sleeping) return setMode('sleep');
  setMode('idle');
}

function doStretch() {
  if (state.sleeping || state.mode !== 'idle') return;
  setMode('stretch');
  say(pick(LINES.stretch));
  setTimeout(goIdle, 2500);
}

function doWave() {
  if (state.sleeping || state.mode !== 'idle') return;
  setMode('wave');
  say(pick(LINES.wave));
  setTimeout(goIdle, 1900);
}

function doHappy() {
  if (state.sleeping) { wakeUp(); return; }
  if (state.mode === 'happy') return;
  const prev = state.mode;
  setMode('happy');
  say(pick(LINES.happy), 2200);
  state.lastInteract = Date.now();
  setTimeout(() => { if (state.mode === 'happy') setMode(prev === 'happy' ? 'idle' : prev); }, 950);
}

function doWalk() {
  if (state.sleeping || state.mode !== 'idle') return;
  setMode('walk');
  state.facingLeft = Math.random() < 0.5;
  pet.classList.toggle('facing-left', state.facingLeft);
  if (Math.random() < 0.5) say(pick(LINES.wander), 2600);
  const steps = 6 + Math.floor(Math.random() * 6);
  let i = 0;
  const dir = state.facingLeft ? -14 : 14;
  const timer = setInterval(() => {
    if (state.sleeping) { clearInterval(timer); return goIdle(); }
    if (window.petAPI) window.petAPI.wanderBy(dir);
    if (++i >= steps) { clearInterval(timer); pet.classList.remove('facing-left'); goIdle(); }
  }, 260);
}

function goSleep() {
  state.sleeping = true;
  setMode('sleep');
  say(pick(LINES.sleep), 4000);
}

function wakeUp() {
  state.sleeping = false;
  state.lastInteract = Date.now();
  setMode('idle');
  say(pick(LINES.wake));
}

// Idle loop: blink often, stretch/wave/walk sometimes, sleep after 2 min idle.
setInterval(() => { if (state.mode === 'idle' && !state.sleeping) { pet.classList.add('blink'); setTimeout(() => pet.classList.remove('blink'), 300); } }, 4200);
setInterval(() => { if (!state.sleeping && state.mode === 'idle') doStretch(); }, 34000);
setInterval(() => { if (!state.sleeping && state.mode === 'idle') doWave(); }, 52000);
setInterval(() => { if (!state.sleeping && state.mode === 'idle') doWalk(); }, 27000);
setInterval(() => { if (!state.sleeping && Date.now() - state.lastInteract > 120000) goSleep(); }, 10000);

// Click = happy bounce (wakes from sleep). Also manual drag fallback for the window.
let downPos = null;
pet.addEventListener('mousedown', (e) => { downPos = { x: e.screenX, y: e.screenY, moved: false, sx: e.screenX, sy: e.screenY }; });
window.addEventListener('mousemove', (e) => {
  if (!downPos || state.ghost) return;
  const dx = e.screenX - downPos.x;
  const dy = e.screenY - downPos.y;
  if (Math.abs(e.screenX - downPos.sx) + Math.abs(e.screenY - downPos.sy) > 4) downPos.moved = true;
  if (downPos.moved && window.petAPI) { window.petAPI.dragBy(dx, dy); downPos.x = e.screenX; downPos.y = e.screenY; }
});
window.addEventListener('mouseup', () => {
  if (downPos && !downPos.moved) doHappy();
  downPos = null;
});

btnSleep.addEventListener('click', () => { state.sleeping ? wakeUp() : goSleep(); state.lastInteract = Date.now(); });
btnWave.addEventListener('click', () => { state.lastInteract = Date.now(); if (state.sleeping) wakeUp(); else doWave(); });
btnGhost.addEventListener('click', () => setGhost(!state.ghost));

function setGhost(on) {
  state.ghost = !!on;
  document.body.classList.toggle('click-through', state.ghost);
  btnGhost.classList.toggle('ghost-on', state.ghost);
  if (window.petAPI) window.petAPI.setClickThrough(state.ghost);
  say(state.ghost ? 'Ghost mode: clicks pass through me. Tray icon brings me back!' : 'Solid again — you can poke me now.', 2800);
}

if (window.petAPI) {
  window.petAPI.onClickThrough((on) => {
    state.ghost = on;
    document.body.classList.toggle('click-through', on);
    btnGhost.classList.toggle('ghost-on', on);
  });
  window.petAPI.onCheer(() => { state.lastInteract = Date.now(); if (state.sleeping) wakeUp(); else { doHappy(); } });
  window.petAPI.onToggleSleep(() => { state.sleeping ? wakeUp() : goSleep(); });
}

// Greeting on launch.
setMode('idle');
setTimeout(() => say(pick(LINES.hello), 3800), 900);
