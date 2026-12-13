import test from 'node:test';
import assert from 'node:assert/strict';

import { parseSong } from '../js/parser/dsl.js';
import { degreeToMidi, euclid, parseScale } from '../js/parser/theory.js';
import { mulberry32, resolveEventPerformance } from '../js/audio/performance.js';
import { buildZip, crc32 } from '../js/zip.js';
import { decodeSongPayload, encodeSongPayload, readSongFromHash } from '../js/share.js';
import { buildMidiBytes } from '../js/export.js';
import { SHOWCASE_COMPOSITIONS } from '../js/songs/compositions.js';

const stepsOf = (score, trackIdx = 0, bar = 1) =>
  score.tracks[trackIdx].events.filter((e) => e.bar === bar).map((e) => e.step);
const labelsOf = (score, trackIdx = 0, bar = 1) =>
  score.tracks[trackIdx].events.filter((e) => e.bar === bar).map((e) => e.label);

test('Theory: Bjorklund euclid matches canonical patterns', () => {
  const fmt = (a) => a.map((x) => (x ? 'x' : '.')).join('');
  assert.equal(fmt(euclid(3, 8)), 'x..x..x.');
  assert.equal(fmt(euclid(5, 8)), 'x.xx.xx.');
  assert.equal(fmt(euclid(3, 8, 2)), '.x..x.x.');
  assert.equal(fmt(euclid(0, 4)), '....');
  assert.equal(fmt(euclid(4, 4)), 'xxxx');
});

test('Theory: scales and degrees', () => {
  const s = parseScale('B:minor');
  assert.equal(s.rootMidi, 59);
  assert.equal(degreeToMidi(s, 0), 59);
  assert.equal(degreeToMidi(s, 7), 71);
  assert.equal(degreeToMidi(s, -1), 57); // A3
  assert.equal(parseScale('C:dorian:4').rootMidi, 60);
  assert.equal(parseScale('X:minor'), null);
  assert.equal(parseScale('C:nonsense'), null);
});

test('Parser: euclidean tokens, with spaces and rotation', () => {
  assert.deepEqual(stepsOf(parseSong('k: @8 bd(3,8)')), [0, 3, 6]);
  assert.deepEqual(stepsOf(parseSong('k: @8 bd(3, 8, 2)')), [1, 4, 6]);
  // parallel euclid + plain
  const p = parseSong('k: @8 bd(3,8)|hh');
  assert.equal(p.errors.length, 0);
  assert.deepEqual(labelsOf(p).slice(0, 2), ['bd', 'hh']);
});

test('Parser: scale degrees via @scale, .scale(), and deg()', () => {
  const g = parseSong('@scale B:minor\nm: @4 0 2 [0,2,4] 808');
  assert.equal(g.errors.length, 0);
  const evs = g.tracks[0].events.filter((e) => e.bar === 1);
  assert.deepEqual(evs[0].midis, [59]);
  assert.deepEqual(evs[1].midis, [62]);
  assert.deepEqual(evs[2].midis, [59, 62, 66]);
  assert.equal(evs[3].type, 'sample'); // 808 stays a sample

  const t = parseSong('m: @4 0 1 2 3 .scale(C:major:4)');
  assert.deepEqual(t.tracks[0].events.map((e) => e.midis[0]).slice(0, 4), [60, 62, 64, 65]);

  const d = parseSong('m: @4 deg(0 2 4 6)');
  assert.deepEqual(d.tracks[0].events.map((e) => e.midis[0]), [48, 52, 55, 59]);
  // without a scale, bare numbers remain samples (classic compat)
  assert.equal(parseSong('m: @4 0 1').tracks[0].events[0].type, 'sample');

  assert.equal(parseSong('@scale Q:minor\nbd').errors.length, 1);
});

