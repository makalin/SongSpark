/**
 * Procedural Studio Drum Synthesizer Fallback
 * Ensures every drum token (bd, sd, hh, oh, cp, rim, tom, sh, perc, 808, cr, rd)
 * plays immediately with crisp, punchy analog character even before WAV samples load.
 */

import { getNoiseBuffer } from './reverb.js';

export function triggerSynthDrum(ctx, dest, name, when, speed = 1.0) {
  const token = String(name || '').toLowerCase();
  const pitch = Math.max(0.35, Math.min(3, speed || 1));

  if (token === 'bd' || token === 'kick' || token === 'k') {
    // Punchy analog kick with pitch drop & transient click
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148 * pitch, when);
    osc.frequency.exponentialRampToValueAtTime(48 * pitch, when + 0.055);
    osc.frequency.exponentialRampToValueAtTime(36 * pitch, when + 0.24);

    env.gain.setValueAtTime(0.001, when);
    env.gain.linearRampToValueAtTime(0.95, when + 0.003);
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.34);

    osc.connect(env);
    env.connect(dest);
    osc.start(when);
    osc.stop(when + 0.36);

    // Click transient
    const click = ctx.createOscillator();
    const cEnv = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(900 * pitch, when);
    click.frequency.exponentialRampToValueAtTime(140, when + 0.014);
    cEnv.gain.setValueAtTime(0.28, when);
    cEnv.gain.exponentialRampToValueAtTime(0.001, when + 0.018);
    click.connect(cEnv);
    cEnv.connect(dest);
    click.start(when);
    click.stop(when + 0.022);
    return;
  }

  if (token === '808' || token === 'subkick') {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 * pitch, when);
    osc.frequency.exponentialRampToValueAtTime(41 * pitch, when + 0.08);
    env.gain.setValueAtTime(0.001, when);
    env.gain.linearRampToValueAtTime(0.95, when + 0.004);
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.65);
    osc.connect(env);
    env.connect(dest);
    osc.start(when);
    osc.stop(when + 0.68);
    return;
  }

  if (token === 'sd' || token === 'snare') {
    // Noise snare snap + body tone
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1200 * pitch, when);
    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(0.58, when);
    nEnv.gain.exponentialRampToValueAtTime(0.001, when + 0.19);
    noise.connect(hp);
    hp.connect(nEnv);
    nEnv.connect(dest);
    noise.start(when);
    noise.stop(when + 0.21);

    const body = ctx.createOscillator();
    const bEnv = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(215 * pitch, when);
    body.frequency.exponentialRampToValueAtTime(125 * pitch, when + 0.07);
    bEnv.gain.setValueAtTime(0.55, when);
    bEnv.gain.exponentialRampToValueAtTime(0.001, when + 0.13);
    body.connect(bEnv);
    bEnv.connect(dest);
    body.start(when);
    body.stop(when + 0.15);
    return;
  }

  if (token === 'hh' || token === 'ch' || token === 'hat') {
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6800 * pitch, when);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.32, when);
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.055);
    noise.connect(hp);
    hp.connect(env);
    env.connect(dest);
    noise.start(when);
    noise.stop(when + 0.065);
    return;
  }

  if (token === 'oh' || token === 'openhat' || token === 'cr' || token === 'rd') {
    const dur = token === 'cr' ? 0.65 : token === 'rd' ? 0.45 : 0.28;
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.setValueAtTime(5200 * pitch, when);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.34, when);
    env.gain.exponentialRampToValueAtTime(0.001, when + dur);
    noise.connect(bp);
    bp.connect(env);
    env.connect(dest);
    noise.start(when);
    noise.stop(when + dur + 0.03);
    return;
  }

  if (token === 'cp' || token === 'clap') {
    // 3-burst filtered clap
    const delays = [0, 0.011, 0.022];
    for (let i = 0; i < delays.length; i++) {
      const t = when + delays[i];
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450 * pitch, t);
      bp.Q.value = 1.6;
      const env = ctx.createGain();
      const tail = i === 2 ? 0.16 : 0.028;
      env.gain.setValueAtTime(0.42, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + tail);
      noise.connect(bp);
      bp.connect(env);
      env.connect(dest);
      noise.start(t);
      noise.stop(t + tail + 0.02);
    }
    return;
  }

  if (token === 'rim' || token === 'perc') {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime((token === 'rim' ? 520 : 340) * pitch, when);
    osc.frequency.exponentialRampToValueAtTime(160 * pitch, when + 0.045);
    env.gain.setValueAtTime(0.46, when);
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.06);
    osc.connect(env);
    env.connect(dest);
    osc.start(when);
    osc.stop(when + 0.07);
    return;
  }

  if (token === 'sh' || token === 'shaker') {
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(5400 * pitch, when);
    bp.Q.value = 1.1;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, when);
    env.gain.linearRampToValueAtTime(0.24, when + 0.015);
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.09);
    noise.connect(bp);
    bp.connect(env);
    env.connect(dest);
    noise.start(when);
    noise.stop(when + 0.1);
    return;
  }

  // Tom or generic melodic percussive hit
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(175 * pitch, when);
  osc.frequency.exponentialRampToValueAtTime(86 * pitch, when + 0.14);
  env.gain.setValueAtTime(0.55, when);
  env.gain.exponentialRampToValueAtTime(0.001, when + 0.2);
  osc.connect(env);
  env.connect(dest);
  osc.start(when);
  osc.stop(when + 0.22);
}
