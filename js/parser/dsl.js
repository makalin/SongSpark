/**
 * SongSpark 2.1 DSL Parser
 *
 * Backward-compatible with ALL classic SongSpark patterns & .jsong files:
 *   bd sd hh*2 cp
 *   bd|A4 hh sd|E5 hh
 *   @4 bd sd bd sd
 *   @16 A4 C5 E5 G5 ...
 *
 * Plus expressive SongSpark 2.0 multi-track & DSP syntax:
 *   @title Midnight Kanal
 *   @bpm 112
 *   @bars 4
 *   @swing 0.12
 *
 *   sub:   @4  <B1 G1 E1 F#1> ~ ~ ~
 *          .sound(sub).lpf(340).gain(0.95)
 *   pad:   @2  <[B3,D4,F#4] [G3,B3,D4] [E3,G3,B3] [F#3,A#3,C#4]>
 *          .sound(pad).lpf(1400).reverb(0.55, 3.0).duck(0.55)
 *   kick:  @16 bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~
 *          .drive(0.18).min(40).during(1..4)
 */

import { degreeToMidi, euclid, getTrackColor, parseNoteToMidi, parsePitchToken, parseScale } from './theory.js';

export const DEFAULT_TRACK_FX = Object.freeze({
  sound: 'sawtooth',
  gain: 0.85,
  pan: 0,
  lpf: 16000,
  hpf: 20,
  bpf: 0,
  q: 1.0,
  wobbleRate: 0,
  wobbleDepth: 0,
  attack: 0.008,
  decay: 0.16,
  sustain: 0.45,
  release: 0.22,
  drive: 0,
  crush: 0,
  delayMix: 0,
  delayTime: 3 / 16, // beats fraction (in bars: 3/16 = dotted 8th)
  delayFeedback: 0.4,
  reverbMix: 0,
  reverbDecay: 2.2,
  chorus: 0,
  duck: 0,
  duckRelease: 0.22,
  minIntensity: 0,
  duringStart: 1,
  duringEnd: null, // null = full song bars
  octave: 0,
  detune: 10,
  swing: null, // null = inherit global swing
  speed: 1.0,
  // Pattern transforms & performance (SongSpark 2.1)
  scale: null, // e.g. 'B:minor' (track override of @scale)
  fast: 1,
  slow: 1,
  rev: false,
  rot: 0,
  every: null, // [{ n, op, arg, offset }]
  degrade: 0,
  humanize: 0,
  velMin: 1,
  velMax: 1,
});

function parseNumberOrFraction(raw) {
  const s = String(raw ?? '').trim().replace(/^["']|["']$/g, '');
  if (!s) return NaN;
  if (s.includes('/')) {
    const [a, b] = s.split('/').map(Number);
    if (Number.isFinite(a) && Number.isFinite(b) && b !== 0) return a / b;
  }
  return Number(s);
}

/**
 * Strip inline comment (`//` or `#`, without breaking pitch sharps like `F#4` or `C#5`!).
 * Note: `#` starts a comment only at line start or when preceded by whitespace.
 */
function findCommentStart(line) {
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '/' && line[i + 1] === '/') return i;
    if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) return i;
  }
  return line.length;
}

/**
 * Extract chained `.method(args)` calls from a string segment.
 * Returns { patternPart, calls: [{ name, rawArgs, args, span, argSpan }] }
 */
function extractMethodChains(codeSeg, segOffset) {
  const calls = [];
  // Match `.methodName(args)` where methodName starts with [a-zA-Z]
  const re = /\.([a-zA-Z_][a-zA-Z0-9_]*)\(([^)]*)\)/g;
  let firstCallIdx = codeSeg.length;
  let m;
  while ((m = re.exec(codeSeg)) !== null) {
    if (m.index < firstCallIdx) firstCallIdx = m.index;
    const name = m[1].toLowerCase();
    const rawArgs = m[2];
    const argStart = segOffset + m.index + 1 + m[1].length + 1;
    const argEnd = argStart + rawArgs.length;
    const args = rawArgs
      .split(',')
      .map((a) => a.trim())
      .filter((a) => a.length > 0);
    calls.push({
      name,
      rawArgs,
      args,
      span: [segOffset + m.index, segOffset + m.index + m[0].length],
      argSpan: [argStart, argEnd],
    });
  }
  const patternPart = codeSeg.slice(0, firstCallIdx);
  return { patternPart, calls };
}

