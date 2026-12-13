/**
 * Procedural Stereo Convolution Reverb IR Generator & Waveshaper Curves
 * Inspired by Walzer's deterministic SplitMix64 stereo-decorrelated impulse synthesis.
 */

function makePrng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate a lush, stereo-decorrelated impulse response AudioBuffer
 * with pre-delay, smooth fade-in, exponential decay, and high-frequency damping.
 */
export function createReverbImpulse(ctx, { decay = 2.4, damping = 0.55, preDelay = 0.014 } = {}) {
  const sampleRate = ctx.sampleRate;
  const clampedDecay = Math.max(0.25, Math.min(8.0, decay));
  const length = Math.floor(sampleRate * (clampedDecay + preDelay + 0.1));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const preSamples = Math.floor(sampleRate * preDelay);
  const fadeSamples = Math.max(1, Math.floor(sampleRate * 0.012));

  // Two independent seeds for stereo decorrelation
  const rngL = makePrng(0x51a9c101);
  const rngR = makePrng(0x9e3779b9);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const rng = ch === 0 ? rngL : rngR;
    let lpState = 0;
    let energy = 0;

    for (let i = preSamples; i < length; i++) {
      const t = (i - preSamples) / (length - preSamples);
      const env = Math.pow(1 - t, 2.2) * Math.exp(-t * 3.6);
      const fade = i - preSamples < fadeSamples ? (i - preSamples) / fadeSamples : 1;
      const white = rng() * 2 - 1;

      // Progressive lowpass damping as tail ages
      const alpha = Math.max(0.06, 1 - damping * (0.25 + 0.75 * t));
      lpState = lpState + alpha * (white - lpState);

      const sample = lpState * env * fade;
      data[i] = sample;
      energy += sample * sample;
    }

    // L2 energy normalization so level stays consistent across decay lengths
    const norm = energy > 0 ? 0.36 / Math.sqrt(energy / sampleRate) : 1;
    const clampedNorm = Math.min(1.8, norm);
    for (let i = preSamples; i < length; i++) {
      data[i] *= clampedNorm;
    }
  }

  return buffer;
}

/**
 * Create a smooth tanh / cubic / bit-quantized waveshaper curve.
 */
export function createDriveCurve(drive = 0, crushBits = 0) {
  const n = 2048;
  const curve = new Float32Array(n);
  const k = 1 + drive * 28;
  const levels = crushBits > 0 ? Math.pow(2, Math.max(2, Math.min(12, crushBits))) : 0;

  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    let y = drive > 0.001 ? Math.tanh(x * k) / Math.tanh(k) : x;
    if (levels > 0) {
      y = Math.round(y * levels) / levels;
    }
    curve[i] = y;
  }
  return curve;
}

/**
 * Shared noise buffer for snare, hi-hat, clap, and noise synth voices.
 */
const noiseBufferCache = new WeakMap();

export function getNoiseBuffer(ctx) {
  let cached = noiseBufferCache.get(ctx);
  if (cached) return cached;
  const len = Math.floor(ctx.sampleRate * 2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  const rng = makePrng(0x243f6a88);
  for (let i = 0; i < len; i++) {
    data[i] = rng() * 2 - 1;
  }
  noiseBufferCache.set(ctx, buf);
  return buf;
}
