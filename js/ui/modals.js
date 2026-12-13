/**
 * Modals Controller:
 * - Compositions & Syntax Reference Modal (Showcase + Classic .jsong songs + Classic Presets)
 * - Song Details & Credits Modal
 */

import {
  SHOWCASE_COMPOSITIONS,
  SYNTAX_REFERENCE,
  fetchClassicExamples,
  fetchClassicPresets,
  fetchClassicSong,
} from '../songs/compositions.js';
import { TRACK_COLORS } from '../parser/theory.js';

export class ModalsUI {
  constructor({ onLoadComposition, onInsertSyntax, onMetaChange, onToast }) {
    this.compModal = document.getElementById('compositions-modal');
    this.infoModal = document.getElementById('info-modal');
    this.compListEl = document.getElementById('compositions-list');
    this.syntaxGroupsEl = document.getElementById('syntax-groups');

    this.metaTitle = document.getElementById('meta-title');
    this.metaComposer = document.getElementById('meta-composer');
    this.metaLink = document.getElementById('meta-link');
    this.metaDesc = document.getElementById('meta-description');

    this.onLoadComposition = onLoadComposition;
    this.onInsertSyntax = onInsertSyntax;
    this.onMetaChange = onMetaChange;
    this.onToast = onToast;

    this.currentLibTab = 'showcase';
    this.currentSongId = SHOWCASE_COMPOSITIONS[0].id;
    this.classicExamples = null;
    this.classicPresets = null;

    this.bindEvents();
    this.renderSyntaxReference();
    this.renderCompositionsList();
  }