/**
 * Apply parsed `.method(...)` calls onto a track's FX config.
 */
function applyFxCalls(fx, calls, errors, lineNum) {
  for (const call of calls) {
    const { name, args } = call;
    const n0 = parseNumberOrFraction(args[0]);
    const n1 = parseNumberOrFraction(args[1]);
    const n2 = parseNumberOrFraction(args[2]);
    const n3 = parseNumberOrFraction(args[3]);
    const s0 = (args[0] || '').replace(/^["']|["']$/g, '').toLowerCase();

    switch (name) {
      case 'sound':
      case 'synth':
      case 'wave':
        if (s0) fx.sound = s0 === 'saw' ? 'sawtooth' : s0 === 'tri' ? 'triangle' : s0 === 'sqr' ? 'square' : s0;
        break;
      case 'gain':
      case 'vol':
        if (Number.isFinite(n0)) fx.gain = Math.max(0, Math.min(2, n0));
        break;
      case 'pan':
        if (Number.isFinite(n0)) fx.pan = Math.max(-1, Math.min(1, n0));
        break;
      case 'lpf':
      case 'cutoff':
        if (Number.isFinite(n0)) fx.lpf = Math.max(40, Math.min(20000, n0));
        break;
      case 'hpf':
        if (Number.isFinite(n0)) fx.hpf = Math.max(20, Math.min(16000, n0));
        break;
      case 'bpf':
        if (Number.isFinite(n0)) fx.bpf = Math.max(0, Math.min(16000, n0));
        break;
      case 'q':
      case 'res':
      case 'resonance':
        if (Number.isFinite(n0)) fx.q = Math.max(0.2, Math.min(20, n0));
        break;
      case 'wobble':
      case 'lfo':
        if (Number.isFinite(n0)) fx.wobbleRate = Math.max(0, Math.min(16, n0));
        fx.wobbleDepth = Number.isFinite(n1) ? Math.max(0, Math.min(8000, n1)) : 600;
        break;
      case 'adsr':
        if (Number.isFinite(n0)) fx.attack = Math.max(0.001, Math.min(4, n0));
        if (Number.isFinite(n1)) fx.decay = Math.max(0.005, Math.min(4, n1));
        if (Number.isFinite(n2)) fx.sustain = Math.max(0, Math.min(1, n2));
        if (Number.isFinite(n3)) fx.release = Math.max(0.005, Math.min(6, n3));
        break;
      case 'attack':
        if (Number.isFinite(n0)) fx.attack = Math.max(0.001, Math.min(4, n0));
        break;
      case 'decay':
        if (Number.isFinite(n0)) fx.decay = Math.max(0.005, Math.min(4, n0));
        break;
      case 'release':
        if (Number.isFinite(n0)) fx.release = Math.max(0.005, Math.min(6, n0));
        break;
      case 'drive':
      case 'dist':
      case 'shape':
        if (Number.isFinite(n0)) fx.drive = Math.max(0, Math.min(1, n0));
        break;
      case 'crush':
      case 'bits':
        if (Number.isFinite(n0)) fx.crush = Math.max(0, Math.min(16, n0));
        break;
      case 'delay':
      case 'echo':
        if (Number.isFinite(n0)) fx.delayMix = Math.max(0, Math.min(1, n0));
        if (Number.isFinite(n1)) fx.delayTime = Math.max(1 / 32, Math.min(2, n1));
        if (Number.isFinite(n2)) fx.delayFeedback = Math.max(0, Math.min(0.92, n2));
        break;
      case 'delaytime':
        if (Number.isFinite(n0)) fx.delayTime = Math.max(1 / 32, Math.min(2, n0));
        break;
      case 'delayfb':
        if (Number.isFinite(n0)) fx.delayFeedback = Math.max(0, Math.min(0.92, n0));
        break;
      case 'reverb':
      case 'room':
        if (Number.isFinite(n0)) fx.reverbMix = Math.max(0, Math.min(1, n0));
        if (Number.isFinite(n1)) fx.reverbDecay = Math.max(0.2, Math.min(8, n1));
        break;
      case 'chorus':
        if (Number.isFinite(n0)) fx.chorus = Math.max(0, Math.min(1, n0));
        break;
      case 'duck':
      case 'sidechain':
        if (Number.isFinite(n0)) fx.duck = Math.max(0, Math.min(0.95, n0));
        if (Number.isFinite(n1)) fx.duckRelease = Math.max(0.05, Math.min(1.5, n1));
        break;
      case 'min':
      case 'intensity':
      case 'gate':
        if (Number.isFinite(n0)) fx.minIntensity = Math.max(0, Math.min(100, Math.round(n0)));
        break;
      case 'during': {
        const rangeStr = (args[0] || '').replace(/^["']|["']$/g, '');
        const rm = /^(\d+)\s*(?:\.\.|-)\s*(\d+)$/.exec(rangeStr);
        if (rm) {
          fx.duringStart = Math.max(1, parseInt(rm[1], 10));
          fx.duringEnd = Math.max(fx.duringStart, parseInt(rm[2], 10));
        } else if (Number.isFinite(n0)) {
          fx.duringStart = Math.max(1, Math.round(n0));
          fx.duringEnd = Number.isFinite(n1) ? Math.max(fx.duringStart, Math.round(n1)) : fx.duringStart;
        }
        break;
      }
      case 'oct':
      case 'octave':
        if (Number.isFinite(n0)) fx.octave = Math.max(-3, Math.min(3, Math.round(n0)));
        break;
      case 'detune':
        if (Number.isFinite(n0)) fx.detune = Math.max(0, Math.min(100, n0));
        break;
      case 'swing':
        if (Number.isFinite(n0)) fx.swing = Math.max(0, Math.min(0.65, n0));
        break;
      case 'speed':
        if (Number.isFinite(n0)) fx.speed = Math.max(0.25, Math.min(4, n0));
        break;
      case 'scale':
      case 'key': {
        const spec = (args[0] || '').replace(/^["']|["']$/g, '');
        if (parseScale(spec)) fx.scale = spec;
        else errors.push({ line: lineNum, message: `Unknown scale "${spec}" (try B:minor, C:dorian, F#:blues:4)` });
        break;
      }
      case 'fast':
      case 'density':
        if (Number.isFinite(n0) && n0 > 0) fx.fast = Math.max(0.125, Math.min(8, n0));
        break;
      case 'slow':
        if (Number.isFinite(n0) && n0 > 0) fx.slow = Math.max(0.125, Math.min(8, n0));
        break;
      case 'rev':
        fx.rev = !(args[0] === '0' || /^false$/i.test(args[0] || ''));
        break;
      case 'rot':
      case 'shift':
        if (Number.isFinite(n0)) fx.rot = Math.round(n0);
        break;
      case 'every': {
        const op = parseEveryOp(args[1]);
        if (!Number.isFinite(n0) || n0 < 1 || !op) {
          errors.push({ line: lineNum, message: `.every(n, op[, offset]) expects op: rev, fast, slow, degrade, rot, mute` });
          break;
        }
        if (!fx.every) fx.every = [];
        fx.every.push({ n: Math.round(n0), ...op, offset: Number.isFinite(n2) ? Math.round(n2) : 0 });
        break;
      }
      case 'degrade':
        fx.degrade = Number.isFinite(n0) ? Math.max(0, Math.min(1, n0)) : 0.5;
        break;
      case 'humanize':
      case 'human':
        fx.humanize = Number.isFinite(n0) ? Math.max(0, Math.min(1, n0)) : 0.15;
        break;
      case 'vel':
      case 'velocity': {
        const rangeStr = (args[0] || '').replace(/^["']|["']$/g, '');
        const rm = /^(\d*\.?\d+)\s*\.\.\s*(\d*\.?\d+)$/.exec(rangeStr);
        let lo = n0;
        let hi = Number.isFinite(n1) ? n1 : n0;
        if (rm) {
          lo = parseFloat(rm[1]);
          hi = parseFloat(rm[2]);
        }
        if (Number.isFinite(lo) && Number.isFinite(hi)) {
          fx.velMin = Math.max(0, Math.min(1.5, Math.min(lo, hi)));
          fx.velMax = Math.max(0, Math.min(1.5, Math.max(lo, hi)));
        }
        break;
      }
      default:
        errors.push({ line: lineNum, message: `Unknown effect ".${name}()" on line ${lineNum}` });
    }
  }
}

/**
 * Tokenize pattern string while respecting `[...]` chords and `<...>` bar alternations,
 * and preserving exact character offsets for sounding-note highlights!
 */
function tokenizePattern(str, baseOffset) {
  const tokens = [];
  let i = 0;
  const len = str.length;

  while (i < len) {
    while (i < len && /\s/.test(str[i])) i++;
    if (i >= len) break;

    const start = i;
    if (str[i] === '<') {
      // Bar alternation group `<a b c d>`
      let depth = 1;
      i++;
      while (i < len && depth > 0) {
        if (str[i] === '<') depth++;
        else if (str[i] === '>') depth--;
        i++;
      }
      // Check optional *repeat after >
      while (i < len && !/\s/.test(str[i])) i++;
      tokens.push({
        raw: str.slice(start, i),
        kind: 'alt',
        span: [baseOffset + start, baseOffset + i],
      });
      continue;
    }

    // Standard token (may contain [C4,E4,G4], |, *n)
    let bracketDepth = 0;
    while (i < len) {
      const ch = str[i];
      if (ch === '[' || ch === '(') bracketDepth++;
      else if (ch === ']' || ch === ')') bracketDepth = Math.max(0, bracketDepth - 1);
      else if (/\s/.test(ch) && bracketDepth === 0) break;
      i++;
    }

    const raw = str.slice(start, i);
    tokens.push({
      raw,
      kind: 'slot',
      span: [baseOffset + start, baseOffset + i],
    });
  }

  return tokens;
}

const EVERY_OPS = new Set(['rev', 'fast', 'slow', 'degrade', 'rot', 'mute', 'silence']);

function parseEveryOp(raw) {
  const m = /^\s*["']?([a-z]+)["']?[\s(]*(-?[\d./]+)?\)?\s*$/i.exec(String(raw ?? ''));
  if (!m) return null;
  const op = m[1].toLowerCase();
  if (!EVERY_OPS.has(op)) return null;
  const argNum = m[2] !== undefined ? parseNumberOrFraction(m[2]) : NaN;
  return { op: op === 'silence' ? 'mute' : op, arg: Number.isFinite(argNum) ? argNum : null };
}

/**
 * Resolve a single pitch/sample token to a step item, honouring an active scale for degree numbers.
 */
function resolveStepItem(token, span, pitchCtx) {
  const { octaveOffset = 0, scale = null } = pitchCtx || {};
  if (scale) {
    // Bare scale degrees: 0 2 4 -1 7 (|n| <= 48 so sample names like "808" stay samples)
    if (/^-?\d+$/.test(token) && Math.abs(parseInt(token, 10)) <= 48) {
      const midi = degreeToMidi(scale, parseInt(token, 10)) + octaveOffset * 12;
      return { type: 'note', label: token, midis: [Math.max(0, Math.min(127, midi))], span };
    }
    // Degree chords: [0,2,4]  (mixing with note names is allowed: [0,E4])
    if (token.startsWith('[') && token.endsWith(']') && token.includes(',')) {
      const parts = token.slice(1, -1).split(',').map((p) => p.trim()).filter(Boolean);
      const midis = [];
      for (const p of parts) {
        if (/^-?\d+$/.test(p)) midis.push(degreeToMidi(scale, parseInt(p, 10)) + octaveOffset * 12);
        else {
          const m = parseNoteToMidi(p);
          if (m === null) return { type: 'sample', label: token, sample: token, span };
          midis.push(m + octaveOffset * 12);
        }
      }
      return { type: 'note', label: token, midis: midis.map((m) => Math.max(0, Math.min(127, m))), span };
    }
  }
  const midis = parsePitchToken(token, octaveOffset);
  if (midis) return { type: 'note', label: token, midis, span };
  return { type: 'sample', label: token, sample: token, span };
}

/**
 * Expand a single slot token (which may contain `a|b|c`, `tok*n`, Euclidean `tok(k,n[,rot])`,
 * or probability `tok?0.6`) into step entries.
 */
function expandSlotToken(raw, span, pitchCtx) {
  // Split parallel items on `|` (outside brackets / parens)
  const parallels = [];
  let buf = '';
  let depth = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '[' || ch === '(') depth++;
    else if (ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
    if (ch === '|' && depth === 0) {
      if (buf) parallels.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf) parallels.push(buf);

  // Each part becomes { base, hits: boolean[], prob }
  let maxLen = 1;
  const parsedParts = parallels.map((p) => {
    let part = p;
    let prob = 1;
    const pm = /\?(\d*\.?\d+)?/.exec(part);
    if (pm) {
      prob = pm[1] !== undefined ? Math.max(0, Math.min(1, parseFloat(pm[1]))) : 0.5;
      part = part.slice(0, pm.index) + part.slice(pm.index + pm[0].length);
    }

    let base = part;
    let hits = [true];
    const em = /^(.+?)\((\d+)\s*,\s*(\d+)(?:\s*,\s*(-?\d+))?\)$/.exec(part);
    if (em) {
      base = em[1];
      hits = euclid(parseInt(em[2], 10), parseInt(em[3], 10), em[4] ? parseInt(em[4], 10) : 0).map(Boolean);
    } else {
      const starIdx = part.lastIndexOf('*');
      if (starIdx > 0) {
        const count = parseInt(part.slice(starIdx + 1), 10);
        if (Number.isFinite(count) && count >= 1 && count <= 64) {
          base = part.slice(0, starIdx);
          hits = new Array(count).fill(true);
        }
      }
    }
    if (hits.length > maxLen) maxLen = hits.length;
    return { base: base.trim(), hits, prob };
  });

  const steps = [];
  for (let r = 0; r < maxLen; r++) {
    const stepItems = [];
    for (const part of parsedParts) {
      // When writing `bd|hh*4`, bd plays on step 0, hh plays on steps 0..3
      if (r >= part.hits.length || !part.hits[r]) continue;
      const token = part.base;
      if (!token || token === '~' || token === '-' || token === '.') continue;
      const item = resolveStepItem(token, span, pitchCtx);
      if (part.prob < 1) item.prob = part.prob;
      stepItems.push(item);
    }
    steps.push(stepItems);
  }

  return steps;
}

/**
 * Effective steps-per-bar after `.fast()` / `.slow()`.
 */
function effectiveDivision(division, fx) {
  const factor = (fx.fast || 1) / (fx.slow || 1);
  return Math.max(1, Math.min(128, Math.round(division * factor)));
}

/**
 * Apply per-bar pattern transforms: `.rot()`, `.rev()`, `.every(n, op)`.
 * Returns { steps, probScale }.
 */
function transformBarSteps(steps, barIdx, fx) {
  let out = steps.slice();
  let probScale = 1 - (fx.degrade || 0);
  const len = out.length;
  const rotate = (arr, k) => {
    const r = ((k % arr.length) + arr.length) % arr.length;
    return arr.slice(r).concat(arr.slice(0, r));
  };

  if (fx.rot && len) out = rotate(out, fx.rot);
  if (fx.rev) out.reverse();

  for (const rule of fx.every || []) {
    if (((barIdx - rule.offset) % rule.n + rule.n) % rule.n !== 0) continue;
    if (rule.op === 'rev') out.reverse();
    else if (rule.op === 'rot') out = rotate(out, rule.arg ?? 1);
    else if (rule.op === 'mute') out = out.map(() => []);
    else if (rule.op === 'degrade') probScale *= 1 - (rule.arg ?? 0.5);
    else if (rule.op === 'fast') {
      const f = Math.max(1, Math.round(rule.arg ?? 2));
      const src = out;
      out = src.map((_, s) => src[(s * f) % src.length]);
    } else if (rule.op === 'slow') {
      const f = Math.max(1, Math.round(rule.arg ?? 2));
      const src = out;
      out = src.map((_, s) => (s % f === 0 ? src[Math.floor(s / f)] : []));
    }
  }
  return { steps: out, probScale };
}

/**
 * Expand a track's tokenized pattern across `totalBars` bars.
 * Handles `<a b c d>` bar alternations, wraps shorter patterns cleanly across bars,
 * and applies per-bar transforms & step probabilities.
 */
function buildTrackEvents(track, tokens, totalBars, pitchCtx) {
  const division = track.division;
  const stepBeats = 4 / division;
  const events = [];
  const stepGrid = []; // compact visual summary for timeline

  const parseAltOptions = (raw, span) => {
    const closeIdx = raw.lastIndexOf('>');
    const inner = closeIdx > 0 ? raw.slice(1, closeIdx) : raw.slice(1);
    const tail = closeIdx > 0 ? raw.slice(closeIdx + 1) : '';
    const repeatMatch = /^\*(\d+)$/.exec(tail);
    const repeat = repeatMatch ? Math.min(32, Math.max(1, parseInt(repeatMatch[1], 10))) : 1;
    const opts = tokenizePattern(inner, span[0] + 1);
    return { opts, repeat };
  };

  const hasAlternation = tokens.some((t) => t.kind === 'alt');
  let seqSteps = null;
  let getBarSteps;

  if (hasAlternation) {
    getBarSteps = (bar) => {
      const barSteps = [];
      for (const tok of tokens) {
        if (tok.kind === 'alt') {
          const { opts, repeat } = parseAltOptions(tok.raw, tok.span);
          if (opts.length === 0) continue;
          const chosen = opts[bar % opts.length];
          for (let r = 0; r < repeat; r++) barSteps.push(...expandSlotToken(chosen.raw, chosen.span, pitchCtx));
        } else {
          barSteps.push(...expandSlotToken(tok.raw, tok.span, pitchCtx));
        }
      }
      if (barSteps.length === 0) return [];
      return Array.from({ length: division }, (_, s) => barSteps[s % barSteps.length]);
    };
  } else {
    seqSteps = [];
    for (const tok of tokens) seqSteps.push(...expandSlotToken(tok.raw, tok.span, pitchCtx));
    if (seqSteps.length === 0) return { events, stepGrid, rawStepCount: 0 };
    getBarSteps = (bar) => Array.from({ length: division }, (_, s) => seqSteps[(bar * division + s) % seqSteps.length]);
  }

  const sustains = ['pad', 'sub', 'bell', 'fm'].includes(track.fx.sound);
  const seqLengthBeats = seqSteps ? seqSteps.length * stepBeats : division * stepBeats;

  for (let bar = 0; bar < totalBars; bar++) {
    const raw = getBarSteps(bar);
    if (raw.length === 0) continue;
    const { steps, probScale } = transformBarSteps(raw, bar, track.fx);

    for (let s = 0; s < steps.length; s++) {
      const items = steps[s];
      if (!items || items.length === 0) continue;
      const beatTime = bar * 4 + s * stepBeats;

      // Sustain notes on pads/bass until the next non-empty step (clamped to the bar)
      let nextStepDelta = 1;
      if (!hasAlternation && sustains && items[0].type === 'note') {
        for (let k = 1; k < Math.min(seqSteps.length, division); k++) {
          const peek = steps[(s + k) % steps.length];
          if (peek && peek.length > 0) break;
          nextStepDelta++;
        }
      }

      for (const item of items) {
        const prob = (item.prob ?? 1) * probScale;
        const ev = {
          ...item,
          trackId: track.id,
          trackIndex: track.index,
          bar: bar + 1,
          step: s,
          timeBeats: beatTime,
          durationBeats: stepBeats * nextStepDelta,
        };
        if (prob < 1) ev.prob = Math.max(0, prob);
        else delete ev.prob;
        events.push(ev);
      }
      stepGrid.push({
        bar: bar + 1,
        step: s,
        beatTime,
        count: items.length,
        isNote: items[0].type === 'note',
        seqLengthBeats,
      });
    }
  }

  return { events, stepGrid, rawStepCount: seqSteps ? seqSteps.length : division };
}

/**
 * Main parse entry point.
 * Returns a compiled Song Score object:
 *   { meta, tracks, events, bars, bpm, swing, errors, methodCalls, lineTrackMap }
 */
export function parseSong(source, fallbackBpm = 120) {
  const text = String(source || '');
  const lines = text.split('\n');
  const errors = [];
  const meta = {
    title: null,
    bpm: null,
    bars: null,
    swing: 0,
    reverbDecay: 2.2,
    composer: null,
    description: null,
    scale: null,
  };

  const rawTracks = [];
  const lineTrackMap = new Map(); // 0-based lineIndex -> trackIndex
  const allMethodCalls = [];
  let charOffset = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const rawLine = lines[lineIdx];
    const lineStart = charOffset;
    charOffset += rawLine.length + 1;

    const commentIdx = findCommentStart(rawLine);
    const codePart = rawLine.slice(0, commentIdx);
    const trimmed = codePart.trim();
    if (!trimmed) continue;

    // 1) Global directives: @bpm 120, @bars 4, @title ..., @swing 0.12
    const dirMatch = /^@(bpm|bars|swing|title|composer|description|reverb|scale|key)\s+(.+)$/i.exec(trimmed);
    if (dirMatch) {
      const key = dirMatch[1].toLowerCase();
      const val = dirMatch[2].trim();
      if (key === 'bpm') {
        const n = parseFloat(val);
        if (Number.isFinite(n) && n >= 20 && n <= 300) meta.bpm = Math.round(n);
        else errors.push({ line: lineIdx + 1, message: `Invalid @bpm "${val}"` });
      } else if (key === 'bars') {
        const n = parseInt(val, 10);
        if (Number.isFinite(n) && n >= 1 && n <= 64) meta.bars = n;
        else errors.push({ line: lineIdx + 1, message: `Invalid @bars "${val}"` });
      } else if (key === 'swing') {
        const n = parseFloat(val);
        if (Number.isFinite(n)) meta.swing = Math.max(0, Math.min(0.65, n));
      } else if (key === 'reverb') {
        const n = parseFloat(val);
        if (Number.isFinite(n)) meta.reverbDecay = Math.max(0.3, Math.min(8, n));
      } else if (key === 'scale' || key === 'key') {
        const spec = val.replace(/^["']|["']$/g, '');
        if (parseScale(spec)) meta.scale = spec;
        else errors.push({ line: lineIdx + 1, message: `Unknown scale "${spec}" (try B:minor, C:dorian, F#:blues:4)` });
      } else if (key === 'title') {
        meta.title = val.replace(/^["']|["']$/g, '');
      } else if (key === 'composer') {
        meta.composer = val.replace(/^["']|["']$/g, '');
      } else if (key === 'description') {
        meta.description = val.replace(/^["']|["']$/g, '');
      }
      continue;
    }

    // 2) Continuation FX chain line: starts with `.method(...)`
    if (trimmed.startsWith('.') && rawTracks.length > 0) {
      const prevTrack = rawTracks[rawTracks.length - 1];
      const leadingWs = codePart.length - codePart.trimStart().length;
      const { calls } = extractMethodChains(trimmed, lineStart + leadingWs);
      applyFxCalls(prevTrack.fx, calls, errors, lineIdx + 1);
      prevTrack.endLine = lineIdx;
      for (const c of calls) {
        c.trackIndex = prevTrack.index;
        c.line = lineIdx;
        allMethodCalls.push(c);
      }
      lineTrackMap.set(lineIdx, prevTrack.index);
      continue;
    }

    // 3) New track line: `[name:] [@div] <pattern tokens> [.fx()]`
    const leadingWs = codePart.length - codePart.trimStart().length;
    let cursor = leadingWs;
    let rest = codePart.slice(cursor);

    let name = null;
    const nameMatch = /^([a-zA-Z_][a-zA-Z0-9_-]*):\s*/.exec(rest);
    if (nameMatch) {
      name = nameMatch[1];
      cursor += nameMatch[0].length;
      rest = codePart.slice(cursor);
    }

    let division = 16;
    let explicitDivision = false;
    const divMatch = /^@(\d+)\s*/.exec(rest);
    if (divMatch) {
      division = Math.max(1, Math.min(64, parseInt(divMatch[1], 10)));
      explicitDivision = true;
      cursor += divMatch[0].length;
      rest = codePart.slice(cursor);
    }

    const { patternPart: rawPattern, calls } = extractMethodChains(rest, lineStart + cursor);
    // `deg(0 2 4 7)` sugar: strip the wrapper in place (keeps char offsets for live highlights)
    let usesDegrees = false;
    const patternPart = rawPattern.replace(/\bdeg\(([^)]*)\)/g, (_m, inner) => {
      usesDegrees = true;
      return `    ${inner} `;
    });
    const tokens = tokenizePattern(patternPart, lineStart + cursor);

    if (tokens.length === 0 && calls.length === 0) continue;

    const trackIndex = rawTracks.length;
    const fx = { ...DEFAULT_TRACK_FX };
    applyFxCalls(fx, calls, errors, lineIdx + 1);

    const track = {
      id: `track-${trackIndex + 1}`,
      index: trackIndex,
      name: name || inferTrackName(tokens, trackIndex),
      color: getTrackColor(trackIndex),
      division,
      explicitDivision,
      startLine: lineIdx,
      endLine: lineIdx,
      tokens,
      fx,
      usesDegrees,
      events: [],
      stepGrid: [],
      isSynth: false,
      isKickTrack: false,
    };

    for (const c of calls) {
      c.trackIndex = trackIndex;
      c.line = lineIdx;
      allMethodCalls.push(c);
    }

    rawTracks.push(track);
    lineTrackMap.set(lineIdx, trackIndex);
  }

  // Infer bar count if not explicitly specified by @bars
  let inferredBars = meta.bars || 1;
  if (!meta.bars) {
    for (const tr of rawTracks) {
      // Check duringEnd
      if (tr.fx.duringEnd && tr.fx.duringEnd > inferredBars) {
        inferredBars = tr.fx.duringEnd;
      }
      // Check `<a b c d>` alternation length
      for (const tok of tr.tokens) {
        if (tok.kind === 'alt') {
          const inner = tok.raw.slice(1, tok.raw.lastIndexOf('>'));
          const opts = tokenizePattern(inner, 0);
          if (opts.length > inferredBars) inferredBars = opts.length;
        }
      }
      // Check raw step count for classic multi-bar single-line patterns
      let stepCount = 0;
      for (const tok of tr.tokens) {
        if (tok.kind === 'slot') {
          stepCount += expandSlotToken(tok.raw, tok.span, null).length;
        }
      }
      const barsNeeded = Math.ceil(stepCount / effectiveDivision(tr.division, tr.fx));
      if (barsNeeded > inferredBars) inferredBars = barsNeeded;
    }
    inferredBars = Math.max(1, Math.min(32, inferredBars));
  }

  // Build expanded events for every track
  const allEvents = [];
  for (const tr of rawTracks) {
    if (!tr.fx.duringEnd) tr.fx.duringEnd = inferredBars;
    tr.baseDivision = tr.division;
    tr.division = effectiveDivision(tr.division, tr.fx);
    const scaleSpec = tr.fx.scale || meta.scale || (tr.usesDegrees ? 'C:major' : null);
    tr.scale = scaleSpec ? parseScale(scaleSpec) : null;
    const pitchCtx = { octaveOffset: tr.fx.octave, scale: tr.scale };
    const { events, stepGrid } = buildTrackEvents(tr, tr.tokens, inferredBars, pitchCtx);
    tr.events = events;
    tr.stepGrid = stepGrid;
    tr.isSynth = events.some((e) => e.type === 'note');
    tr.isKickTrack =
      /kick|bd|808/i.test(tr.name) ||
      events.some((e) => e.type === 'sample' && /^(bd|kick|808)$/i.test(e.sample));

    // Filter events by `.during(start..end)`
    for (const ev of events) {
      if (ev.bar >= tr.fx.duringStart && ev.bar <= tr.fx.duringEnd) {
        allEvents.push(ev);
      }
    }
  }

  allEvents.sort((a, b) => a.timeBeats - b.timeBeats);

  const bpm = meta.bpm || fallbackBpm || 120;
  const totalBeats = inferredBars * 4;
  const durationSec = (totalBeats * 60) / bpm;

  return {
    meta,
    bpm,
    bars: inferredBars,
    totalBeats,
    durationSec,
    swing: meta.swing,
    tracks: rawTracks,
    events: allEvents,
    errors,
    methodCalls: allMethodCalls,
    lineTrackMap,
  };
}

function inferTrackName(tokens, index) {
  for (const tok of tokens) {
    if (tok.kind === 'slot') {
      const first = tok.raw.split('|')[0].split('*')[0].trim();
      if (first && first !== '~' && first !== '-' && first !== '.') {
        if (parsePitchToken(first)) return `synth${index + 1}`;
        if (/^(bd|kick)$/i.test(first)) return 'kick';
        if (/^(sd|snare|cp)$/i.test(first)) return 'snare';
        if (/^(hh|oh|sh)$/i.test(first)) return 'hats';
        return first.slice(0, 10);
      }
    }
  }
  return `track${index + 1}`;
}
