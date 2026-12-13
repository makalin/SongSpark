/**
 * Per-hit performance resolution shared by live playback, WAV/stem render & MIDI export:
 * - step probability (`hh?0.7`, `.degrade(0.3)`, `.every(n, degrade)`)
 * - velocity ranges (`.vel(0.4..1.0)`)
 * - humanized micro-timing + velocity drift (`.humanize(0.15)`)
 */

/** Small fast seeded PRNG (mulberry32). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Max humanize timing jitter in beats at `.humanize(1)` (≈ ±30 ms at 120 BPM). */
export const HUMANIZE_MAX_BEATS = 0.06;

/**
 * Decide whether `ev` sounds and how. Returns null when the step is skipped by probability,
 * otherwise { vel, timeOffsetBeats }.
 */
export function resolveEventPerformance(ev, fx = {}, rand = Math.random) {
  if (ev.prob !== undefined && rand() >= ev.prob) return null;

  const vMin = fx.velMin ?? 1;
  const vMax = fx.velMax ?? 1;
  let vel = vMax > vMin ? vMin + (vMax - vMin) * rand() : vMin;

  let timeOffsetBeats = 0;
  const h = fx.humanize || 0;
  if (h > 0) {
    timeOffsetBeats = (rand() * 2 - 1) * h * HUMANIZE_MAX_BEATS;
    vel *= 1 - h * 0.35 * rand();
  }
  return { vel: Math.max(0, vel), timeOffsetBeats };
}

/**
 * Route through a per-hit velocity gain when needed; returns the node to connect the voice into.
 */
export function velocityDestination(ctx, dest, vel) {
  if (Math.abs(vel - 1) < 1e-3) return dest;
  const g = ctx.createGain();
  g.gain.value = vel;
  g.connect(dest);
  return g;
}
