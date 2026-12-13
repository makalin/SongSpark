/**
 * SongSpark 2.1 Audio Engine
 * - Full Web Audio DSP routing: per-track Filter (LPF/HPF/BPF + LFO wobble), Waveshaper Drive/Crush,
 *   Chorus, Sidechain Ducking, Pan, Perceptual Gain, Tempo-Synced Stereo Ping-Pong Delay,
 *   Procedural Stereo Convolution Reverb, Master DJ Filter, Bus Compressor, & Stereo Analyzers.
 * - Precision lookahead scheduler with bar-quantized hot swaps, swing, intensity gating, & metronome.
 * - Built-in sample bank auto-loader for ./samples/ + custom .jsamp / audio file upload.
 */

import { createDriveCurve, createReverbImpulse } from './reverb.js';
import { triggerSynthEvent } from './synth.js';
import { triggerSynthDrum } from './drums.js';
import { resolveEventPerformance, velocityDestination } from './performance.js';

export const BUILTIN_BANKS = [
  {
    name: 'SongSpark Drums',
    baseUrl: './samples/',
    description: 'Studio punchy drum kit from samples/Drums & 808',
    samples: {
      bd: 'Drums/Kick 1.0.wav',
      sd: 'Drums/Snare I.wav',
      hh: 'Drums/Closed Hi Hat I.wav',
      oh: 'Drums/Open Hi Hat.wav',
      cp: 'Drums/Clap I.wav',
      rim: 'Drums/Rim I.wav',
      sh: 'Drums/Shaker I.wav',
      perc: 'Drums/Perc I.wav',
      tom: 'Drums/Tom I.wav',
      '808': '808/808 Sub.wav',
      kick2: 'Drums/Kick 1.2 Trance.wav',
      snare2: 'Drums/Snare V.wav',
    },
  },
  {
    name: '808 & Club',
    baseUrl: './samples/',
    description: 'Heavy 808 kicks, subs, claps & crisp hats',
    samples: {
      bd: '808/808 Kick.wav',
      sd: 'Drums/Snare VII.wav',
      hh: 'Drums/Closed Hi Hat III.wav',
      oh: 'Drums/Open Hi Hat.wav',
      cp: 'Drums/Clap IV.wav',
      rim: 'Drums/Rim I.wav',
      sh: 'Drums/Shaker II.wav',
      perc: 'Drums/Perc III.wav',
      tom: 'Drums/Tom I.wav',
      '808': '808/808 I.wav',
      sub: '808/808 Sub.wav',
      fx: '808/808 FX.wav',
    },
  },
  {
    name: 'Cinematic & FX',
    baseUrl: './samples/',
    description: 'Risers, transitions, ambient impacts & percussion',
    samples: {
      bd: 'Drums/Kick 1.5.wav',
      sd: 'Drums/Snare IX.wav',
      hh: 'Drums/Closed Hi Hat V.wav',
      cp: 'Drums/Clap Noise.wav',
      riser: 'FX/Riser Filtered FX.wav',
      wind: 'FX/Dark Wind FX.wav',
      vox: 'FX/Vox FX.wav',
      wave: 'FX/Wave FX.wav',
      alien: 'FX/Alien FX.wav',
      impact: 'FX/Cinematic FX 1.0.wav',
      birds: 'FX/Birds Ambient FX.wav',
      delayfx: 'FX/Perc Delay FX.wav',
    },
  },
];

