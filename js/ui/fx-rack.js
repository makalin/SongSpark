/**
 * SongSpark 2.1 Modular Hardware DSP FX Rack
 * - Controls Master Bus (Gain, DJ Filter, Tape Warmth, Bus Compressor, Global Reverb, Swing)
 * - Controls any individual track's full DSP chain (Synth voice, Filter + LFO Wobble,
 *   ADSR Envelope, Drive & Bitcrusher, Reverb/Delay/Chorus sends, Sidechain Duck, Pan, Intensity)
 * - Live SVG response curves + "Write FX to Code" sync back to the editor!
 */

import { renderParamSvg } from './hover-widget.js';

const SYNTH_VOICES = [
  'sawtooth', 'supersaw', 'acid',
  'fm', 'pad', 'pluck',
  'sub', 'bell', 'sine',
  'triangle', 'square', 'noise',
];

export class FxRackUI {
  constructor({ engine, onWriteTrackFxToCode }) {
    this.engine = engine;
    this.stripEl = document.getElementById('fx-track-strip');
    this.containerEl = document.getElementById('fx-modules-container');
    this.onWriteTrackFxToCode = onWriteTrackFxToCode;

    this.score = null;
    this.selected = 'master'; // 'master' or trackIndex (number)
    this.compGrEl = null;
  }

  setScore(score) {
    this.score = score;
    if (typeof this.selected === 'number' && (!score || !score.tracks[this.selected])) {
      this.selected = 'master';
    }
    this.render();
  }

  selectTrack(trackIndexOrMaster) {
    this.selected = trackIndexOrMaster;
    this.render();
  }

  render() {
    this.renderTrackStrip();
    if (this.selected === 'master') {
      this.renderMasterRack();
    } else if (this.score && this.score.tracks[this.selected]) {
      this.renderTrackRack(this.score.tracks[this.selected]);
    } else {
      this.renderMasterRack();
    }
  }

