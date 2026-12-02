// Procedural sound design with the Web Audio API: no audio files, no licensing issues.
let ctx = null, master = null, enabled = true, unlocked = false;
const loops = {};

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
  }
  return ctx;
}
export function unlock() {
  const c = ac();
  if (!c) return;
  if (c.state === 'suspended') c.resume();
  unlocked = true;
}
export const isUnlocked = () => unlocked && ctx && ctx.state === 'running';
export function setEnabled(on) {
  enabled = !!on;
  if (master) master.gain.setTargetAtTime(enabled ? 0.8 : 0, ctx.currentTime, 0.05);
  if (!enabled) Object.keys(loops).forEach(stopLoop);
}

function env(g, t, a, peak, d, sus = 0.0001) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(sus, 0.0001), t + a + d);
}
function tone({ f = 440, type = 'sine', t = 0, a = 0.005, d = 0.3, peak = 0.3, to = null, dest = null, detune = 0 }) {
  const c = ac(); if (!c || !enabled) return;
  dest = dest || master;
  const now = c.currentTime + t;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, now); o.detune.value = detune;
  if (to) o.frequency.exponentialRampToValueAtTime(to, now + a + d);
  env(g, now, a, peak, d);
  o.connect(g).connect(dest);
  o.start(now); o.stop(now + a + d + 0.05);
}
let noiseBuf = null;
function noise({ t = 0, d = 0.3, peak = 0.3, type = 'bandpass', f = 1000, q = 1, to = null, a = 0.005 }) {
  const c = ac(); if (!c || !enabled) return;
  if (!noiseBuf) { noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const ch = noiseBuf.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1; }
  const now = c.currentTime + t;
  const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f, now); fl.Q.value = q;
  if (to) fl.frequency.exponentialRampToValueAtTime(to, now + d);
  env(g, now, a, peak, d);
  s.connect(fl).connect(g).connect(master);
  s.start(now); s.stop(now + a + d + 0.05);
}
const N = (n) => 440 * Math.pow(2, (n - 69) / 12);

