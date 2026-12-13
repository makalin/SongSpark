import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseSong } from '../js/parser/dsl.js';
import { midiToFreq, parseChordToMidi, parseNoteToMidi, parsePitchToken } from '../js/parser/theory.js';
import { updateBpmDirective, upsertTrackMethod } from '../js/parser/source-edit.js';
import { SHOWCASE_COMPOSITIONS } from '../js/songs/compositions.js';
import { buildMidiBytes } from '../js/export.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('Theory: parses notes, chords, and frequencies accurately', () => {
  assert.equal(parseNoteToMidi('A4'), 69);
  assert.equal(Math.round(midiToFreq(69)), 440);
  assert.equal(parseNoteToMidi('C4'), 60);
  assert.equal(parseNoteToMidi('F#3'), 54);
  assert.equal(parseNoteToMidi('Bb2'), 46);
  assert.equal(parseNoteToMidi('bd'), null);
  assert.equal(parseNoteToMidi('hh'), null);

  assert.deepEqual(parseChordToMidi('Cm7', 3), [48, 51, 55, 58]);
  assert.deepEqual(parsePitchToken('[B3,D4,F#4]'), [59, 62, 66]);
  assert.equal(parsePitchToken('sd'), null);
});

test('Parser: classic SongSpark syntax remains 100% compatible', () => {
  const simple = parseSong('bd sd hh*2 cp');
  assert.equal(simple.errors.length, 0);
  assert.equal(simple.tracks.length, 1);
  assert.ok(simple.events.length >= 5);

  const parallel = parseSong('bd|A4 hh sd|E5 hh');
  assert.equal(parallel.errors.length, 0);
  assert.ok(parallel.events.some((e) => e.type === 'sample' && e.sample === 'bd'));
  assert.ok(parallel.events.some((e) => e.type === 'note' && e.midis[0] === 69));

  const channels = parseSong('@4 bd sd bd sd\n@16 A4 C5 E5 G5 A4 C5 E5 G5 A4 C5 E5 G5 A4 C5 E5 G5');
  assert.equal(channels.errors.length, 0);
  assert.equal(channels.tracks.length, 2);
  assert.equal(channels.tracks[0].division, 4);
  assert.equal(channels.tracks[1].division, 16);
});

test('Parser: all existing examples/*.jsong files compile cleanly', () => {
  const examplesDir = path.join(rootDir, 'examples');
  const files = fs.readdirSync(examplesDir).filter((f) => f.endsWith('.jsong'));
  assert.ok(files.length > 0, 'Expected .jsong files in examples/');
  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(path.join(examplesDir, file), 'utf8'));
    const score = parseSong(data.code, data.bpm || 120);
    assert.equal(score.errors.length, 0, `${file} had errors: ${JSON.stringify(score.errors)}`);
    assert.ok(score.events.length > 0, `${file} produced no events`);
  }
});

test('Parser: all showcase compositions compile with tracks, DSP FX, and intensity gates', () => {
  for (const comp of SHOWCASE_COMPOSITIONS) {
    const score = parseSong(comp.code, comp.bpm);
    assert.equal(score.errors.length, 0, `${comp.id} errors: ${JSON.stringify(score.errors)}`);
    assert.equal(score.bpm, comp.bpm);
    assert.equal(score.bars, comp.bars);
    assert.ok(score.tracks.length >= 5, `${comp.id} should have >= 5 tracks`);
    assert.ok(score.events.length > 20, `${comp.id} should have rich events`);
    assert.ok(score.methodCalls.length > 5, `${comp.id} should expose inspectable method calls`);
  }
});

test('Source Edit: upsertTrackMethod and updateBpmDirective mutate code cleanly', () => {
  const src = '@bpm 110\nkick: @16 bd ~ ~ ~\n      .gain(0.8).lpf(1200)';
  const score = parseSong(src);
  const updatedGain = upsertTrackMethod(src, score.tracks[0], 'gain', '1.15');
  assert.match(updatedGain, /\.gain\(1\.15\)/);

  const appended = upsertTrackMethod(updatedGain, score.tracks[0], 'reverb', '0.35');
  assert.match(appended, /\.reverb\(0\.35\)/);

  const bpmUpdated = updateBpmDirective(appended, 128);
  assert.match(bpmUpdated, /@bpm 128/);
});

test('Export: buildMidiBytes generates valid SMF Format 0 header and track', () => {
  const score = parseSong(SHOWCASE_COMPOSITIONS[0].code, SHOWCASE_COMPOSITIONS[0].bpm);
  const midi = buildMidiBytes(score, score.bpm);
  assert.ok(midi.length > 100);
  // MThd header magic
  assert.equal(String.fromCharCode(midi[0], midi[1], midi[2], midi[3]), 'MThd');
  // MTrk chunk magic at offset 14
  assert.equal(String.fromCharCode(midi[14], midi[15], midi[16], midi[17]), 'MTrk');
});
