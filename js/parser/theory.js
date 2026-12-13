/**
 * Music theory helpers & 10-track chromatic wheel (Walzer-inspired).
 */

export const TRACK_COLORS = [
  '#f06262', // 01 Coral Red
  '#e9cb47', // 02 Solar Yellow
  '#82d64e', // 03 Acid Green
  '#3fd3a6', // 04 Mint Teal
  '#4cabf2', // 05 Sky Blue
  '#8f78f4', // 06 Electric Violet
  '#e25fd2', // 07 Neon Magenta
  '#f5944a', // 08 Tangerine
  '#c4e04a', // 09 Chartreuse
  '#5f86f2', // 10 Cobalt
];

export function getTrackColor(index) {
  return TRACK_COLORS[index % TRACK_COLORS.length];
}

const NOTE_BASE = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const CHORD_INTERVALS = {
  '': [0, 4, 7],
  maj: [0, 4, 7],
  M: [0, 4, 7],
  m: [0, 3, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  sus: [0, 5, 7],
  '5': [0, 7],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  M7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  min7: [0, 3, 7, 10],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  '9': [0, 4, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
};

/**
 * Convert MIDI note number to frequency in Hz (A4 = 69 = 440Hz).
 */
export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Parse a single note token like "A4", "C#5", "Bb2", "f#3" -> MIDI note or null.
 * Requires explicit octave digit when lowercase to avoid colliding with drum names (like "bd").
 */
export function parseNoteToMidi(token) {
  if (!token || typeof token !== 'string') return null;
  const match = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(token.trim());
  if (!match) return null;
  const [, letterRaw, acc, octStr] = match;
  const letter = letterRaw.toUpperCase();
  const base = NOTE_BASE[letter];
  if (base === undefined) return null;
  const shift = acc === '#' ? 1 : acc === 'b' ? -1 : 0;
  const octave = parseInt(octStr, 10);
  if (octave < -1 || octave > 8) return null;
  const midi = (octave + 1) * 12 + base + shift;
  return Math.max(0, Math.min(127, midi));
}

/**
 * Parse a chord symbol like "Cm7", "Gmaj7", "Bm", "F#7", "Em9", "Asus2"
 * into an array of MIDI notes (default octave 3/4).
 * Must start with an uppercase A-G and have an explicit chord quality suffix
 * (so "A", "B" aren't confused unless written "Am" or "A4").
 */
export function parseChordToMidi(token, defaultOctave = 3) {
  if (!token || typeof token !== 'string') return null;
  const match = /^([A-G])([#b]?)(maj9|maj7|min7|m7b5|madd9|add9|dim7|sus2|sus4|maj|min|dim|aug|sus|M7|m9|m7|m6|m|M|7|9|6|5)$/.exec(
    token.trim()
  );
  if (!match) return null;
  const [, letter, acc, quality] = match;
  const intervals = CHORD_INTERVALS[quality];
  if (!intervals) return null;
  const shift = acc === '#' ? 1 : acc === 'b' ? -1 : 0;
  const rootMidi = (defaultOctave + 1) * 12 + NOTE_BASE[letter] + shift;
  return intervals.map((iv) => Math.max(0, Math.min(127, rootMidi + iv)));
}

/**
 * Parse a pitch token:
 * - Bracketed chord list: "[B3,D4,F#4]"
 * - Single note: "C#4", "A4", "bb2"
 * - Chord symbol: "Bm", "Gmaj7", "Em9", "F#7"
 * Returns array of MIDI numbers, or null if this is a sample name (e.g., "bd", "sd", "hh").
 */
export function parsePitchToken(token, octaveOffset = 0) {
  const t = token.trim();
  if (!t) return null;

  // Bracketed explicit chord: [C4,Eb4,G4]
  if (t.startsWith('[') && t.endsWith(']') && t.includes(',')) {
    const parts = t.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean);
    const midis = [];
    for (const p of parts) {
      const m = parseNoteToMidi(p);
      if (m === null) return null;
      midis.push(Math.max(0, Math.min(127, m + octaveOffset * 12)));
    }
    return midis.length ? midis : null;
  }

  // Single note (uppercase or lowercase with octave, e.g. A4, c#3, Bb2)
  const single = parseNoteToMidi(t);
  if (single !== null) {
    return [Math.max(0, Math.min(127, single + octaveOffset * 12))];
  }

  // Named chord (uppercase root + chord quality)
  const chord = parseChordToMidi(t, 3 + octaveOffset);
  if (chord) return chord;

  return null;
}

export function midiToNoteName(midi) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const oct = Math.floor(midi / 12) - 1;
  return `${names[midi % 12]}${oct}`;
}

/* ------------------------------------------------------------------ */
/* Scales, degrees & Euclidean rhythms                                 */
/* ------------------------------------------------------------------ */

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  ionian: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  harmonicminor: [0, 2, 3, 5, 7, 8, 11],
  melodicminor: [0, 2, 3, 5, 7, 9, 11],
  pentatonic: [0, 2, 4, 7, 9],
  majpent: [0, 2, 4, 7, 9],
  minpent: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  wholetone: [0, 2, 4, 6, 8, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

/**
 * Parse a scale spec like "B:minor", "C#:dorian:4", "eb:blues" -> { rootMidi, intervals, name } or null.
 * Root octave defaults to 3 (B:minor -> degree 0 = B3).
 */
export function parseScale(spec, defaultOctave = 3) {
  if (!spec || typeof spec !== 'string') return null;
  const m = /^([A-Ga-g])([#b]?)\s*[:\s]\s*([a-zA-Z]+)(?:\s*:\s*(-?\d))?$/.exec(spec.trim().replace(/^["']|["']$/g, ''));
  if (!m) return null;
  const [, letterRaw, acc, nameRaw, octRaw] = m;
  const name = nameRaw.toLowerCase();
  const intervals = SCALES[name];
  if (!intervals) return null;
  const octave = octRaw !== undefined ? parseInt(octRaw, 10) : defaultOctave;
  const shift = acc === '#' ? 1 : acc === 'b' ? -1 : 0;
  const rootMidi = (octave + 1) * 12 + NOTE_BASE[letterRaw.toUpperCase()] + shift;
  return { rootMidi, intervals, name, label: `${letterRaw.toUpperCase()}${acc}:${name}` };
}

/**
 * Map a (possibly negative or >len) scale degree to a MIDI note. Degree 7 in a 7-note scale = root + 1 octave.
 */
export function degreeToMidi(scale, degree) {
  const len = scale.intervals.length;
  const oct = Math.floor(degree / len);
  const idx = ((degree % len) + len) % len;
  return Math.max(0, Math.min(127, scale.rootMidi + oct * 12 + scale.intervals[idx]));
}

/**
 * Bjorklund / Euclidean rhythm: distribute `pulses` onsets as evenly as possible over `steps`,
 * rotated left by `rotation`. euclid(3, 8) -> [1,0,0,1,0,0,1,0]
 */
export function euclid(pulses, steps, rotation = 0) {
  const n = Math.max(1, Math.min(64, Math.round(steps)));
  const k = Math.max(0, Math.min(n, Math.round(pulses)));
  let out;
  if (k === 0) out = new Array(n).fill(0);
  else if (k === n) out = new Array(n).fill(1);
  else {
    // Bjorklund: repeatedly pair remainder groups onto head groups
    let a = Array.from({ length: k }, () => [1]);
    let b = Array.from({ length: n - k }, () => [0]);
    while (b.length > 1) {
      const pairs = Math.min(a.length, b.length);
      const merged = [];
      for (let i = 0; i < pairs; i++) merged.push(a[i].concat(b[i]));
      const rest = a.length > pairs ? a.slice(pairs) : b.slice(pairs);
      a = merged;
      b = rest;
    }
    out = a.concat(b).flat();
  }
  const r = ((Math.round(rotation) % n) + n) % n;
  return out.slice(r).concat(out.slice(0, r));
}