  bindEvents() {
    // Modal close buttons & backdrop click
    for (const modal of [this.compModal, this.infoModal]) {
      modal.querySelectorAll('[data-close-modal]').forEach((btn) => {
        btn.addEventListener('click', () => modal.close());
      });
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.close();
      });
    }

    // Library tabs inside Compositions modal
    this.compModal.querySelectorAll('[data-lib]').forEach((tab) => {
      tab.addEventListener('click', async () => {
        this.currentLibTab = tab.dataset.lib;
        this.compModal.querySelectorAll('[data-lib]').forEach((t) => t.classList.toggle('is-active', t === tab));
        await this.renderCompositionsList();
      });
    });

    // Metadata inputs
    for (const input of [this.metaTitle, this.metaComposer, this.metaLink, this.metaDesc]) {
      input.addEventListener('input', () => {
        this.onMetaChange?.(this.getMetadata());
      });
    }
  }

  openCompositions() {
    this.renderCompositionsList();
    if (!this.compModal.open) this.compModal.showModal();
  }

  openInfo() {
    if (!this.infoModal.open) this.infoModal.showModal();
  }

  closeAll() {
    if (this.compModal.open) this.compModal.close();
    if (this.infoModal.open) this.infoModal.close();
    const pop = document.getElementById('shortcuts-popover');
    if (pop) pop.open = false;
  }

  setCurrentSongId(id) {
    this.currentSongId = id;
  }

  setMetadata({ title = '', composer = '', link = '', description = '' }) {
    this.metaTitle.value = title || '';
    this.metaComposer.value = composer || '';
    this.metaLink.value = link || '';
    this.metaDesc.value = description || '';
  }

  getMetadata() {
    return {
      title: this.metaTitle.value.trim(),
      composer: this.metaComposer.value.trim(),
      link: this.metaLink.value.trim(),
      description: this.metaDesc.value.trim(),
    };
  }

  renderSyntaxReference() {
    this.syntaxGroupsEl.innerHTML = '';
    for (const group of SYNTAX_REFERENCE) {
      const section = document.createElement('div');
      section.innerHTML = `<div class="syntax-group-title">${group.group}</div>`;
      for (const item of group.items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'syntax-item';
        btn.title = 'Click to insert snippet into editor';
        const safeCode = item.code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        btn.innerHTML = `<code class="syntax-code">${safeCode}</code><span class="syntax-help">${item.help}</span>`;
        btn.addEventListener('click', () => {
          this.onInsertSyntax?.(item.code);
          this.compModal.close();
          this.onToast?.(`Inserted ${item.code}`);
        });
        section.appendChild(btn);
      }
      this.syntaxGroupsEl.appendChild(section);
    }
  }

  async renderCompositionsList() {
    this.compListEl.innerHTML = '';

    if (this.currentLibTab === 'showcase') {
      for (const comp of SHOWCASE_COMPOSITIONS) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `comp-card ${comp.id === this.currentSongId ? 'is-current' : ''}`;
        const swatches = TRACK_COLORS.slice(0, 6)
          .map((c) => `<span class="comp-swatch" style="background:${c}"></span>`)
          .join('');
        card.innerHTML = `
          <div class="comp-card-top">
            <span class="comp-title">${comp.title}</span>
            <div class="comp-tags">
              <span class="comp-tag">${comp.genre}</span>
              <span class="comp-tag">${comp.bpm} BPM</span>
            </div>
          </div>
          <div class="comp-desc">${comp.description}</div>
          <div class="comp-swatches">${swatches}</div>
        `;
        card.addEventListener('click', () => {
          this.currentSongId = comp.id;
          this.onLoadComposition?.(comp);
          this.compModal.close();
        });
        this.compListEl.appendChild(card);
      }
      return;
    }

    if (this.currentLibTab === 'examples') {
      if (!this.classicExamples) {
        this.compListEl.innerHTML = `<div class="dim-note" style="padding:14px;">Loading classic SongSpark .jsong files…</div>`;
        this.classicExamples = await fetchClassicExamples();
      }
      this.compListEl.innerHTML = '';
      if (this.classicExamples.length === 0) {
        this.compListEl.innerHTML = `<div class="dim-note" style="padding:14px;">No classic .jsong files found in ./examples/</div>`;
        return;
      }
      for (const item of this.classicExamples) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `comp-card ${item.id === this.currentSongId ? 'is-current' : ''}`;
        card.innerHTML = `
          <div class="comp-card-top">
            <span class="comp-title">${item.title}</span>
            <span class="comp-tag">.jsong</span>
          </div>
          <div class="comp-desc">Classic SongSpark example (${item.file})</div>
        `;
        card.addEventListener('click', async () => {
          try {
            const data = await fetchClassicSong(item.file);
            this.currentSongId = item.id;
            this.onLoadComposition?.({
              id: item.id,
              title: data.title || item.title,
              bpm: data.bpm || 120,
              composer: data.composer || 'SongSpark',
              description: data.description || '',
              link: data.link || '',
              code: data.code || '',
            });
            this.compModal.close();
          } catch {
            this.onToast?.(`Failed to load ${item.file}`);
          }
        });
        this.compListEl.appendChild(card);
      }
      return;
    }

    if (this.currentLibTab === 'presets') {
      if (!this.classicPresets) {
        this.compListEl.innerHTML = `<div class="dim-note" style="padding:14px;">Loading presets…</div>`;
        this.classicPresets = await fetchClassicPresets();
      }
      this.compListEl.innerHTML = '';
      for (const preset of this.classicPresets) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'comp-card';
        card.innerHTML = `
          <div class="comp-card-top">
            <span class="comp-title">${preset.name}</span>
            <span class="comp-tag">PRESET</span>
          </div>
          <div class="comp-desc" style="font-family:var(--mono);font-size:11px;">${preset.code}</div>
        `;
        card.addEventListener('click', () => {
          this.currentSongId = `preset-${preset.name}`;
          this.onLoadComposition?.({
            id: this.currentSongId,
            title: preset.name,
            bpm: 120,
            composer: 'SongSpark Preset',
            description: 'Classic drum pattern preset',
            code: `// ${preset.name}\n@title ${preset.name}\n@bpm 120\n\ndrums: @16 ${preset.code}\n       .drive(0.14).reverb(0.15)`,
          });
          this.compModal.close();
        });
        this.compListEl.appendChild(card);
      }
    }
  }
}