export class SongSparkEngine {
  constructor() {
    this.ctx = null;
    this.initialized = false;

    // Master bus nodes
    this.masterInput = null;
    this.masterDjFilter = null;
    this.masterDrive = null;
    this.masterComp = null;
    this.masterGain = null;
    this.analyser = null;
    this.analyserL = null;
    this.analyserR = null;

    // Shared send buses
    this.reverbInput = null;
    this.reverbConvolver = null;
    this.reverbWet = null;
    this.currentReverbDecay = 2.4;

    this.delayInput = null;
    this.delayL = null;
    this.delayR = null;
    this.delayFbL = null;
    this.delayFbR = null;
    this.delayTone = null;
    this.delayWet = null;

    // Per-track live bus strips: trackIndex -> strip object
    this.trackBuses = new Map();

    // Runtime mixer & performance overrides (separate from parsed score)
    this.trackOverrides = new Map(); // trackIndex -> { gainScale, muted, solo, fxPatch }
    this.masterState = {
      gain: 0.9,
      muted: false,
      djFilter: 0, // -1 (LPF) .. 0 (off) .. +1 (HPF)
      warmth: 0.08,
      compThreshold: -14,
      compRatio: 3,
      reverbDecay: 2.4,
      swing: 0,
    };

    // Sample banks: bankName -> Map<sampleName, AudioBuffer>
    this.banks = new Map();
    this.bankMeta = new Map();
    this.activeBank = BUILTIN_BANKS[0].name;
    this.loadingBank = false;

    // Playback state
    this.score = null;
    this.pendingScore = null;
    this.quantizeSwap = true;
    this.isPlaying = false;
    this.bpm = 112;
    this.intensity = 75;
    this.metronome = false;

    // Scheduler timing
    this.schedulerTimer = null;
    this.startTime = 0;
    this.nextScheduleBeat = 0;
    this.currentPass = 0;
    this.lastBeatScheduled = -1;
    this.lookaheadSec = 0.12;
    this.barActions = []; // callbacks fired exactly on the next bar downbeat
    this.tickMs = 25;

    // Event listeners
    this.listeners = {
      onEventTrigger: null,
      onBeat: null,
      onScoreSwapped: null,
      onSamplesChanged: null,
    };
  }