test('Parser: probability, degrade, fast/slow, rev, rot, every', () => {
  const p = parseSong('h: @4 hh?0.7 hh? oh hh*2?0.25');
  const probs = p.tracks[0].events.map((e) => e.prob);
  assert.deepEqual(probs.slice(0, 3), [0.7, 0.5, undefined]);

  const deg = parseSong('h: @4 a b c d .degrade(0.25)');
  assert.ok(deg.tracks[0].events.every((e) => e.prob === 0.75));

  const fast = parseSong('@bars 1\nx: @4 a b c d .fast(2)');
  assert.equal(fast.tracks[0].division, 8);
  assert.equal(fast.tracks[0].events.length, 8);
  const slow = parseSong('@bars 1\nx: @8 a b c d .slow(2)');
  assert.equal(slow.tracks[0].division, 4);

  assert.deepEqual(labelsOf(parseSong('x: @4 a b c d .rev()')), ['d', 'c', 'b', 'a']);
  assert.deepEqual(labelsOf(parseSong('x: @4 a b c d .rot(1)')), ['b', 'c', 'd', 'a']);

  const ev = parseSong('@bars 4\nx: @4 a b c d .every(4, rev, 3)');
  assert.deepEqual(labelsOf(ev, 0, 1), ['a', 'b', 'c', 'd']);
  assert.deepEqual(labelsOf(ev, 0, 4), ['d', 'c', 'b', 'a']);

  const fastEvery = parseSong('@bars 2\nx: @4 a b c d .every(2, fast 2)');
  assert.deepEqual(labelsOf(fastEvery, 0, 1), ['a', 'c', 'a', 'c']);
  assert.deepEqual(labelsOf(fastEvery, 0, 2), ['a', 'b', 'c', 'd']);

  const mute = parseSong('@bars 2\nx: @4 a b c d .every(2, mute, 1)');
  assert.equal(labelsOf(mute, 0, 2).length, 0);

  assert.equal(parseSong('x: a .every(2, wobble)').errors.length, 1);
});

test('Parser: vel ranges and humanize land on track fx', () => {
  const s = parseSong('x: @4 a b .vel(0.4..1.0).humanize(0.2)');
  assert.equal(s.errors.length, 0);
  assert.equal(s.tracks[0].fx.velMin, 0.4);
  assert.equal(s.tracks[0].fx.velMax, 1.0);
  assert.equal(s.tracks[0].fx.humanize, 0.2);
});

test('Performance: probability, velocity & humanize resolution', () => {
  assert.equal(resolveEventPerformance({ prob: 0.5 }, {}, () => 0.9), null);
  assert.deepEqual(resolveEventPerformance({ prob: 0.5 }, {}, () => 0.1), { vel: 1, timeOffsetBeats: 0 });
  const r = resolveEventPerformance({}, { velMin: 0.4, velMax: 1.0 }, () => 0.5);
  assert.ok(Math.abs(r.vel - 0.7) < 1e-9);
  const h = resolveEventPerformance({}, { humanize: 1 }, () => 1);
  assert.ok(h.timeOffsetBeats > 0 && h.timeOffsetBeats <= 0.06);
  // seeded rng is deterministic
  assert.equal(mulberry32(42)(), mulberry32(42)());
});

test('Export: MIDI uses velocities and drops probability-skipped hits', () => {
  const score = parseSong('x: @4 C4 C4 C4 C4 .vel(0.5)');
  const midi = buildMidiBytes(score, 120, () => 0);
  // first note-on: delta(0) 0x90 60 vel
  const idx = midi.findIndex((b, i) => b === 0x90 && midi[i + 1] === 60);
  assert.equal(midi[idx + 2], 50);
  const none = buildMidiBytes(parseSong('x: @4 C4?0.5'), 120, () => 0.99);
  assert.equal(none.findIndex((b, i) => b === 0x90 && none[i + 1] === 60), -1);
});

test('Zip: STORE archive has valid signatures, CRCs and directory', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const files = [
    { name: '01-kick.wav', data: new Uint8Array([1, 2, 3]) },
    { name: '02-hats.wav', data: new Uint8Array([4, 5]) },
  ];
  const zip = buildZip(files);
  const dv = new DataView(zip.buffer);
  assert.equal(dv.getUint32(0, true), 0x04034b50);
  const eocd = zip.length - 22;
  assert.equal(dv.getUint32(eocd, true), 0x06054b50);
  assert.equal(dv.getUint16(eocd + 10, true), 2);
  const cdOffset = dv.getUint32(eocd + 16, true);
  assert.equal(dv.getUint32(cdOffset, true), 0x02014b50);
  assert.equal(dv.getUint32(cdOffset + 16, true), crc32(files[0].data));
});

test('Share: song links round-trip through compressed hash payloads', async () => {
  const comp = SHOWCASE_COMPOSITIONS[0];
  const payload = await encodeSongPayload({ ...comp });
  assert.match(payload, /^[zu][A-Za-z0-9_-]+$/);
  const back = await decodeSongPayload(payload);
  assert.equal(back.code, comp.code);
  assert.equal(back.bpm, comp.bpm);
  assert.equal(back.title, comp.title);
  assert.equal((await readSongFromHash(`#song=${payload}`)).title, comp.title);
  assert.equal(await readSongFromHash('#other'), null);
  await assert.rejects(decodeSongPayload('xAAAA'));
});
