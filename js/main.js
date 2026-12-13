/**
 * SongSpark 2.1 — Main Workstation Controller
 */

import { parseSong } from './parser/dsl.js';
import { formatCodeNum, updateBpmDirective, upsertTrackMethod } from './parser/source-edit.js';
import { BUILTIN_BANKS, SongSparkEngine } from './audio/engine.js';
import { exportJsong, exportMidi, exportStems, exportWav } from './export.js';
import { buildShareUrl, readSongFromHash } from './share.js';
import { ScenesUI, SCENE_SLOTS } from './ui/scenes.js';
import { SHOWCASE_COMPOSITIONS } from './songs/compositions.js';
import { ParamHoverWidget } from './ui/hover-widget.js';
import { CodeEditorUI } from './ui/editor.js';
import { TimelineUI } from './ui/timeline.js';
import { FxRackUI } from './ui/fx-rack.js';
import { SamplesUI } from './ui/samples.js';
import { TransportUI } from './ui/transport.js';
import { VisualizerUI } from './ui/visualizer.js';
import { ModalsUI } from './ui/modals.js';

class SongSparkStudio {
  constructor() {
    this.shellEl = document.getElementById('app');
    this.studioGridEl = document.getElementById('studio-grid');
    this.songLabelEl = document.getElementById('current-song-label');
    this.toastEl = document.getElementById('toast');
    this.deckMetaEl = document.getElementById('deck-header-meta');
    this.liveQuantizeBtn = document.getElementById('live-quantize-btn');

    this.engine = new SongSparkEngine();
    this.currentScore = null;
    this.currentMeta = { title: '', composer: '', description: '', link: '' };
    this.samplesPreloaded = false;
    this.toastTimer = null;
    this.tapTimes = [];

    // 1) Interactive hover parameter widget
    this.hoverWidget = new ParamHoverWidget((call, newVal) => {
      this.editor.applyParamWidgetEdit(call, newVal);
    });

    // 2) Code editor
    this.editor = new CodeEditorUI({
      hoverWidget: this.hoverWidget,
      onChange: (code) => this.handleCodeChange(code),
    });

    // 3) Arrangement timeline
    this.timeline = new TimelineUI({
      engine: this.engine,
      onSelectTrackFx: (trackIdx) => {
        this.switchDeckTab('fx');
        this.fxRack.selectTrack(trackIdx);
      },
      onTrackGainCommit: (track, gain) => {
        const next = upsertTrackMethod(this.editor.code, track, 'gain', formatCodeNum(gain, 2));
        this.engine.setTrackOverride(track.index, { gainScale: 1 });
        this.editor.setCode(next, { notify: true });
      },
      onTrackGateCycle: (track, nextMin) => {
        const next = upsertTrackMethod(this.editor.code, track, 'min', String(nextMin));
        this.editor.setCode(next, { notify: true });
        this.showToast(`${track.name}: Intensity gate ${nextMin > 0 ? `≥${nextMin}%` : 'OFF'}`);
      },
      onBarSeek: (barIdx) => {
        if (this.engine.isPlaying) {
          this.engine.seekToBar(barIdx);
        }
      },
    });

    // 4) Modular DSP FX Rack
    this.fxRack = new FxRackUI({
      engine: this.engine,
      onWriteTrackFxToCode: (track, fx) => this.writeTrackFxToCode(track, fx),
    });

    // 5) Samples & Pads
    this.samples = new SamplesUI({
      engine: this.engine,
      onInsertToken: (tok) => this.editor.insertAtCursor(tok),
      onToast: (msg) => this.showToast(msg),
    });

    // 6) Tape-Deck Transport
    this.transport = new TransportUI({
      engine: this.engine,
      onTogglePlay: () => this.togglePlay(),
      onStop: () => this.stopPlayback(),
      onBpmChange: (bpm) => this.handleBpmChange(bpm),
      onIntensityChange: (pct) => this.handleIntensityChange(pct),
      onToggleMetro: () => this.toggleMetronome(),
      onToggleMute: () => this.toggleMasterMute(),
    });

    // 6b) Scene Snapshots A–D (bar-quantized performance recall)
    this.scenes = new ScenesUI({
      engine: this.engine,
      containerEl: document.getElementById('scene-slots'),
      onApplied: () => {
        this.transport.setIntensityValue(this.engine.intensity);
        this.timeline.refreshVisibilityState();
        this.fxRack.render();
      },
      onToast: (msg) => this.showToast(msg),
    });

    // 7) 3D Isometric Visualizer & Stereo Meter
    this.visualizer = new VisualizerUI(this.engine);

    // 8) Modals
    this.modals = new ModalsUI({
      onLoadComposition: (comp) => this.loadComposition(comp),
      onInsertSyntax: (snippet) => this.editor.insertAtCursor(snippet),
      onMetaChange: (meta) => {
        this.currentMeta = meta;
        this.updateTitleUi(meta.title || 'Untitled Song');
      },
      onToast: (msg) => this.showToast(msg),
    });

    // Wire audio engine callbacks
    this.engine.listeners.onEventTrigger = (ev, durMs) => {
      const track = this.currentScore?.tracks[ev.trackIndex];
      const color = track?.color || '#3ee0b0';
      this.editor.triggerSoundingSpan(ev.span, color, durMs);
      this.timeline.flashTrackLed(ev.trackIndex, Math.min(180, durMs));
      if (ev.type === 'sample') this.samples.flashPad(ev.sample);
    };

    this.engine.listeners.onBeat = (beatInBar) => {
      this.transport.flashBeat(beatInBar);
    };

    this.engine.listeners.onScoreSwapped = (score, isPending) => {
      if (isPending) {
        this.editor.setScore(score, 'queued');
      } else {
        this.currentScore = score;
        this.editor.setScore(score, 'ok');
        this.timeline.render(score);
        this.fxRack.setScore(score);
        this.visualizer.setScore(score);
        this.transport.updateScoreTelemetry(score, this.engine.bpm);
      }
    };

    this.engine.listeners.onSamplesChanged = () => {
      this.samples.render();
    };

    this.bindTopbarAndShortcuts();
    this.loadComposition(SHOWCASE_COMPOSITIONS[0]);
    this.loadFromShareHash();
    window.addEventListener('hashchange', () => this.loadFromShareHash());
    this.startAnimationLoop();
  }