  ensureContext() {
    if (this.initialized && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    // Master chain
    this.masterInput = this.ctx.createGain();
    this.masterInput.gain.value = 1.0;

    this.masterDjFilter = this.ctx.createBiquadFilter();
    this.masterDjFilter.type = 'allpass';
    this.masterDjFilter.frequency.value = 1000;

    this.masterDrive = this.ctx.createWaveShaper();
    this.masterDrive.oversample = '2x';
    this.masterDrive.curve = createDriveCurve(this.masterState.warmth, 0);

    this.masterComp = this.ctx.createDynamicsCompressor();
    this.masterComp.threshold.value = this.masterState.compThreshold;
    this.masterComp.knee.value = 12;
    this.masterComp.ratio.value = this.masterState.compRatio;
    this.masterComp.attack.value = 0.008;
    this.masterComp.release.value = 0.16;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.masterState.muted ? 0 : this.masterState.gain;

    // Analyzers (mono FFT for 3D ridge + stereo L/R for output meter)
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.78;

    const splitter = this.ctx.createChannelSplitter(2);
    this.analyserL = this.ctx.createAnalyser();
    this.analyserR = this.ctx.createAnalyser();
    this.analyserL.fftSize = 512;
    this.analyserR.fftSize = 512;

    // Connect master chain
    this.masterInput.connect(this.masterDjFilter);
    this.masterDjFilter.connect(this.masterDrive);
    this.masterDrive.connect(this.masterComp);
    this.masterComp.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.masterGain.connect(splitter);
    splitter.connect(this.analyserL, 0);
    splitter.connect(this.analyserR, 1);
    this.analyser.connect(this.ctx.destination);

    // Shared Convolution Reverb Bus
    this.reverbInput = this.ctx.createGain();
    this.reverbConvolver = this.ctx.createConvolver();
    this.reverbConvolver.buffer = createReverbImpulse(this.ctx, {
      decay: this.masterState.reverbDecay,
      damping: 0.52,
    });
    this.reverbWet = this.ctx.createGain();
    this.reverbWet.gain.value = 0.85;
    this.reverbInput.connect(this.reverbConvolver);
    this.reverbConvolver.connect(this.reverbWet);
    this.reverbWet.connect(this.masterInput);

    // Shared Stereo Ping-Pong Tape Delay Bus
    this.delayInput = this.ctx.createGain();
    this.delayL = this.ctx.createDelay(2.0);
    this.delayR = this.ctx.createDelay(2.0);
    this.delayFbL = this.ctx.createGain();
    this.delayFbR = this.ctx.createGain();
    this.delayTone = this.ctx.createBiquadFilter();
    this.delayTone.type = 'lowpass';
    this.delayTone.frequency.value = 3400;
    this.delayWet = this.ctx.createGain();
    this.delayWet.gain.value = 0.85;

    const merger = this.ctx.createChannelMerger(2);
    this.delayInput.connect(this.delayTone);
    this.delayTone.connect(this.delayL);
    this.delayL.connect(this.delayFbL);
    this.delayFbL.connect(this.delayR);
    this.delayR.connect(this.delayFbR);
    this.delayFbR.connect(this.delayL);
    this.delayL.connect(merger, 0, 0);
    this.delayR.connect(merger, 0, 1);
    merger.connect(this.delayWet);
    this.delayWet.connect(this.masterInput);

    this.updateDelayTiming(3 / 16, 0.42);
    this.initialized = true;

    if (this.score) {
      this.syncTrackBuses(this.score);
    }
    return this.ctx;
  }

  /**
   * Preload one of the built-in banks (non-blocking, gracefully ignores missing files).
   */
  async loadBuiltinBank(bankName = BUILTIN_BANKS[0].name) {
    const def = BUILTIN_BANKS.find((b) => b.name === bankName);
    if (!def) return;
    this.activeBank = def.name;
    this.bankMeta.set(def.name, { description: def.description, baseUrl: def.baseUrl });

    if (this.banks.has(def.name) && this.banks.get(def.name).size > 0) {
      this.listeners.onSamplesChanged?.();
      return;
    }

    this.loadingBank = true;
    this.listeners.onSamplesChanged?.();

    const ctx = this.ensureContext();
    const map = this.banks.get(def.name) || new Map();
    this.banks.set(def.name, map);

    const entries = Object.entries(def.samples);
    await Promise.allSettled(
      entries.map(async ([token, relPath]) => {
        const encoded = relPath
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/');
        const url = `${def.baseUrl.replace(/\/$/, '')}/${encoded}`;
        try {
          const resp = await fetch(url);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          map.set(token, decoded);
        } catch {
          // Graceful fallback to procedural drums if fetch/decode fails
        }
      })
    );

    this.loadingBank = false;
    this.listeners.onSamplesChanged?.();
  }

  /**
   * Load a .jsamp pack JSON object (from file or URL).
   */
  async loadJsampPack(packObj, resolvedBaseUrl = './samples/') {
    const name = packObj.bankName || 'Custom Pack';
    const base = (packObj.baseUrl || resolvedBaseUrl).replace(/\/$/, '');
    this.activeBank = name;
    this.bankMeta.set(name, {
      description: packObj.metadata?.description || 'Loaded .jsamp pack',
      composer: packObj.metadata?.composer,
      baseUrl: base,
    });
    this.loadingBank = true;
    this.listeners.onSamplesChanged?.();

    const ctx = this.ensureContext();
    const map = new Map();
    this.banks.set(name, map);

    const entries = Object.entries(packObj.samples || {});
    await Promise.allSettled(
      entries.map(async ([token, relPath]) => {
        const cleanRel = String(relPath).replace(/^\//, '');
        const encoded = cleanRel.split('/').map(encodeURIComponent).join('/');
        const url = /^https?:\/\//i.test(cleanRel) ? cleanRel : `${base}/${encoded}`;
        try {
          const resp = await fetch(url);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          map.set(token, decoded);
        } catch {
          // Ignore broken single sample
        }
      })
    );

    this.loadingBank = false;
    this.listeners.onSamplesChanged?.();
    return name;
  }

  /**
   * Decode & add user-uploaded audio files to the active bank.
   */
  async addUploadedFiles(fileList) {
    const ctx = this.ensureContext();
    if (!this.banks.has(this.activeBank)) {
      this.banks.set(this.activeBank, new Map());
    }
    const map = this.banks.get(this.activeBank);
    const added = [];
    for (const file of Array.from(fileList)) {
      try {
        const ab = await file.arrayBuffer();
        const decoded = await ctx.decodeAudioData(ab);
        const token = file.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
        map.set(token, decoded);
        added.push(token);
      } catch {
        // Ignore undecodable file
      }
    }
    this.listeners.onSamplesChanged?.();
    return added;
  }

  getActiveBankSamples() {
    return this.banks.get(this.activeBank) || new Map();
  }

  getAllBankNames() {
    const names = new Set(BUILTIN_BANKS.map((b) => b.name));
    for (const k of this.banks.keys()) names.add(k);
    return Array.from(names);
  }

  /**
   * Preview a single sample or synth drum immediately (from Pads UI).
   */
  previewSample(token) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime + 0.005;
    const buf = this.getActiveBankSamples().get(token);
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = 0.85;
      src.connect(g);
      g.connect(this.masterInput);
      src.start(now);
    } else {
      triggerSynthDrum(ctx, this.masterInput, token, now, 1.0);
    }
  }