export const sfx = {
  click() { tone({ f: 1800, type: 'square', d: 0.03, peak: 0.06 }); },
  tick() { tone({ f: 2400, type: 'triangle', d: 0.025, peak: 0.12 }); noise({ d: 0.02, f: 5000, peak: 0.05 }); },
  peg() { tone({ f: 1300 + Math.random() * 200, type: 'square', d: 0.018, peak: 0.07 }); },
  whoosh() { noise({ d: 0.7, f: 300, to: 3000, q: 0.8, peak: 0.22, a: 0.15 }); },
  swoosh() { noise({ d: 0.45, f: 2500, to: 400, q: 0.7, peak: 0.16, a: 0.05 }); },
  impact() { tone({ f: 110, to: 40, type: 'sine', d: 0.9, peak: 0.7 }); noise({ d: 0.5, f: 180, type: 'lowpass', peak: 0.4 }); tone({ f: 55, type: 'triangle', d: 1.4, peak: 0.3 }); },
  riser(d = 2) { noise({ d, f: 200, to: 6000, q: 2, peak: 0.18, a: d * 0.8 }); tone({ f: 200, to: 900, type: 'sawtooth', a: d * 0.9, d: 0.1, peak: 0.05 }); },
  beep(hi = false) { tone({ f: hi ? 1320 : 880, type: 'sine', d: hi ? 0.55 : 0.18, peak: 0.3 }); tone({ f: hi ? 1980 : 1320, type: 'sine', d: 0.12, peak: 0.08 }); },
  go() { [0, 4, 7, 12].forEach((s, i) => tone({ f: N(72 + s), type: 'sawtooth', t: 0, d: 0.7, peak: 0.07 })); this.impact(); },
  correct() { [72, 76, 79, 84].forEach((n, i) => { tone({ f: N(n), type: 'triangle', t: i * 0.09, d: 0.5, peak: 0.25 }); tone({ f: N(n + 12), type: 'sine', t: i * 0.09, d: 0.35, peak: 0.08 }); }); noise({ t: 0.3, d: 0.8, f: 8000, type: 'highpass', peak: 0.05 }); },
  wrong() { tone({ f: 220, to: 110, type: 'sawtooth', d: 0.55, peak: 0.16 }); tone({ f: 233, to: 116, type: 'square', d: 0.55, peak: 0.08 }); },
  locked() { tone({ f: 660, type: 'triangle', d: 0.08, peak: 0.2 }); tone({ f: 990, type: 'triangle', t: 0.08, d: 0.18, peak: 0.2 }); },
  reveal() { [60, 67, 72].forEach((n, i) => tone({ f: N(n), type: 'sawtooth', t: i * 0.05, d: 1.2, peak: 0.06 })); noise({ d: 1.2, f: 9000, type: 'highpass', peak: 0.04, a: 0.2 }); },
  sting() { [48, 55, 60, 64].forEach((n) => tone({ f: N(n), type: 'sawtooth', d: 1.6, peak: 0.07, a: 0.02 })); this.impact(); },
  boxOpen() { noise({ d: 0.9, f: 120, type: 'lowpass', peak: 0.35, a: 0.4 }); [79, 83, 86, 91, 95].forEach((n, i) => tone({ f: N(n), type: 'sine', t: 0.9 + i * 0.06, d: 0.9, peak: 0.1 })); tone({ f: 90, to: 45, t: 0.85, d: 0.6, peak: 0.5 }); },
  unlockClick() { tone({ f: 500, type: 'square', d: 0.04, peak: 0.15 }); tone({ f: 300, type: 'square', t: 0.07, d: 0.05, peak: 0.15 }); },
  heartbeat() { tone({ f: 60, type: 'sine', d: 0.15, peak: 0.6 }); tone({ f: 55, type: 'sine', t: 0.22, d: 0.2, peak: 0.45 }); },
  alarm() { for (let i = 0; i < 3; i++) tone({ f: 880, to: 440, type: 'sawtooth', t: i * 0.35, d: 0.3, peak: 0.08 }); },
  boom() { tone({ f: 80, to: 30, d: 1.6, peak: 0.8 }); noise({ d: 1.2, f: 90, type: 'lowpass', peak: 0.5 }); },
  drumroll(d = 3) { const c = ac(); if (!c) return; const n = Math.floor(d * 18); for (let i = 0; i < n; i++) noise({ t: i / 18, d: 0.06, f: 1800, q: 0.6, peak: 0.05 + 0.2 * (i / n) }); },
  fanfare() { const seq = [[60, 0], [64, 0.18], [67, 0.36], [72, 0.54], [67, 0.9], [72, 1.08]]; seq.forEach(([n, t]) => { tone({ f: N(n), type: 'sawtooth', t, d: 0.5, peak: 0.1 }); tone({ f: N(n - 12), type: 'square', t, d: 0.5, peak: 0.05 }); }); [60, 64, 67, 72].forEach((n) => tone({ f: N(n), type: 'sawtooth', t: 1.3, d: 2.4, peak: 0.06, a: 0.05 })); this.impact(); },
  sparkle() { for (let i = 0; i < 8; i++) tone({ f: N(84 + ((i * 5) % 12)), type: 'sine', t: i * 0.05, d: 0.3, peak: 0.05 }); },
};

// ---------- music loops (scheduled synth) ----------
function startSeq(name, { bpm, steps, voice }) {
  const c = ac(); if (!c || !enabled || loops[name]) return;
  const bus = c.createGain(); bus.gain.value = 0.0001; bus.connect(master);
  bus.gain.exponentialRampToValueAtTime(1, c.currentTime + 1.2);
  const stepDur = 60 / bpm / 2;
  let step = 0, next = c.currentTime + 0.1;
  const timer = setInterval(() => {
    while (next < c.currentTime + 0.25) { voice(step, next, stepDur, bus); step = (step + 1) % steps; next += stepDur; }
  }, 60);
  loops[name] = { timer, bus };
}
export function stopLoop(name) {
  const l = loops[name]; if (!l) return;
  clearInterval(l.timer);
  try { l.bus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.3); } catch {}
  setTimeout(() => { try { l.bus.disconnect(); } catch {} }, 1500);
  delete loops[name];
}
export function stopAllLoops(except = []) { Object.keys(loops).forEach((k) => !except.includes(k) && stopLoop(k)); }
const voiceTone = (bus, f, t, d, type, peak, a = 0.01) => tone({ f, t: t - ctx.currentTime, d, type, peak, a, dest: bus });