  bindTopbarAndShortcuts() {
    // Deck tabs (TIMELINE / FX RACK / SAMPLES & PADS)
    document.querySelectorAll('.deck-tabs-bar [data-tab]').forEach((tab) => {
      tab.addEventListener('click', () => this.switchDeckTab(tab.dataset.tab));
    });

    // Collapse / Expand code pane
    const toggleCode = () => {
      this.studioGridEl.classList.toggle('is-code-collapsed');
      setTimeout(() => {
        this.timeline.drawAllWaveforms();
        this.visualizer.resize();
      }, 240);
    };
    document.getElementById('code-toggle-btn').addEventListener('click', toggleCode);
    document.querySelector('.collapsed-rail-label').addEventListener('click', toggleCode);

    // Topbar actions
    document.getElementById('open-compositions-btn').addEventListener('click', () => this.modals.openCompositions());
    document.getElementById('open-info-btn').addEventListener('click', () => this.modals.openInfo());
    document.getElementById('brand-home').addEventListener('click', (e) => {
      e.preventDefault();
      this.modals.openCompositions();
    });

    // Editor toolbar actions
    document.getElementById('undo-btn').addEventListener('click', () => this.editor.undo());
    document.getElementById('redo-btn').addEventListener('click', () => this.editor.redo());
    document.getElementById('new-song-btn').addEventListener('click', () => this.createNewSong());

    const loadInput = document.getElementById('load-song-input');
    document.getElementById('load-song-btn').addEventListener('click', () => loadInput.click());
    loadInput.addEventListener('change', async () => {
      const file = loadInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        if (text.trim().startsWith('{')) {
          const obj = JSON.parse(text);
          this.loadComposition({
            id: `file-${file.name}`,
            title: obj.title || file.name.replace(/\.[^.]+$/, ''),
            bpm: obj.bpm || 120,
            composer: obj.composer || '',
            description: obj.description || '',
            link: obj.link || '',
            code: obj.code || '',
          });
        } else {
          this.loadComposition({
            id: `file-${file.name}`,
            title: file.name.replace(/\.[^.]+$/, ''),
            bpm: 120,
            code: text,
          });
        }
        this.showToast(`Loaded ${file.name}`);
      } catch {
        this.showToast('Could not parse song file');
      }
      loadInput.value = '';
    });