  renderTrackStrip() {
    this.stripEl.innerHTML = '';

    const masterBtn = document.createElement('button');
    masterBtn.type = 'button';
    masterBtn.className = `fx-track-pill ${this.selected === 'master' ? 'is-active' : ''}`;
    masterBtn.innerHTML = `<span class="fx-pill-dot" style="background:var(--mint)"></span><span>MASTER</span>`;
    masterBtn.addEventListener('click', () => this.selectTrack('master'));
    this.stripEl.appendChild(masterBtn);

    if (!this.score) return;
    for (const track of this.score.tracks) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `fx-track-pill ${this.selected === track.index ? 'is-active' : ''}`;
      btn.innerHTML = `<span class="fx-pill-dot" style="background:${track.color}"></span><span>${String(track.index + 1).padStart(2, '0')} ${track.name}</span>`;
      btn.addEventListener('click', () => this.selectTrack(track.index));
      this.stripEl.appendChild(btn);
    }
  }

  renderMasterRack() {
    const ms = this.engine.masterState;
    this.containerEl.innerHTML = '';

    // 1. Master DJ Filter & Output
    const mod1 = this.createModule('MASTER OUTPUT & DJ FILTER', 'BUS', '#3ee0b0');
    const djSvg = this.createSvgPreview(mod1);
    const drawDj = (v) => {
      if (Math.abs(v) < 0.03) {
        djSvg.innerHTML = `<line x1="8" y1="22" x2="172" y2="22" stroke="#3ee0b0" stroke-width="2"/>`;
      } else if (v < 0) {
        renderParamSvg(djSvg, 'lpf', 1 + v, '#3cc8ec');
      } else {
        renderParamSvg(djSvg, 'hpf', v, '#ffaa3c');
      }
    };
    drawDj(ms.djFilter);

    this.addSlider(mod1, 'Master Gain', ms.gain, 0, 1.5, 0.02, (v) => `${Math.round(v * 100)}%`, (v) => {
      this.engine.setMasterParam('gain', v);
    });
    this.addSlider(mod1, 'DJ Filter (LP / HP)', ms.djFilter, -1, 1, 0.02, (v) => (Math.abs(v) < 0.03 ? 'OFF' : v < 0 ? `LP ${Math.round((1 + v) * 100)}%` : `HP ${Math.round(v * 100)}%`), (v) => {
      this.engine.setMasterParam('djFilter', v);
      drawDj(v);
    });
    this.containerEl.appendChild(mod1);

    // 2. Analog Tape Warmth & Bus Compressor
    const mod2 = this.createModule('TAPE & BUS COMPRESSOR', '0.0 dB GR', '#ffaa3c');
    this.compGrEl = mod2.querySelector('.fx-module-badge');
    const driveSvg = this.createSvgPreview(mod2);
    renderParamSvg(driveSvg, 'drive', ms.warmth, '#ffaa3c');

    this.addSlider(mod2, 'Tape Warmth', ms.warmth, 0, 0.8, 0.02, (v) => `${Math.round(v * 100)}%`, (v) => {
      this.engine.setMasterParam('warmth', v);
      renderParamSvg(driveSvg, 'drive', v, '#ffaa3c');
    });
    this.addSlider(mod2, 'Comp Threshold', ms.compThreshold, -36, 0, 1, (v) => `${Math.round(v)} dB`, (v) => {
      this.engine.setMasterParam('compThreshold', v);
    });
    this.addSlider(mod2, 'Comp Ratio', ms.compRatio, 1, 12, 0.5, (v) => `${v.toFixed(1)}:1`, (v) => {
      this.engine.setMasterParam('compRatio', v);
    });
    this.containerEl.appendChild(mod2);

    // 3. Global Space & Groove
    const mod3 = this.createModule('SPACE & GROOVE', 'CONVOLVER', '#8f78f4');
    const revSvg = this.createSvgPreview(mod3);
    renderParamSvg(revSvg, 'reverb', ms.reverbDecay / 6, '#8f78f4');

    this.addSlider(mod3, 'Reverb Decay', ms.reverbDecay, 0.4, 6.0, 0.2, (v) => `${v.toFixed(1)} s`, (v) => {
      this.engine.setMasterParam('reverbDecay', v);
      renderParamSvg(revSvg, 'reverb', v / 6, '#8f78f4');
    });
    this.addSlider(mod3, 'Global Swing', ms.swing, 0, 0.6, 0.02, (v) => `${Math.round(v * 100)}%`, (v) => {
      this.engine.setMasterParam('swing', v);
    });
    this.containerEl.appendChild(mod3);
  }

  renderTrackRack(track) {
    const fx = this.engine.getEffectiveTrackFx(track);
    const color = track.color;
    this.compGrEl = null;
    this.containerEl.innerHTML = '';

    const patchFx = (patch) => {
      this.engine.setTrackOverride(track.index, { fxPatch: patch });
    };

    // Sync bar at top
    const syncBar = document.createElement('div');
    syncBar.className = 'fx-sync-bar';
    syncBar.innerHTML = `
      <span class="fx-sync-hint">Tweaking <strong style="color:${color}">${track.name}</strong> live in Web Audio DSP</span>
      <button type="button" class="mini-chip is-active" id="write-fx-code-btn">Sync FX → Code</button>
    `;
    syncBar.querySelector('#write-fx-code-btn').addEventListener('click', () => {
      this.onWriteTrackFxToCode?.(track, this.engine.getEffectiveTrackFx(track));
    });
    this.containerEl.appendChild(syncBar);

    // 1. Synth Engine Selector (for synth tracks or any track)
    const modVoice = this.createModule('SYNTH ENGINE', fx.sound.toUpperCase(), color);
    const waveGrid = document.createElement('div');
    waveGrid.className = 'fx-wave-grid';
    for (const w of SYNTH_VOICES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `fx-wave-btn ${fx.sound === w ? 'is-active' : ''}`;
      btn.textContent = w;
      btn.addEventListener('click', () => {
        patchFx({ sound: w });
        modVoice.querySelector('.fx-module-badge').textContent = w.toUpperCase();
        waveGrid.querySelectorAll('.fx-wave-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
      });
      waveGrid.appendChild(btn);
    }
    modVoice.appendChild(waveGrid);
    this.addSlider(modVoice, 'Unison Detune', fx.detune ?? 10, 0, 50, 1, (v) => `${Math.round(v)} ct`, (v) => patchFx({ detune: v }));
    this.containerEl.appendChild(modVoice);

    // 2. Resonant Filter & LFO Wobble
    const modFilter = this.createModule('FILTER & WOBBLE', 'SVF', color);
    const fSvg = this.createSvgPreview(modFilter);
    const normLpf = (hz) => Math.log(Math.max(80, hz) / 80) / Math.log(16000 / 80);
    renderParamSvg(fSvg, 'lpf', normLpf(fx.lpf), color);

    this.addSlider(modFilter, 'Lowpass Cutoff', fx.lpf, 80, 16000, 20, (v) => `${Math.round(v)} Hz`, (v) => {
      patchFx({ lpf: v });
      renderParamSvg(fSvg, 'lpf', normLpf(v), color);
    });
    this.addSlider(modFilter, 'Highpass Cutoff', fx.hpf, 20, 6000, 20, (v) => `${Math.round(v)} Hz`, (v) => {
      patchFx({ hpf: v });
    });
    this.addSlider(modFilter, 'Resonance (Q)', fx.q, 0.4, 15, 0.2, (v) => v.toFixed(1), (v) => patchFx({ q: v }));
    this.addSlider(modFilter, 'LFO Wobble', fx.wobbleRate || 0, 0, 8, 0.25, (v) => (v === 0 ? 'OFF' : `${v}/bar`), (v) => patchFx({ wobbleRate: v, wobbleDepth: Math.max(450, fx.wobbleDepth || 650) }));
    this.containerEl.appendChild(modFilter);

    // 3. Saturation & Bitcrusher
    const modDrive = this.createModule('DRIVE & LO-FI', 'SHAPER', color);
    const dSvg = this.createSvgPreview(modDrive);
    renderParamSvg(dSvg, 'drive', fx.drive || 0, color);

    this.addSlider(modDrive, 'Drive / Warmth', fx.drive || 0, 0, 1, 0.02, (v) => `${Math.round(v * 100)}%`, (v) => {
      patchFx({ drive: v });
      renderParamSvg(dSvg, 'drive', v, color);
    });
    this.addSlider(modDrive, 'Bitcrush', fx.crush || 0, 0, 12, 1, (v) => (v === 0 ? 'OFF' : `${Math.round(v)} bit`), (v) => patchFx({ crush: v }));
    this.addSlider(modDrive, 'Chorus Width', fx.chorus || 0, 0, 1, 0.02, (v) => `${Math.round(v * 100)}%`, (v) => patchFx({ chorus: v }));
    this.containerEl.appendChild(modDrive);

    // 4. Space, Sidechain & Mix
    const modSpace = this.createModule('SPACE & SIDECHAIN', 'SENDS', color);
    const sSvg = this.createSvgPreview(modSpace);
    renderParamSvg(sSvg, 'reverb', fx.reverbMix || 0, color);

    this.addSlider(modSpace, 'Reverb Send', fx.reverbMix || 0, 0, 1, 0.02, (v) => `${Math.round(v * 100)}%`, (v) => {
      patchFx({ reverbMix: v });
      renderParamSvg(sSvg, 'reverb', v, color);
    });
    this.addSlider(modSpace, 'Delay Send', fx.delayMix || 0, 0, 1, 0.02, (v) => `${Math.round(v * 100)}%`, (v) => {
      patchFx({ delayMix: v });
      renderParamSvg(sSvg, 'delay', v, color);
    });
    this.addSlider(modSpace, 'Sidechain Duck', fx.duck || 0, 0, 0.9, 0.02, (v) => `${Math.round(v * 100)}%`, (v) => {
      patchFx({ duck: v });
      renderParamSvg(sSvg, 'duck', v, color);
    });
    this.addSlider(modSpace, 'Stereo Pan', fx.pan || 0, -1, 1, 0.02, (v) => (Math.abs(v) < 0.03 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`), (v) => patchFx({ pan: v }));
    this.containerEl.appendChild(modSpace);
  }

  createModule(title, badge, color) {
    const el = document.createElement('div');
    el.className = 'fx-module';
    el.innerHTML = `
      <div class="fx-module-head">
        <span class="fx-module-title">${title}</span>
        <span class="fx-module-badge" style="color:${color}">${badge}</span>
      </div>
    `;
    return el;
  }

  createSvgPreview(moduleEl) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'fx-svg-preview');
    svg.setAttribute('viewBox', '0 0 180 54');
    moduleEl.appendChild(svg);
    return svg;
  }

  addSlider(moduleEl, label, value, min, max, step, fmt, onChange) {
    const wrap = document.createElement('div');
    wrap.className = 'fx-param';
    wrap.innerHTML = `
      <div class="fx-param-row">
        <span class="fx-param-label">${label}</span>
        <span class="fx-param-val">${fmt(value)}</span>
      </div>
      <input type="range" class="fx-slider" min="${min}" max="${max}" step="${step}" value="${value}" />
    `;
    const input = wrap.querySelector('input');
    const valEl = wrap.querySelector('.fx-param-val');
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      valEl.textContent = fmt(v);
      onChange(v);
    });
    moduleEl.appendChild(wrap);
  }

  updateLiveMeters() {
    if (this.compGrEl && this.selected === 'master') {
      const gr = this.engine.getCompressorReductionDb();
      this.compGrEl.textContent = `${gr.toFixed(1)} dB GR`;
    }
  }
}