export const music = {
  // Heroic opening theme: pulsing bass + arpeggio + pads
  opening() {
    const prog = [[50, 57, 62, 65], [46, 53, 58, 62], [48, 55, 60, 64], [45, 52, 57, 61]];
    startSeq('opening', { bpm: 112, steps: 64, voice(step, t, sd, bus) {
      const chord = prog[Math.floor(step / 16) % 4];
      if (step % 2 === 0) voiceTone(bus, N(chord[0] - 12), t, sd * 1.6, 'sawtooth', 0.07);
      voiceTone(bus, N(chord[(step % 4) + 0] + 12), t, sd * 0.9, 'triangle', 0.045);
      if (step % 16 === 0) chord.forEach((n) => voiceTone(bus, N(n), t, sd * 15, 'sawtooth', 0.022, 0.4));
      if (step % 8 === 0) { tone({ f: 70, to: 40, t: t - ctx.currentTime, d: 0.4, peak: 0.25, dest: bus }); }
      if (step % 8 === 4) noise({ t: t - ctx.currentTime, d: 0.12, f: 2500, q: 0.7, peak: 0.05 });
    } });
  },
  // Suspense pad + heartbeat for riddles and sudden death
  suspense() {
    startSeq('suspense', { bpm: 70, steps: 32, voice(step, t, sd, bus) {
      if (step % 16 === 0) [38, 45, 50, 53].forEach((n) => voiceTone(bus, N(n), t, sd * 16, 'sawtooth', 0.02, 1.2));
      if (step % 4 === 0) { voiceTone(bus, 58, t, 0.15, 'sine', 0.35); voiceTone(bus, 52, t + 0.22, 0.2, 'sine', 0.25); }
      if (step % 8 === 6) voiceTone(bus, N(77 + (step % 3)), t, 0.6, 'sine', 0.025);
    } });
  },
  // Thinking clock for answering
  think() {
    startSeq('think', { bpm: 120, steps: 16, voice(step, t, sd, bus) {
      voiceTone(bus, step % 2 ? 1900 : 2300, t, 0.03, 'triangle', 0.035);
      if (step % 8 === 0) voiceTone(bus, N(45), t, sd * 7, 'sine', 0.06, 0.05);
    } });
  },
  // Chill break groove
  chill() {
    const prog = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]];
    startSeq('chill', { bpm: 84, steps: 64, voice(step, t, sd, bus) {
      const ch = prog[Math.floor(step / 16) % 4];
      if (step % 16 === 0) ch.forEach((n) => voiceTone(bus, N(n), t, sd * 15, 'triangle', 0.03, 0.6));
      if ([0, 3, 6, 10].includes(step % 16)) voiceTone(bus, N(ch[0] - 24), t, sd * 2, 'sine', 0.12);
      if (step % 2 === 1) voiceTone(bus, N(ch[(step >> 1) % 4] + 12), t, sd, 'sine', 0.025);
    } });
  },
  // Celebration anthem
  celebrate() {
    const prog = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]];
    startSeq('celebrate', { bpm: 128, steps: 64, voice(step, t, sd, bus) {
      const ch = prog[Math.floor(step / 16) % 4];
      if (step % 4 === 0) voiceTone(bus, N(ch[0] - 24), t, sd * 2, 'sawtooth', 0.08);
      if (step % 2 === 0) voiceTone(bus, N(ch[(step >> 1) % 3] + 12), t, sd, 'square', 0.03);
      if (step % 16 === 0) ch.forEach((n) => voiceTone(bus, N(n), t, sd * 14, 'sawtooth', 0.03, 0.1));
      if (step % 4 === 2) noise({ t: t - ctx.currentTime, d: 0.08, f: 7000, type: 'highpass', peak: 0.05 });
    } });
  },
};