  /**
   * Update master bus DSP parameters in real time.
   */
  setMasterParam(key, value) {
    this.masterState[key] = value;
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (key === 'gain' || key === 'muted') {
      const target = this.masterState.muted ? 0 : this.masterState.gain;
      this.masterGain.gain.setTargetAtTime(target, now, 0.015);
    } else if (key === 'djFilter') {
      const v = Number(value);
      if (Math.abs(v) < 0.03) {
        this.masterDjFilter.type = 'allpass';
      } else if (v < 0) {
        this.masterDjFilter.type = 'lowpass';
        const freq = 140 * Math.pow(130, 1 + v); // -1 -> 140Hz, 0 -> ~18kHz
        this.masterDjFilter.frequency.setTargetAtTime(freq, now, 0.02);
        this.masterDjFilter.Q.setTargetAtTime(1.4, now, 0.02);
      } else {
        this.masterDjFilter.type = 'highpass';
        const freq = 30 * Math.pow(180, v); // 0 -> 30Hz, +1 -> 5400Hz
        this.masterDjFilter.frequency.setTargetAtTime(freq, now, 0.02);
        this.masterDjFilter.Q.setTargetAtTime(1.4, now, 0.02);
      }
    } else if (key === 'warmth') {
      this.masterDrive.curve = createDriveCurve(Number(value), 0);
    } else if (key === 'compThreshold') {
      this.masterComp.threshold.setTargetAtTime(Number(value), now, 0.02);
    } else if (key === 'compRatio') {
      this.masterComp.ratio.setTargetAtTime(Number(value), now, 0.02);
    } else if (key === 'reverbDecay') {
      const dec = Math.max(0.3, Math.min(8, Number(value)));
      if (Math.abs(dec - this.currentReverbDecay) > 0.15) {
        this.currentReverbDecay = dec;
        this.reverbConvolver.buffer = createReverbImpulse(this.ctx, { decay: dec, damping: 0.52 });
      }
    }
  }

  updateDelayTiming(barFraction = 3 / 16, feedback = 0.42) {
    if (!this.initialized || !this.ctx) return;
    const barSec = (60 / this.bpm) * 4;
    const tL = Math.max(0.03, Math.min(1.8, barSec * barFraction));
    const tR = Math.max(0.03, Math.min(1.8, tL * 0.75)); // Stereo ping-pong offset
    const now = this.ctx.currentTime;
    this.delayL.delayTime.setTargetAtTime(tL, now, 0.04);
    this.delayR.delayTime.setTargetAtTime(tR, now, 0.04);
    this.delayFbL.gain.setTargetAtTime(Math.min(0.88, feedback), now, 0.03);
    this.delayFbR.gain.setTargetAtTime(Math.min(0.88, feedback * 0.88), now, 0.03);
  }

  /**
   * Get effective FX for a track (parsed score FX merged with live FX Rack overrides).
   */
  getEffectiveTrackFx(track) {
    const ov = this.trackOverrides.get(track.index);
    if (!ov || !ov.fxPatch) return track.fx;
    return { ...track.fx, ...ov.fxPatch };
  }