    document.getElementById('add-track-btn').addEventListener('click', () => {
      const n = (this.currentScore?.tracks.length || 0) + 1;
      const snippet = `\nlead${n}: @8  A4 ~ C5 E5 ~ G5 E5 C5\n       .sound(pluck).lpf(2200).delay(0.3, 3/16, 0.4).reverb(0.3).gain(0.5)`;
      this.editor.setCode(this.editor.code.trimEnd() + snippet, { notify: true });
      this.showToast(`Added track lead${n}`);
    });

    this.liveQuantizeBtn.addEventListener('click', () => {
      this.engine.quantizeSwap = !this.engine.quantizeSwap;
      this.liveQuantizeBtn.textContent = this.engine.quantizeSwap ? 'SYNC: BAR' : 'SYNC: NOW';
      this.liveQuantizeBtn.classList.toggle('is-active', !this.engine.quantizeSwap);
      this.showToast(this.engine.quantizeSwap ? 'Edits swap cleanly at next bar' : 'Edits apply immediately');
    });

    // Export buttons
    const wavBtn = document.getElementById('export-wav-btn');
    wavBtn.addEventListener('click', async () => {
      if (!this.currentScore || this.currentScore.events.length === 0) {
        this.showToast('Nothing to render');
        return;
      }
      wavBtn.classList.add('is-busy');
      const lbl = wavBtn.querySelector('span');
      lbl.textContent = '…';
      try {
        await this.ensureSamplesLoaded();
        await exportWav(this.engine, this.currentScore, this.currentMeta.title || 'songspark');
        this.showToast('Rendered stereo WAV');
      } catch (err) {
        this.showToast(`WAV render failed: ${err.message}`);
      } finally {
        wavBtn.classList.remove('is-busy');
        lbl.textContent = 'WAV';
      }
    });

    document.getElementById('export-midi-btn').addEventListener('click', () => {
      if (!this.currentScore || this.currentScore.events.length === 0) {
        this.showToast('Nothing to export');
        return;
      }
      exportMidi(this.currentScore, this.engine.bpm, this.currentMeta.title || 'songspark');
      this.showToast('Exported MIDI (.mid)');
    });

    document.getElementById('export-json-btn').addEventListener('click', () => {
      exportJsong({
        code: this.editor.code,
        bpm: this.engine.bpm,
        ...this.currentMeta,
      });
      this.editor.setClean();
      this.showToast('Saved .jsong file');
    });

    const stemsBtn = document.getElementById('export-stems-btn');
    stemsBtn.addEventListener('click', async () => {
      if (!this.currentScore || this.currentScore.events.length === 0) {
        this.showToast('Nothing to render');
        return;
      }
      stemsBtn.classList.add('is-busy');
      const lbl = stemsBtn.querySelector('span');
      try {
        await this.ensureSamplesLoaded();
        const names = await exportStems(
          this.engine,
          this.currentScore,
          this.currentMeta.title || 'songspark',
          (i, n, track) => {
            lbl.textContent = `${i + 1}/${n}`;
            this.showToast(`Rendering stem ${i + 1}/${n}: ${track.name}`);
          }
        );
        this.showToast(`Exported ${names.length} stems (.zip)`);
      } catch (err) {
        this.showToast(`Stem render failed: ${err.message}`);
      } finally {
        stemsBtn.classList.remove('is-busy');
        lbl.textContent = 'STEMS';
      }
    });

    document.getElementById('share-link-btn').addEventListener('click', () => this.copyShareLink());

    // Tap tempo
    document.getElementById('tap-tempo-btn').addEventListener('click', () => this.tapTempo());

