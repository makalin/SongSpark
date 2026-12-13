/**
 * SongSpark 2.1 Exporters:
 * 1. Offline Stereo WAV Render (44.1 kHz PCM16 with DSP effects & reverb/delay ring-out tail)
 * 2. Accurate MIDI Export (.mid, Format 0)
 * 3. .jsong Song File Export (100% compatible with classic SongSpark)
 * 4. Multi-Track Stem Export (one WAV per audible track, bundled as a .zip)
 */

import { createDriveCurve, createReverbImpulse } from './audio/reverb.js';
import { triggerSynthEvent } from './audio/synth.js';
import { triggerSynthDrum } from './audio/drums.js';
import { mulberry32, resolveEventPerformance, velocityDestination } from './audio/performance.js';
import { buildZip } from './zip.js';

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFilename(title, ext) {
  const clean = String(title || 'songspark')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${clean || 'songspark'}.${ext}`;
}

/**
 * Export current song as .jsong JSON file.
 */
export function exportJsong({ code, bpm, title, composer, description, link }) {
  const payload = {
    title: title || 'Untitled Song',
    code,
    bpm,
    composer: composer || 'SongSpark',
    description: description || '',
    link: link || '',
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(blob, safeFilename(title, 'jsong'));
}

/**
 * Render the entire score offline with Web Audio DSP (filters, drive, reverb, delay, sidechain, compressor)
 * into a crisp 44.1 kHz 16-bit Stereo WAV file (including ring-out tail!).
 */
export async function exportWav(engine, score, title = 'songspark') {
  const rendered = await renderScoreOffline(engine, score);
  const wavBytes = encodeWavPcm16(rendered);
  triggerDownload(new Blob([wavBytes], { type: 'audio/wav' }), safeFilename(title, 'wav'));
}

/**
 * Render every audible track as its own stem (sharing the same probability/humanize rolls so stems
 * line up and sum back to the mix), then download them together as `<title>-stems.zip`.
 */
export async function exportStems(engine, score, title = 'songspark', onProgress) {
  if (!score || score.events.length === 0) throw new Error('Nothing to render');
  const seed = (Math.random() * 2 ** 31) | 0;
  const tracks = score.tracks.filter(
    (t) => engine.isTrackAudible(t) && score.events.some((e) => e.trackIndex === t.index)
  );
  if (tracks.length === 0) throw new Error('No audible tracks');

  const files = [];
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    onProgress?.(i, tracks.length, t);
    const buf = await renderScoreOffline(engine, score, { soloTrackIndex: t.index, seed, bypassComp: true });
    const num = String(i + 1).padStart(2, '0');
    const safeName = String(t.name).toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || `track${t.index + 1}`;
    files.push({ name: `${num}-${safeName}.wav`, data: new Uint8Array(encodeWavPcm16(buf)) });
  }
  const zip = buildZip(files);
  triggerDownload(new Blob([zip], { type: 'application/zip' }), safeFilename(`${title}-stems`, 'zip'));
  return files.map((f) => f.name);
}

/**
 * Offline render of the score. Options:
 *  - soloTrackIndex: render only this track (other tracks still drive sidechain ducking)
 *  - seed: deterministic per-event probability / humanize rolls (shared across stems)
 *  - bypassComp: skip the master bus compressor (stems sum cleanly)
 */
export async function renderScoreOffline(engine, score, { soloTrackIndex = null, seed = null, bypassComp = false } = {}) {
  if (!score || score.events.length === 0) {
    throw new Error('Nothing to render');
  }
  const baseSeed = seed ?? ((Math.random() * 2 ** 31) | 0);
  const sampleRate = 44100;
  const bpm = engine.bpm || score.bpm || 120;
  const beatDur = 60 / bpm;
  const loopSec = score.totalBeats * beatDur;
  const tailSec = 2.6;
  const totalFrames = Math.ceil((loopSec + tailSec) * sampleRate);

  const off = new OfflineAudioContext(2, totalFrames, sampleRate);

  // Master bus
  const masterIn = off.createGain();
  const masterComp = off.createDynamicsCompressor();
  masterComp.threshold.value = engine.masterState.compThreshold;
  masterComp.ratio.value = engine.masterState.compRatio;
  masterComp.knee.value = 12;
  const masterOut = off.createGain();
  masterOut.gain.value = engine.masterState.gain;
  if (bypassComp) {
    masterIn.connect(masterOut);
  } else {
    masterIn.connect(masterComp);
    masterComp.connect(masterOut);
  }
  masterOut.connect(off.destination);

  // Offline reverb
  const revIn = off.createGain();
  const revConv = off.createConvolver();
  revConv.buffer = createReverbImpulse(off, { decay: engine.masterState.reverbDecay, damping: 0.52 });
  const revWet = off.createGain();
  revWet.gain.value = 0.85;
  revIn.connect(revConv);
  revConv.connect(revWet);
  revWet.connect(masterIn);

  // Offline stereo delay
  const delIn = off.createGain();
  const delL = off.createDelay(2.0);
  const delR = off.createDelay(2.0);
  const fbL = off.createGain();
  const fbR = off.createGain();
  const barSec = beatDur * 4;
  delL.delayTime.value = Math.min(1.8, barSec * (3 / 16));
  delR.delayTime.value = Math.min(1.8, delL.delayTime.value * 0.75);
  fbL.gain.value = 0.42;
  fbR.gain.value = 0.36;
  const merger = off.createChannelMerger(2);
  delIn.connect(delL);
  delL.connect(fbL);
  fbL.connect(delR);
  delR.connect(fbR);
  fbR.connect(delL);
  delL.connect(merger, 0, 0);
  delR.connect(merger, 0, 1);
  merger.connect(masterIn);

  // Build per-track offline buses
  const buses = new Map();
  for (const track of score.tracks) {
    if (!engine.isTrackAudible(track)) continue;
    if (soloTrackIndex !== null && track.index !== soloTrackIndex) continue;
    const fx = engine.getEffectiveTrackFx(track);
    const ov = engine.trackOverrides.get(track.index);

    const input = off.createGain();
    const hpf = off.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = Math.max(20, fx.hpf || 20);
    const lpf = off.createBiquadFilter();
    lpf.type = fx.bpf > 40 ? 'bandpass' : 'lowpass';
    lpf.frequency.value = fx.bpf > 40 ? fx.bpf : Math.min(19000, fx.lpf || 16000);
    lpf.Q.value = fx.q || 1;
    const drive = off.createWaveShaper();
    drive.curve = createDriveCurve(fx.drive || 0, fx.crush || 0);
    const duckGain = off.createGain();
    const fader = off.createGain();
    fader.gain.value = fx.gain * (ov?.gainScale ?? 1);
    const pan = off.createStereoPanner();
    pan.pan.value = fx.pan || 0;
    const revSend = off.createGain();
    revSend.gain.value = (fx.reverbMix || 0) * 0.9;
    const delSend = off.createGain();
    delSend.gain.value = (fx.delayMix || 0) * 0.85;

    input.connect(hpf);
    hpf.connect(lpf);
    lpf.connect(drive);
    drive.connect(duckGain);
    duckGain.connect(fader);
    fader.connect(pan);
    pan.connect(masterIn);
    pan.connect(revSend);
    pan.connect(delSend);
    revSend.connect(revIn);
    delSend.connect(delIn);

    buses.set(track.index, { input, duckGain, fx });
  }

  // Copy sample buffers from active bank
  const activeSamples = engine.getActiveBankSamples();

  score.events.forEach((ev, evIdx) => {
    const track = score.tracks[ev.trackIndex];
    if (!track || !engine.isTrackAudible(track)) return;
    const fx = engine.getEffectiveTrackFx(track);
    const perf = resolveEventPerformance(ev, fx, mulberry32(baseSeed + evIdx * 7919));
    if (!perf) return;

    const swingAmt = fx.swing ?? engine.masterState.swing ?? score.swing ?? 0;
    const sixteenth = Math.round(ev.timeBeats * 4);
    const swingOff = sixteenth % 2 === 1 ? swingAmt * 0.16 : 0;
    const when = Math.max(0, (ev.timeBeats + swingOff + perf.timeOffsetBeats) * beatDur);
    const dur = Math.max(0.04, ev.durationBeats * beatDur);

    const bus = buses.get(ev.trackIndex);
    if (bus) {
      const dest = velocityDestination(off, bus.input, perf.vel);
      if (ev.type === 'note') {
        triggerSynthEvent(off, dest, ev.midis, when, dur, bus.fx);
      } else {
        const sampleBuf = activeSamples.get(ev.sample);
        if (sampleBuf) {
          const src = off.createBufferSource();
          src.buffer = sampleBuf;
          if (bus.fx.speed && bus.fx.speed !== 1) src.playbackRate.value = bus.fx.speed;
          src.connect(dest);
          src.start(when);
        } else {
          triggerSynthDrum(off, dest, ev.sample, when, bus.fx.speed || 1);
        }
      }
    }

    if (ev.type === 'sample') {
      if (track.isKickTrack || /^(bd|kick|808)$/i.test(ev.sample)) {
        for (const [, b] of buses) {
          if (b.fx.duck > 0.01) {
            const minG = Math.max(0.04, 1 - b.fx.duck);
            const rel = b.fx.duckRelease || 0.22;
            b.duckGain.gain.setValueAtTime(1, when);
            b.duckGain.gain.linearRampToValueAtTime(minG, when + 0.008);
            b.duckGain.gain.exponentialRampToValueAtTime(1, when + 0.01 + rel);
          }
        }
      }
    }
  });

  return off.startRendering();
}

export function encodeWavPcm16(audioBuffer) {
  const numChannels = audioBuffer.numberOfChannels;
  const sampleRate = audioBuffer.sampleRate;
  const numFrames = audioBuffer.length;
  const dataSize = numFrames * numChannels * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = [];
  for (let c = 0; c < numChannels; c++) channels.push(audioBuffer.getChannelData(c));

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return buffer;
}

/**
 * Export score as Standard MIDI File (Format 0) with exact note pitches + GM drum mapping.
 */
const GM_DRUM_MAP = {
  bd: 36,
  kick: 36,
  '808': 36,
  rim: 37,
  sd: 38,
  snare: 38,
  cp: 39,
  clap: 39,
  hh: 42,
  tom: 45,
  oh: 46,
  cr: 49,
  rd: 51,
  sh: 70,
  perc: 60,
};

function writeVarLen(arr, value) {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.push((v & 0x7f) | 0x80);
    v >>= 7;
  }
  for (let i = bytes.length - 1; i >= 0; i--) arr.push(bytes[i]);
}

export function buildMidiBytes(score, bpm = 120, rand = Math.random) {
  const ppq = 480;
  const midiEvents = [];

  for (const ev of score.events) {
    const fx = score.tracks?.[ev.trackIndex]?.fx || {};
    const perf = resolveEventPerformance(ev, fx, rand);
    if (!perf) continue;
    const velocity = Math.max(1, Math.min(127, Math.round(100 * perf.vel)));
    const startTick = Math.max(0, Math.round((ev.timeBeats + perf.timeOffsetBeats) * ppq));
    const durTick = Math.max(30, Math.round(ev.durationBeats * ppq * 0.85));
    if (ev.type === 'note') {
      const ch = Math.min(8, ev.trackIndex); // Avoid ch 9 (drums)
      for (const note of ev.midis) {
        midiEvents.push({ tick: startTick, status: 0x90 | ch, data1: note, data2: velocity });
        midiEvents.push({ tick: startTick + durTick, status: 0x80 | ch, data1: note, data2: 0 });
      }
    } else {
      const note = GM_DRUM_MAP[ev.sample?.toLowerCase()] ?? 36;
      midiEvents.push({ tick: startTick, status: 0x99, data1: note, data2: velocity }); // Ch 10 drums
      midiEvents.push({ tick: startTick + Math.min(durTick, 120), status: 0x89, data1: note, data2: 0 });
    }
  }

  midiEvents.sort((a, b) => a.tick - b.tick || a.status - b.status);

  const track = [];
  // Tempo meta event
  const usPerBeat = Math.round(60_000_000 / Math.max(20, bpm));
  track.push(0x00, 0xff, 0x51, 0x03, (usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff);

  let lastTick = 0;
  for (const m of midiEvents) {
    writeVarLen(track, m.tick - lastTick);
    track.push(m.status, m.data1 & 0x7f, m.data2 & 0x7f);
    lastTick = m.tick;
  }

  // End of track
  track.push(0x00, 0xff, 0x2f, 0x00);

  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00, // Format 0
    0x00, 0x01, // 1 track
    (ppq >> 8) & 0xff, ppq & 0xff,
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (track.length >> 24) & 0xff,
    (track.length >> 16) & 0xff,
    (track.length >> 8) & 0xff,
    track.length & 0xff,
  ];

  return new Uint8Array([...header, ...track]);
}

export function exportMidi(score, bpm, title = 'songspark') {
  const bytes = buildMidiBytes(score, bpm);
  triggerDownload(new Blob([bytes], { type: 'audio/midi' }), safeFilename(title, 'mid'));
}
