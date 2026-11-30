// Sound for Emberwood, synthesised live with WebAudio.
//
// No audio files ship with the game: every sound is an oscillator or a
// burst of filtered noise, built the moment it is needed. The context is
// created on the first user gesture (browsers demand it), and a soft
// wind loop runs underneath everything once the game starts.

/** The shared audio state: one context, one master gain, one wind loop. */
export function createAudio() {
  return {
    ctx: null,
    master: null,
    muted: false,
    wind: null,
  };
}

/** Create the context on first call; safe to call on every gesture. */
export function ensureAudio(audio) {
  if (audio.ctx !== null) {
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    return true;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.5;
    audio.master.connect(audio.ctx.destination);
    startWind(audio);
    return true;
  } catch {
    return false;
  }
}

/** Toggle the master gain between sounding and silent. */
export function toggleMute(audio) {
  audio.muted = !audio.muted;
  if (audio.master !== null) audio.master.gain.value = audio.muted ? 0 : 0.5;
  return audio.muted;
}

/**
 * The wind: looped brown-ish noise through a lowpass filter, quiet
 * enough to sit under the game. It is the only sound that never stops.
 */
function startWind(audio) {
  const ctx = audio.ctx;
  const length = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  const gain = ctx.createGain();
  gain.gain.value = 0.05;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(audio.master);
  source.start();
  audio.wind = { source, gain };
}

/** A short oscillator tone with a quick decay. */
function tone(audio, freq, duration, type, volume, slideTo) {
  if (audio.ctx === null || audio.master === null) return;
  const ctx = audio.ctx;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** A burst of filtered noise: the sound of chopping, fire and impacts. */
function noiseBurst(audio, duration, filterFreq, volume) {
  if (audio.ctx === null || audio.master === null) return;
  const ctx = audio.ctx;
  const now = ctx.currentTime;
  const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(audio.master);
  source.start(now);
}

/** The axe hitting wood or stone. */
export function playChop(audio) {
  noiseBurst(audio, 0.09, 900, 0.5);
  tone(audio, 160, 0.08, 'triangle', 0.25, 90);
}

/** A berry or a drop picked up: a small rising blip. */
export function playPickup(audio) {
  tone(audio, 620, 0.09, 'sine', 0.3, 940);
}

/** Something built: a warm wooden knock, twice. */
export function playBuild(audio) {
  noiseBurst(audio, 0.08, 500, 0.4);
  tone(audio, 220, 0.12, 'triangle', 0.3, 180);
  setTimeout(() => tone(audio, 260, 0.12, 'triangle', 0.25, 200), 90);
}

/** Eating: a soft, contented pop. */
export function playEat(audio) {
  tone(audio, 300, 0.1, 'sine', 0.3, 520);
}

/** The survivor is hurt: a low thud. */
export function playHurt(audio) {
  tone(audio, 140, 0.22, 'sawtooth', 0.3, 70);
  noiseBurst(audio, 0.15, 300, 0.35);
}

/** A wolf falls: a short descending yelp. */
export function playWolfDown(audio) {
  tone(audio, 420, 0.3, 'sawtooth', 0.22, 110);
}

/** The pack howls as night falls: two long, sliding tones. */
export function playHowl(audio) {
  tone(audio, 520, 0.9, 'sine', 0.16, 780);
  setTimeout(() => tone(audio, 460, 1.1, 'sine', 0.14, 700), 500);
}

/** Dawn breaks: a bright little chime. */
export function playDawn(audio) {
  tone(audio, 523, 0.18, 'sine', 0.22);
  setTimeout(() => tone(audio, 659, 0.18, 'sine', 0.22), 140);
  setTimeout(() => tone(audio, 784, 0.3, 'sine', 0.24), 280);
}

/** A campfire catches: a crackle of noise. */
export function playFire(audio) {
  noiseBurst(audio, 0.35, 1400, 0.3);
  noiseBurst(audio, 0.2, 700, 0.25);
}

/** A denied action: a dull, flat buzz. */
export function playDenied(audio) {
  tone(audio, 130, 0.12, 'square', 0.12, 110);
}