  getTrackOverride(trackIndex) {
    if (!this.trackOverrides.has(trackIndex)) {
      this.trackOverrides.set(trackIndex, { gainScale: 1.0, muted: false, solo: false, fxPatch: {} });
    }
    return this.trackOverrides.get(trackIndex);
  }

  setTrackOverride(trackIndex, patch) {
    const ov = this.getTrackOverride(trackIndex);
    if (patch.fxPatch) {
      ov.fxPatch = { ...ov.fxPatch, ...patch.fxPatch };
      delete patch.fxPatch;
    }
    Object.assign(ov, patch);
    if (this.score && this.initialized) {
      this.syncTrackBuses(this.score);
    }
  }

  clearTrackOverrides() {
    this.trackOverrides.clear();
  }

  isTrackAudible(track) {
    const fx = this.getEffectiveTrackFx(track);
    if (this.intensity < (fx.minIntensity || 0)) return false;

    const anySolo = Array.from(this.trackOverrides.values()).some((o) => o.solo);
    const ov = this.trackOverrides.get(track.index);
    if (anySolo) return Boolean(ov && ov.solo);
    if (ov && ov.muted) return false;
    return true;
  }

  /**
   * Ensure each track in `score` has a live DSP bus strip configured with its filters, drive, sends, pan, and gain.
   */
  syncTrackBuses(score) {
    if (!this.initialized || !this.ctx || !score) return;
    const now = this.ctx.currentTime;

    for (const track of score.tracks) {
      let bus = this.trackBuses.get(track.index);
      if (!bus) {
        const input = this.ctx.createGain();
        const hpf = this.ctx.createBiquadFilter();
        hpf.type = 'highpass';
        const lpf = this.ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        const drive = this.ctx.createWaveShaper();
        drive.oversample = '2x';
        const chorusDelay = this.ctx.createDelay(0.05);
        chorusDelay.delayTime.value = 0.015;
        const chorusWet = this.ctx.createGain();
        chorusWet.gain.value = 0;
        const chorusLfo = this.ctx.createOscillator();
        const chorusDepth = this.ctx.createGain();
        chorusLfo.frequency.value = 0.85;
        chorusDepth.gain.value = 0.004;
        chorusLfo.connect(chorusDepth);
        chorusDepth.connect(chorusDelay.delayTime);
        chorusLfo.start();

        const wobbleLfo = this.ctx.createOscillator();
        const wobbleGain = this.ctx.createGain();
        wobbleLfo.frequency.value = 0.5;
        wobbleGain.gain.value = 0;
        wobbleLfo.connect(wobbleGain);
        wobbleGain.connect(lpf.frequency);
        wobbleLfo.start();

        const duckGain = this.ctx.createGain();
        duckGain.gain.value = 1;
        const fader = this.ctx.createGain();
        const panner = this.ctx.createStereoPanner();
        const revSend = this.ctx.createGain();
        const delSend = this.ctx.createGain();

        input.connect(hpf);
        hpf.connect(lpf);
        lpf.connect(drive);
        drive.connect(duckGain);
        drive.connect(chorusDelay);
        chorusDelay.connect(chorusWet);
        chorusWet.connect(duckGain);

        duckGain.connect(fader);
        fader.connect(panner);
        panner.connect(this.masterInput);
        panner.connect(revSend);
        panner.connect(delSend);
        revSend.connect(this.reverbInput);
        delSend.connect(this.delayInput);

        bus = {
          input,
          hpf,
          lpf,
          drive,
          chorusWet,
          wobbleLfo,
          wobbleGain,
          duckGain,
          fader,
          panner,
          revSend,
          delSend,
          lastDriveSig: '',
        };
        this.trackBuses.set(track.index, bus);
      }

      const fx = this.getEffectiveTrackFx(track);
      const ov = this.trackOverrides.get(track.index);
      const audible = this.isTrackAudible(track);
      const targetGain = audible ? Math.max(0, Math.min(2, fx.gain * (ov?.gainScale ?? 1))) : 0;

      bus.hpf.frequency.setTargetAtTime(Math.max(20, Math.min(14000, fx.hpf || 20)), now, 0.02);
      if (fx.bpf && fx.bpf > 40) {
        bus.lpf.type = 'bandpass';
        bus.lpf.frequency.setTargetAtTime(fx.bpf, now, 0.02);
      } else {
        bus.lpf.type = 'lowpass';
        bus.lpf.frequency.setTargetAtTime(Math.max(40, Math.min(19000, fx.lpf || 16000)), now, 0.02);
      }
      bus.lpf.Q.setTargetAtTime(Math.max(0.2, Math.min(18, fx.q || 1)), now, 0.02);

      // LFO filter wobble synced to BPM (cycles per bar)
      const barHz = this.bpm / 240;
      const wobbleRateHz = (fx.wobbleRate || 0) * barHz;
      bus.wobbleLfo.frequency.setTargetAtTime(Math.max(0.05, wobbleRateHz), now, 0.03);
      bus.wobbleGain.gain.setTargetAtTime(fx.wobbleRate > 0 ? fx.wobbleDepth || 500 : 0, now, 0.03);

      // Waveshaper drive / bitcrush
      const driveSig = `${(fx.drive || 0).toFixed(2)}_${Math.round(fx.crush || 0)}`;
      if (bus.lastDriveSig !== driveSig) {
        bus.lastDriveSig = driveSig;
        bus.drive.curve = createDriveCurve(fx.drive || 0, fx.crush || 0);
      }

      bus.chorusWet.gain.setTargetAtTime((fx.chorus || 0) * 0.55, now, 0.02);
      bus.fader.gain.setTargetAtTime(targetGain, now, 0.025);
      bus.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, fx.pan || 0)), now, 0.02);
      bus.revSend.gain.setTargetAtTime((fx.reverbMix || 0) * 0.9, now, 0.025);
      bus.delSend.gain.setTargetAtTime((fx.delayMix || 0) * 0.85, now, 0.025);

      if (fx.delayMix > 0.01) {
        this.updateDelayTiming(fx.delayTime || 3 / 16, fx.delayFeedback || 0.42);
      }
    }
  }

  /**
   * Apply sidechain ducking dip on all tracks with `.duck(amount)` whenever a kick hits.
   */
  triggerSidechainDuck(when) {
    if (!this.score) return;
    for (const track of this.score.tracks) {
      const fx = this.getEffectiveTrackFx(track);
      if (!fx.duck || fx.duck <= 0.01) continue;
      const bus = this.trackBuses.get(track.index);
      if (!bus) continue;
      const minGain = Math.max(0.04, 1 - fx.duck);
      const rel = fx.duckRelease || 0.22;
      bus.duckGain.gain.cancelScheduledValues(when);
      bus.duckGain.gain.setValueAtTime(1.0, when);
      bus.duckGain.gain.linearRampToValueAtTime(minGain, when + 0.008);
      bus.duckGain.gain.exponentialRampToValueAtTime(1.0, when + 0.01 + rel);
    }
  }

  /**
   * Set/update the active Score (queues for bar boundary if playing & quantizeSwap enabled).
   */
  setScore(score, forceImmediate = false) {
    if (!score) return;
    if (!this.isPlaying || !this.quantizeSwap || forceImmediate || !this.score) {
      this.score = score;
      this.pendingScore = null;
      if (score.meta?.bpm) this.bpm = score.meta.bpm;
      if (this.initialized) this.syncTrackBuses(score);
      this.listeners.onScoreSwapped?.(score, false);
    } else {
      this.pendingScore = score;
      this.listeners.onScoreSwapped?.(score, true);
    }
  }

  setBpm(newBpm) {
    const clamped = Math.max(40, Math.min(240, Math.round(Number(newBpm) || 120)));
    if (this.isPlaying && this.ctx) {
      // Preserve current musical beat position smoothly across BPM changes
      const pos = this.getPlaybackPosition();
      this.bpm = clamped;
      const now = this.ctx.currentTime;
      const beatDur = 60 / this.bpm;
      this.startTime = now - pos.totalBeatsElapsed * beatDur;
    } else {
      this.bpm = clamped;
    }
    this.updateDelayTiming();
  }

  setIntensity(pct) {
    this.intensity = Math.max(0, Math.min(100, Math.round(Number(pct))));
    if (this.score && this.initialized) {
      this.syncTrackBuses(this.score);
    }
  }

  start() {
    if (this.isPlaying) return;
    if (!this.score) return;
    const ctx = this.ensureContext();
    this.syncTrackBuses(this.score);

    this.isPlaying = true;
    this.startTime = ctx.currentTime + 0.04;
    this.nextScheduleBeat = 0;
    this.lastBeatScheduled = -1;
    this.currentPass = 0;

    this.schedulerTick();
    this.schedulerTimer = window.setInterval(() => this.schedulerTick(), this.tickMs);
  }

  stop() {
    this.isPlaying = false;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.pendingScore = null;
    this.nextScheduleBeat = 0;
    this.lastBeatScheduled = -1;
    // Flush queued bar actions so a stopped transport never swallows a scene recall
    const actions = this.barActions.splice(0);
    actions.forEach((fn) => fn());
  }

  seekToBar(barIndexZeroBased) {
    if (!this.isPlaying || !this.ctx || !this.score) return;
    const beatDur = 60 / this.bpm;
    const targetBeat = Math.max(0, barIndexZeroBased) * 4;
    this.startTime = this.ctx.currentTime - targetBeat * beatDur;
    this.nextScheduleBeat = targetBeat;
    this.lastBeatScheduled = Math.floor(targetBeat) - 1;
  }

  /**
   * Returns current playback transport telemetry for UI animation (clock, reels, bar, playhead).
   */
  getPlaybackPosition() {
    if (!this.isPlaying || !this.ctx || !this.score) {
      return {
        elapsedSec: 0,
        totalBeatsElapsed: 0,
        loopBeat: 0,
        loopProgress: 0,
        bar: 1,
        beatInBar: 1,
        pass: 0,
      };
    }
    const elapsedSec = Math.max(0, this.ctx.currentTime - this.startTime);
    const beatDur = 60 / this.bpm;
    const totalBeatsElapsed = elapsedSec / beatDur;
    const totalBeats = Math.max(4, this.score.totalBeats || 4);
    const pass = Math.floor(totalBeatsElapsed / totalBeats);
    const loopBeat = totalBeatsElapsed % totalBeats;
    const loopProgress = loopBeat / totalBeats;
    const bar = Math.floor(loopBeat / 4) + 1;
    const beatInBar = Math.floor(loopBeat % 4) + 1;

    return { elapsedSec, totalBeatsElapsed, loopBeat, loopProgress, bar, beatInBar, pass };
  }

  /**
   * Lookahead scheduler tick: schedules audio events up to `now + lookaheadSec`.
   */
  schedulerTick() {
    if (!this.isPlaying || !this.ctx || !this.score) return;
    const now = this.ctx.currentTime;
    const beatDur = 60 / this.bpm;
    const horizonTime = now + this.lookaheadSec;
    const horizonBeat = (horizonTime - this.startTime) / beatDur;

    // Schedule integer beats for metronome & bar-quantized hot swaps
    const startIntBeat = Math.max(0, this.lastBeatScheduled + 1);
    const endIntBeat = Math.floor(horizonBeat);

    for (let b = startIntBeat; b <= endIntBeat; b++) {
      const beatTime = this.startTime + b * beatDur;
      const beatInBar = b % 4;

      // Bar-boundary hot swap of edited score
      if (beatInBar === 0 && this.pendingScore) {
        this.score = this.pendingScore;
        this.pendingScore = null;
        if (this.score.meta?.bpm) this.bpm = this.score.meta.bpm;
        this.syncTrackBuses(this.score);
        this.listeners.onScoreSwapped?.(this.score, false);
      }

      if (beatInBar === 0 && this.barActions.length) {
        const actions = this.barActions.splice(0);
        const ms = Math.max(0, (beatTime - now) * 1000);
        window.setTimeout(() => actions.forEach((fn) => fn()), ms);
      }

      if (this.metronome && beatTime >= now - 0.01) {
        this.scheduleMetronomeClick(beatTime, beatInBar === 0);
      }

      const delayMs = Math.max(0, (beatTime - now) * 1000);
      window.setTimeout(() => {
        if (this.isPlaying) this.listeners.onBeat?.(beatInBar);
      }, delayMs);

      this.lastBeatScheduled = b;
    }

    // Schedule song events in [nextScheduleBeat, horizonBeat)
    const totalBeats = Math.max(4, this.score.totalBeats || 4);
    const fromBeat = this.nextScheduleBeat;
    const toBeat = Math.max(fromBeat, horizonBeat);

    const startCycle = Math.floor(fromBeat / totalBeats);
    const endCycle = Math.floor(toBeat / totalBeats);

    for (let cycle = startCycle; cycle <= endCycle; cycle++) {
      const cycleBaseBeat = cycle * totalBeats;
      for (const ev of this.score.events) {
        const track = this.score.tracks[ev.trackIndex];
        if (!track) continue;

        const fx = this.getEffectiveTrackFx(track);
        const swingAmt = fx.swing !== null && fx.swing !== undefined ? fx.swing : (this.masterState.swing || this.score.swing || 0);
        // Apply 16th-note swing to odd 16th steps
        const sixteenthIdx = Math.round(ev.timeBeats * 4);
        const swingOffsetBeats = sixteenthIdx % 2 === 1 ? swingAmt * 0.16 : 0;

        const absBeat = cycleBaseBeat + ev.timeBeats + swingOffsetBeats;
        if (absBeat < fromBeat - 1e-6 || absBeat >= toBeat - 1e-6) continue;

        let when = this.startTime + absBeat * beatDur;
        if (when < now - 0.03) continue;

        const audible = this.isTrackAudible(track);
        if (!audible) continue;

        const bus = this.trackBuses.get(track.index);
        if (!bus) continue;

        // Probability, velocity & humanize (rolled fresh every loop pass)
        const perf = resolveEventPerformance(ev, fx);
        if (!perf) continue;
        when = Math.max(now, when + perf.timeOffsetBeats * beatDur);
        const dest = velocityDestination(this.ctx, bus.input, perf.vel);

        const durSec = Math.max(0.04, ev.durationBeats * beatDur);

        if (ev.type === 'note') {
          triggerSynthEvent(this.ctx, dest, ev.midis, when, durSec, fx);
        } else {
          const buf = this.getActiveBankSamples().get(ev.sample);
          if (buf) {
            const src = this.ctx.createBufferSource();
            src.buffer = buf;
            if (fx.speed && fx.speed !== 1) {
              src.playbackRate.setValueAtTime(fx.speed, when);
            }
            src.connect(dest);
            src.start(when);
          } else {
            triggerSynthDrum(this.ctx, dest, ev.sample, when, fx.speed || 1);
          }

          if (track.isKickTrack || /^(bd|kick|808)$/i.test(ev.sample)) {
            this.triggerSidechainDuck(when);
          }
        }

        // Schedule UI highlight callback (sounding note glow + track activity LED)
        const delayMs = Math.max(0, (when - now) * 1000);
        const highlightMs = Math.max(85, Math.min(360, durSec * 850));
        window.setTimeout(() => {
          if (this.isPlaying) {
            this.listeners.onEventTrigger?.(ev, highlightMs);
          }
        }, delayMs);
      }
    }

    this.nextScheduleBeat = toBeat;
  }

  /**
   * Run `fn` on the next bar downbeat while playing (or immediately when stopped / unquantized).
   */
  onNextBar(fn) {
    if (!this.isPlaying || !this.quantizeSwap) {
      fn();
      return;
    }
    this.barActions.push(fn);
  }

  scheduleMetronomeClick(when, isDownbeat) {
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isDownbeat ? 1320 : 880, when);
    env.gain.setValueAtTime(0.001, when);
    env.gain.linearRampToValueAtTime(isDownbeat ? 0.16 : 0.09, when + 0.002);
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.032);
    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(when);
    osc.stop(when + 0.04);
  }

  getCompressorReductionDb() {
    if (!this.masterComp) return 0;
    return this.masterComp.reduction || 0;
  }
}
