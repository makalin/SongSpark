/**
 * SongSpark 2.1 Polyphonic Multi-Engine Web Audio Synthesizer
 * Supports: sine, triangle, sawtooth, square, supersaw, fm, acid, pluck, pad, sub, bell, noise
 */

import { midiToFreq } from '../parser/theory.js';
import { getNoiseBuffer } from './reverb.js';

/**
 * Schedule a single pitched voice (or chord stack) into `destination`.
 */
export function triggerSynthEvent(ctx, destination, midis, when, durationSec, fx) {
  const sound = (fx.sound || 'sawtooth').toLowerCase();
  const count = Math.max(1, midis.length);
  const polyScale = 1 / Math.pow(count, 0.52);

  for (const midi of midis) {
    const freq = midiToFreq(midi);
    triggerSingleVoice(ctx, destination, freq, when, durationSec, fx, sound, polyScale);
  }
}

function triggerSingleVoice(ctx, dest, freq, when, durationSec, fx, sound, polyScale) {
  const env = ctx.createGain();
  const a = Math.max(0.002, fx.attack ?? 0.008);
  const d = Math.max(0.01, fx.decay ?? 0.16);
  const s = Math.max(0.0001, Math.min(1, fx.sustain ?? 0.45));
  const r = Math.max(0.015, fx.release ?? 0.22);

  let holdDur = Math.max(0.04, durationSec * 0.88);
  let peak = 0.42 * polyScale;

  // Tailored default envelopes for signature instruments
  let atk = a;
  let dec = d;
  let sus = s;
  let rel = r;

  if (sound === 'pad') {
    atk = Math.max(atk, 0.09);
    rel = Math.max(rel, 0.45);
    holdDur = Math.max(holdDur, durationSec * 0.96);
    peak *= 0.72;
  } else if (sound === 'pluck') {
    atk = 0.002;
    dec = Math.min(dec, 0.14);
    sus = 0.08;
    rel = Math.min(rel, 0.18);
  } else if (sound === 'bell') {
    atk = 0.002;
    dec = 0.42;
    sus = 0.05;
    rel = Math.max(rel, 0.55);
    peak *= 0.82;
  } else if (sound === 'sub') {
    atk = Math.max(atk, 0.008);
    sus = Math.max(sus, 0.65);
    peak *= 1.15;
  } else if (sound === 'acid') {
    atk = 0.003;
    dec = 0.16;
    sus = 0.28;
    rel = 0.12;
  }

  const noteEnd = when + holdDur;
  const stopTime = noteEnd + rel + 0.03;

  env.gain.setValueAtTime(0.0001, when);
  env.gain.linearRampToValueAtTime(peak, when + atk);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * sus), when + atk + dec);
  env.gain.setValueAtTime(Math.max(0.0002, peak * sus), Math.max(when + atk + dec, noteEnd));
  env.gain.exponentialRampToValueAtTime(0.0001, noteEnd + rel);

  let voiceOut = env;

  // Optional per-voice resonant filter envelope for acid / pluck / supersaw
  if (sound === 'acid' || sound === 'pluck') {
    const vFilter = ctx.createBiquadFilter();
    vFilter.type = 'lowpass';
    const baseCut = Math.min(fx.lpf || 4000, sound === 'acid' ? 3600 : 5200);
    const lowCut = Math.max(120, baseCut * (sound === 'acid' ? 0.18 : 0.25));
    vFilter.Q.setValueAtTime(sound === 'acid' ? Math.max(5.5, fx.q || 6) : 2.2, when);
    vFilter.frequency.setValueAtTime(Math.min(16000, baseCut * 1.45), when);
    vFilter.frequency.exponentialRampToValueAtTime(lowCut, when + dec + 0.04);
    env.connect(vFilter);
    voiceOut = vFilter;
  }

  voiceOut.connect(dest);

  const detuneAmt = fx.detune ?? 10;

  if (sound === 'supersaw' || sound === 'pad') {
    const wave = sound === 'pad' ? 'triangle' : 'sawtooth';
    const offsets = sound === 'pad' ? [-detuneAmt * 1.1, 0, detuneAmt * 1.1] : [-detuneAmt, 0, detuneAmt];
    const oscGain = ctx.createGain();
    oscGain.gain.value = 1 / offsets.length;
    oscGain.connect(env);

    for (let i = 0; i < offsets.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 1 && sound === 'pad' ? 'sawtooth' : wave;
      osc.frequency.setValueAtTime(freq, when);
      osc.detune.setValueAtTime(offsets[i], when);
      osc.connect(oscGain);
      osc.start(when);
      osc.stop(stopTime);
    }
    return;
  }

  if (sound === 'fm' || sound === 'bell') {
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const ratio = sound === 'bell' ? 3.5 : 2.0;
    const modDepth = sound === 'bell' ? freq * 2.8 : freq * 1.5;

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, when);
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * ratio, when);

    modGain.gain.setValueAtTime(modDepth, when);
    modGain.gain.exponentialRampToValueAtTime(Math.max(1, modDepth * 0.08), when + dec + 0.06);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);

    carrier.start(when);
    mod.start(when);
    carrier.stop(stopTime);
    mod.stop(stopTime);
    return;
  }

  if (sound === 'sub') {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const sub2Gain = ctx.createGain();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq * 1.015, when);
    osc1.frequency.exponentialRampToValueAtTime(freq, when + 0.025);
    osc2.frequency.setValueAtTime(freq * 2, when);
    sub2Gain.gain.value = 0.18;

    osc1.connect(env);
    osc2.connect(sub2Gain);
    sub2Gain.connect(env);
    osc1.start(when);
    osc2.start(when);
    osc1.stop(stopTime);
    osc2.stop(stopTime);
    return;
  }

  if (sound === 'noise') {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.min(12000, Math.max(180, freq * 2)), when);
    bp.Q.value = 2.5;
    src.connect(bp);
    bp.connect(env);
    src.start(when);
    src.stop(stopTime);
    return;
  }

  // Standard oscillator types: sine, triangle, sawtooth, square, acid, pluck
  const osc = ctx.createOscillator();
  const oscType =
    sound === 'sine' || sound === 'triangle' || sound === 'square' || sound === 'sawtooth'
      ? sound
      : 'sawtooth';
  osc.type = oscType;
  osc.frequency.setValueAtTime(freq, when);
  osc.connect(env);
  osc.start(when);
  osc.stop(stopTime);
}
