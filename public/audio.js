// Efeitos sonoros sintetizados com WebAudio (sem arquivos externos).
let ctx = null;
let master = null;
let crowdGain = null;

function noiseBuffer(seconds) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = 0.7;
  master.connect(ctx.destination);
  const crowd = ctx.createBufferSource();
  crowd.buffer = noiseBuffer(3);
  crowd.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 700;
  band.Q.value = 0.6;
  crowdGain = ctx.createGain();
  crowdGain.gain.value = 0.025;
  crowd.connect(band).connect(crowdGain).connect(master);
  crowd.start();
}

function burst({ freq = 180, decay = 0.12, gain = 0.6, noise = 0.4, type = 'sine', when = 0 }) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq * 1.6, t);
  osc.frequency.exponentialRampToValueAtTime(freq, t + decay * 0.6);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + decay + 0.02);
  if (noise > 0) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(decay + 0.05);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1200;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(noise, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + decay * 0.5);
    src.connect(hp).connect(ng).connect(master);
    src.start(t);
  }
}

export const sfx = {
  hit(power = 0.5) { burst({ freq: 140 + power * 80, decay: 0.1 + power * 0.08, gain: 0.5 + power * 0.4, noise: 0.25 + power * 0.5 }); },
  set() { burst({ freq: 320, decay: 0.07, gain: 0.35, noise: 0.15 }); },
  bounce(strength = 1) { burst({ freq: 90, decay: 0.12, gain: Math.min(0.6, 0.15 + strength * 0.05), noise: 0.1 }); },
  net() { burst({ freq: 70, decay: 0.25, gain: 0.4, noise: 0.35, type: 'triangle' }); },
  blip() { burst({ freq: 880, decay: 0.08, gain: 0.15, noise: 0, type: 'square' }); },
  perfect() { [0, 0.07, 0.14].forEach((when, i) => burst({ freq: 660 * (1 + i * 0.26), decay: 0.12, gain: 0.18, noise: 0, type: 'triangle', when })); },
  whistle(long = false) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 2900;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 38;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain).connect(osc.frequency);
    const g = ctx.createGain();
    const dur = long ? 0.9 : 0.35;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.03);
    g.gain.setValueAtTime(0.18, t + dur - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t); lfo.start(t);
    osc.stop(t + dur); lfo.stop(t + dur);
  },
  cheer(amount = 1) {
    if (!crowdGain) return;
    const t = ctx.currentTime;
    crowdGain.gain.cancelScheduledValues(t);
    crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
    crowdGain.gain.linearRampToValueAtTime(0.025 + 0.22 * amount, t + 0.25);
    crowdGain.gain.exponentialRampToValueAtTime(0.025, t + 2.6);
  },
};