    // Global Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      const target = e.target;
      const inInput =
        target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.tagName === 'SELECT');

      // Cmd/Ctrl + Enter always toggles/applies live code
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!this.engine.isPlaying) {
          this.togglePlay();
        } else {
          const parsed = parseSong(this.editor.code, this.engine.bpm);
          if (parsed.errors.length === 0) {
            this.engine.setScore(parsed, true);
            this.showToast('Synced live code');
          }
        }
        return;
      }

      if (e.key === 'Escape') {
        this.modals.closeAll();
        this.hoverWidget.hide();
        return;
      }

      if (inInput) return;

      if (e.key === ' ') {
        e.preventDefault();
        this.togglePlay();
      } else if (e.key === 'o' || e.key === 'O') {
        e.preventDefault();
        this.modals.openCompositions();
      } else if (e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        toggleCode();
      } else if (e.key === '1') {
        this.switchDeckTab('timeline');
      } else if (e.key === '2') {
        this.switchDeckTab('fx');
      } else if (e.key === '3') {
        this.switchDeckTab('samples');
      } else if (e.code === 'KeyT' && e.shiftKey) {
        this.tapTempo();
      } else if (e.key === 't' || e.key === 'T') {
        this.toggleMetronome();
      } else if (e.code === 'KeyL' && !e.metaKey && !e.ctrlKey) {
        this.copyShareLink();
      } else if (/^Key[A-D]$/.test(e.code) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const slot = e.code.slice(3);
        if (SCENE_SLOTS.includes(slot)) {
          if (e.shiftKey) this.scenes.store(slot);
          else this.scenes.recall(slot);
        }
      } else if (e.key === 'm' || e.key === 'M') {
        this.toggleMasterMute();
      } else if (e.key === '?') {
        const pop = document.getElementById('shortcuts-popover');
        pop.open = !pop.open;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const next = Math.min(100, this.engine.intensity + 5);
        this.transport.setIntensityValue(next);
        this.handleIntensityChange(next);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = Math.max(0, this.engine.intensity - 5);
        this.transport.setIntensityValue(next);
        this.handleIntensityChange(next);
      }
    });
  }

  switchDeckTab(tabName) {
    document.querySelectorAll('.deck-tabs-bar [data-tab]').forEach((t) => {
      const active = t.dataset.tab === tabName;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.deck-pane').forEach((p) => {
      p.classList.toggle('is-active', p.id === `pane-${tabName}`);
    });

    if (tabName === 'timeline') {
      this.deckMetaEl.innerHTML = `<span class="meta-hint">Click track name for FX · drag gain live</span>`;
      requestAnimationFrame(() => this.timeline.drawAllWaveforms());
    } else if (tabName === 'fx') {
      this.deckMetaEl.innerHTML = `<span class="meta-hint">Real-time Web Audio DSP · Sync back to code</span>`;
      this.fxRack.render();
    } else if (tabName === 'samples') {
      this.deckMetaEl.innerHTML = `<span class="meta-hint">Click pad to audition · + inserts token</span>`;
      this.ensureSamplesLoaded();
    }
  }

  async ensureSamplesLoaded() {
    if (this.samplesPreloaded) return;
    this.samplesPreloaded = true;
    await this.engine.loadBuiltinBank(BUILTIN_BANKS[0].name);
  }

  loadComposition(comp) {
    this.engine.clearTrackOverrides();
    this.scenes?.reset();
    this.currentMeta = {
      title: comp.title || 'Untitled Song',
      composer: comp.composer || 'SongSpark',
      description: comp.description || '',
      link: comp.link || '',
    };
    this.modals.setMetadata(this.currentMeta);
    this.modals.setCurrentSongId(comp.id);
    this.updateTitleUi(this.currentMeta.title);

    if (comp.bpm) this.engine.setBpm(comp.bpm);
    this.editor.setCode(comp.code || '', { notify: false });
    this.editor.setClean();

    const parsed = parseSong(comp.code || '', comp.bpm || this.engine.bpm);
    this.currentScore = parsed;
    this.engine.setScore(parsed, true);
    this.editor.setScore(parsed, 'ok');
    this.timeline.render(parsed);
    this.fxRack.setScore(parsed);
    this.visualizer.setScore(parsed);
    this.transport.updateScoreTelemetry(parsed, this.engine.bpm);
  }

  createNewSong() {
    this.loadComposition({
      id: `new-${Date.now()}`,
      title: 'Untitled Groove',
      bpm: 120,
      composer: '',
      description: '',
      code: `// New SongSpark sketch\n@title Untitled Groove\n@bpm 120\n@bars 2\n\nkick:  @16 bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~\n       .gain(0.95)\n\nsnare: @16 ~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~\n       .reverb(0.22).gain(0.75)\n\nhats:  @16 hh ~ hh ~ hh ~ oh ~ hh ~ hh ~ hh ~ hh hh\n       .hpf(800).gain(0.55)\n\nsynth: @8  A3 C4 E4 G4 A3 C4 E4 B4\n       .sound(supersaw).lpf(1600).delay(0.3, 3/16, 0.4).reverb(0.3).gain(0.45)`,
    });
    this.showToast('Created new sketch');
  }

  updateTitleUi(title) {
    this.songLabelEl.textContent = title;
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'untitled';
    this.editor.setFilename(`${slug}.jsong`);
  }

  handleCodeChange(code) {
    const parsed = parseSong(code, this.engine.bpm);
    if (parsed.meta.title && parsed.meta.title !== this.currentMeta.title) {
      this.currentMeta.title = parsed.meta.title;
      this.updateTitleUi(parsed.meta.title);
    }

    if (parsed.errors.length > 0) {
      // Keep last valid score playing while displaying inline diagnostics!
      this.editor.setScore(parsed, 'error');
      return;
    }

    this.currentScore = parsed;
    this.engine.setScore(parsed, false);

    if (!this.engine.isPlaying) {
      this.editor.setScore(parsed, 'ok');
      this.timeline.render(parsed);
      this.fxRack.setScore(parsed);
      this.visualizer.setScore(parsed);
      this.transport.updateScoreTelemetry(parsed, this.engine.bpm);
    }
  }

  writeTrackFxToCode(track, fx) {
    let code = this.editor.code;
    const apply = (name, val) => {
      const fresh = parseSong(code, this.engine.bpm);
      const freshTrack = fresh.tracks[track.index];
      if (!freshTrack) return;
      code = upsertTrackMethod(code, freshTrack, name, val);
    };

    if (track.isSynth) apply('sound', fx.sound);
    if (fx.lpf < 15500) apply('lpf', String(Math.round(fx.lpf)));
    if (fx.hpf > 30) apply('hpf', String(Math.round(fx.hpf)));
    if (Math.abs(fx.q - 1) > 0.2) apply('q', formatCodeNum(fx.q, 1));
    if (fx.wobbleRate > 0) apply('wobble', `${formatCodeNum(fx.wobbleRate, 2)}, ${Math.round(fx.wobbleDepth || 600)}`);
    if (fx.drive > 0.02) apply('drive', formatCodeNum(fx.drive, 2));
    if (fx.crush > 0) apply('crush', String(Math.round(fx.crush)));
    if (fx.chorus > 0.02) apply('chorus', formatCodeNum(fx.chorus, 2));
    if (fx.reverbMix > 0.02) apply('reverb', formatCodeNum(fx.reverbMix, 2));
    if (fx.delayMix > 0.02) apply('delay', `${formatCodeNum(fx.delayMix, 2)}, 3/16, 0.42`);
    if (fx.duck > 0.02) apply('duck', formatCodeNum(fx.duck, 2));
    if (Math.abs(fx.pan) > 0.03) apply('pan', formatCodeNum(fx.pan, 2));

    this.engine.setTrackOverride(track.index, { fxPatch: {} });
    this.editor.setCode(code, { notify: true });
    this.showToast(`Synced ${track.name} FX to code`);
  }

  async copyShareLink() {
    try {
      const url = await buildShareUrl({ code: this.editor.code, bpm: this.engine.bpm, ...this.currentMeta });
      history.replaceState(null, '', url);
      this.lastLoadedHash = window.location.hash;
      try {
        await navigator.clipboard.writeText(url);
        this.showToast(`Share link copied (${url.length} chars)`);
      } catch {
        this.showToast('Share link is in the address bar — copy it from there');
      }
    } catch (err) {
      this.showToast(`Could not build link: ${err.message}`);
    }
  }

  async loadFromShareHash() {
    if (window.location.hash === this.lastLoadedHash) return;
    try {
      const song = await readSongFromHash(window.location.hash);
      if (!song) return;
      this.lastLoadedHash = window.location.hash;
      this.loadComposition({ id: `shared-${Date.now()}`, ...song });
      this.showToast(`Opened shared song: ${song.title}`);
    } catch (err) {
      this.showToast(`Could not open song link: ${err.message}`);
    }
  }

  tapTempo() {
    const now = performance.now();
    // Reset after a 2s pause
    if (this.tapTimes.length && now - this.tapTimes[this.tapTimes.length - 1] > 2000) this.tapTimes = [];
    this.tapTimes.push(now);
    if (this.tapTimes.length > 6) this.tapTimes.shift();

    const btn = document.getElementById('tap-tempo-btn');
    btn.classList.add('is-tapped');
    setTimeout(() => btn.classList.remove('is-tapped'), 90);

    if (this.tapTimes.length < 2) {
      this.showToast('Tap again to set tempo…');
      return;
    }
    const intervals = [];
    for (let i = 1; i < this.tapTimes.length; i++) intervals.push(this.tapTimes[i] - this.tapTimes[i - 1]);
    const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const bpm = Math.max(40, Math.min(240, Math.round(60000 / avg)));
    this.transport.bpmInput.value = String(bpm);
    this.handleBpmChange(bpm);
    this.showToast(`Tap tempo: ${bpm} BPM`);
  }

  togglePlay() {
    if (this.engine.isPlaying) {
      this.stopPlayback();
      return;
    }
    if (!this.currentScore || this.currentScore.events.length === 0) {
      this.showToast('Write a pattern first!');
      return;
    }
    this.ensureSamplesLoaded();
    this.engine.setScore(this.currentScore, true);
    this.engine.start();
    this.shellEl.classList.add('is-playing');
    this.transport.setPlayingState(true);
    this.visualizer.drawStaticGrid();
  }

  stopPlayback() {
    this.engine.stop();
    this.shellEl.classList.remove('is-playing');
    this.transport.setPlayingState(false);
    this.editor.clearSoundingHighlights();
    this.visualizer.drawStaticGrid();
  }

  handleBpmChange(bpm) {
    const clamped = Math.max(40, Math.min(240, Math.round(bpm)));
    this.engine.setBpm(clamped);
    const updated = updateBpmDirective(this.editor.code, clamped);
    if (updated !== this.editor.code) {
      this.editor.setCode(updated, { notify: false, skipHistory: true });
    }
    if (this.currentScore) {
      this.transport.updateScoreTelemetry(this.currentScore, clamped);
    }
  }

  handleIntensityChange(pct) {
    this.engine.setIntensity(pct);
    this.timeline.refreshVisibilityState();
  }

  toggleMetronome() {
    this.engine.metronome = !this.engine.metronome;
    this.transport.setMetronomeState(this.engine.metronome);
    this.showToast(this.engine.metronome ? 'Metronome ON' : 'Metronome OFF');
  }

  toggleMasterMute() {
    const muted = !this.engine.masterState.muted;
    this.engine.setMasterParam('muted', muted);
    this.transport.setMuteState(muted);
  }

  showToast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.add('hidden'), 2200);
  }

  startAnimationLoop() {
    const frame = () => {
      const playing = this.engine.isPlaying;
      const pos = this.engine.getPlaybackPosition();
      this.transport.tick(pos, playing);
      this.timeline.updatePlayhead(pos);
      this.visualizer.tick(playing);
      this.fxRack.updateLiveMeters();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__songspark = new SongSparkStudio();
});
