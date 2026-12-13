/**
 * Samples & Tactile Velocity Drum Pads UI
 * - Built-in studio banks (./samples/Drums, 808, FX) + .jsamp file/URL loader + local WAV upload
 * - Draws mini SVG waveforms directly from decoded AudioBuffers
 * - Click pad to audition, click + to insert sample token at cursor in code editor
 */

import { BUILTIN_BANKS } from '../audio/engine.js';
import { getTrackColor } from '../parser/theory.js';

const DEFAULT_TOKENS = ['bd', 'sd', 'hh', 'oh', 'cp', 'rim', 'sh', 'perc', 'tom', '808', 'cr', 'rd'];

function buildWaveformSvg(audioBuffer, color) {
  const W = 100;
  const H = 26;
  const mid = H / 2;
  if (!audioBuffer) {
    // Clean stylized synth drum transient icon
    return `<svg class="pad-wave" viewBox="0 0 ${W} ${H}"><path d="M2 ${mid} Q14 2 24 ${mid} T56 ${mid} L98 ${mid}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round"/></svg>`;
  }
  const data = audioBuffer.getChannelData(0);
  const bars = 28;
  const step = Math.max(1, Math.floor(data.length / bars));
  const rects = [];
  for (let i = 0; i < bars; i++) {
    let peak = 0;
    const start = i * step;
    for (let j = 0; j < step && start + j < data.length; j += Math.max(1, Math.floor(step / 12))) {
      const v = Math.abs(data[start + j]);
      if (v > peak) peak = v;
    }
    const h = Math.max(2, peak * (H - 4));
    const x = (i / bars) * W;
    rects.push(`<rect x="${x.toFixed(1)}" y="${(mid - h / 2).toFixed(1)}" width="2.4" height="${h.toFixed(1)}" rx="1" fill="${color}"/>`);
  }
  return `<svg class="pad-wave" viewBox="0 0 ${W} ${H}">${rects.join('')}</svg>`;
}

export class SamplesUI {
  constructor({ engine, onInsertToken, onToast }) {
    this.engine = engine;
    this.onInsertToken = onInsertToken;
    this.onToast = onToast;

    this.packSelect = document.getElementById('pack-select');
    this.statusBar = document.getElementById('samples-status-bar');
    this.padsGrid = document.getElementById('pads-grid');
    this.jsampBtn = document.getElementById('load-jsamp-btn');
    this.jsampInput = document.getElementById('jsamp-file-input');
    this.wavBtn = document.getElementById('upload-wav-btn');
    this.wavInput = document.getElementById('wav-file-input');
    this.urlInput = document.getElementById('pack-url-input');
    this.urlBtn = document.getElementById('load-pack-url-btn');

    this.padEls = new Map();
    this.bindEvents();
    this.render();
  }

  bindEvents() {
    this.packSelect.addEventListener('change', async () => {
      const name = this.packSelect.value;
      const isBuiltin = BUILTIN_BANKS.some((b) => b.name === name);
      if (isBuiltin) {
        await this.engine.loadBuiltinBank(name);
      } else {
        this.engine.activeBank = name;
        this.render();
      }
      this.onToast?.(`Active bank: ${name}`);
    });

    this.jsampBtn.addEventListener('click', () => this.jsampInput.click());
    this.jsampInput.addEventListener('change', async () => {
      const file = this.jsampInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const obj = JSON.parse(text);
        const name = await this.engine.loadJsampPack(obj);
        this.onToast?.(`Loaded pack "${name}"`);
      } catch {
        this.onToast?.('Invalid .jsamp file');
      }
      this.jsampInput.value = '';
    });

    this.wavBtn.addEventListener('click', () => this.wavInput.click());
    this.wavInput.addEventListener('change', async () => {
      if (!this.wavInput.files?.length) return;
      const added = await this.engine.addUploadedFiles(this.wavInput.files);
      this.onToast?.(added.length ? `Added ${added.length} sample(s): ${added.join(', ')}` : 'Could not decode audio files');
      this.wavInput.value = '';
    });

    this.urlBtn.addEventListener('click', async () => {
      const url = this.urlInput.value.trim();
      if (!url) return;
      try {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error('HTTP error');
        const obj = await resp.json();
        const baseFallback = url.slice(0, url.lastIndexOf('/') + 1) || './samples/';
        const name = await this.engine.loadJsampPack(obj, baseFallback);
        this.onToast?.(`Loaded remote pack "${name}"`);
      } catch {
        this.onToast?.('Could not fetch pack URL');
      }
    });
  }

  render() {
    // Bank selector
    const bankNames = this.engine.getAllBankNames();
    this.packSelect.innerHTML = bankNames
      .map((n) => `<option value="${n}" ${n === this.engine.activeBank ? 'selected' : ''}>${n}</option>`)
      .join('');

    const activeSamples = this.engine.getActiveBankSamples();
    const meta = this.engine.bankMeta.get(this.engine.activeBank);

    if (this.engine.loadingBank) {
      this.statusBar.textContent = `Loading "${this.engine.activeBank}" samples… (procedural drums active in meantime)`;
    } else {
      const loadedCount = activeSamples.size;
      this.statusBar.textContent = `${this.engine.activeBank} · ${loadedCount} WAV loaded${meta?.description ? ' · ' + meta.description : ''}`;
    }

    // Merge loaded sample tokens with standard drum tokens
    const builtinDef = BUILTIN_BANKS.find((b) => b.name === this.engine.activeBank);
    const tokenSet = new Set([
      ...(builtinDef ? Object.keys(builtinDef.samples) : []),
      ...activeSamples.keys(),
    ]);
    if (tokenSet.size === 0) {
      for (const t of DEFAULT_TOKENS) tokenSet.add(t);
    }

    const tokens = Array.from(tokenSet);
    this.padsGrid.innerHTML = '';
    this.padEls.clear();

    tokens.forEach((token, idx) => {
      const color = getTrackColor(idx);
      const buf = activeSamples.get(token);
      const pad = document.createElement('div');
      pad.className = 'drum-pad';
      pad.style.setProperty('--pad-color', color);
      pad.setAttribute('role', 'button');
      pad.tabIndex = 0;
      pad.title = `Click to audition "${token}"`;

      pad.innerHTML = `
        <div class="pad-top">
          <span class="pad-token">${token}</span>
          <button type="button" class="pad-insert" title="Insert '${token}' into editor">+</button>
        </div>
        ${buildWaveformSvg(buf, color)}
        <span class="pad-sub">${buf ? `${(buf.duration * 1000).toFixed(0)} ms WAV` : 'Analog Synth'}</span>
      `;

      const triggerPad = () => {
        this.engine.previewSample(token);
        this.flashPad(token);
      };

      pad.addEventListener('click', (e) => {
        if (e.target.closest('.pad-insert')) return;
        triggerPad();
      });

      pad.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerPad();
        }
      });

      pad.querySelector('.pad-insert').addEventListener('click', (e) => {
        e.stopPropagation();
        this.onInsertToken?.(token);
        this.flashPad(token);
      });

      this.padsGrid.appendChild(pad);
      this.padEls.set(token, pad);
    });
  }

  flashPad(token) {
    const pad = this.padEls.get(token);
    if (!pad) return;
    pad.classList.add('is-hit');
    clearTimeout(pad._hitTimer);
    pad._hitTimer = setTimeout(() => pad.classList.remove('is-hit'), 110);
  }
}
