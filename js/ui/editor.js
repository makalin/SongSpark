/**
 * Track-Colored Live Code Editor
 * - Line numbers with track hue indicator dots
 * - Track-colored syntax highlighting + real-time sounding-token glow
 * - Undo/Redo history stack
 * - Click/cursor inspection of `.method(val)` calls to pop up the ParamHoverWidget
 */

import { PARAM_SPECS } from './hover-widget.js';
import { spliceSource } from '../parser/source-edit.js';

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class CodeEditorUI {
  constructor({ onChange, hoverWidget }) {
    this.textarea = document.getElementById('code-textarea');
    this.highlightEl = document.getElementById('editor-highlight');
    this.gutterEl = document.getElementById('editor-gutter');
    this.scrollEl = document.getElementById('editor-scroll');
    this.badgeEl = document.getElementById('compile-badge');
    this.badgeTextEl = document.getElementById('compile-text');
    this.errorBarEl = document.getElementById('editor-error-bar');
    this.statsEl = document.getElementById('editor-stats');
    this.dirtyDotEl = document.getElementById('dirty-dot');
    this.filenameEl = document.getElementById('editor-filename');

    this.onChange = onChange;
    this.hoverWidget = hoverWidget;

    this.code = '';
    this.score = null;
    this.activeSpans = new Map(); // spanKey -> { start, end, color, expiresAt }
    this.highlightRafPending = false;

    // History for Undo/Redo buttons
    this.history = [];
    this.historyIndex = -1;
    this.suppressHistory = false;

    this.bindEvents();
  }

  bindEvents() {
    this.textarea.addEventListener('input', () => {
      this.code = this.textarea.value;
      this.pushHistory(this.code);
      this.dirtyDotEl.classList.add('is-dirty');
      this.syncSize();
      this.onChange(this.code);
    });

    this.textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = this.textarea.selectionStart;
        const end = this.textarea.selectionEnd;
        const next = this.code.slice(0, start) + '  ' + this.code.slice(end);
        this.setCode(next, { notify: true, preserveCursor: start + 2 });
      }
    });

    // Clicking on a `.method(val)` opens the interactive parameter slider tooltip!
    this.textarea.addEventListener('click', (e) => {
      this.inspectAtCursor(e.clientX, e.clientY);
    });

    this.textarea.addEventListener('keyup', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        const rect = this.textarea.getBoundingClientRect();
        this.inspectAtCursor(rect.left + 120, rect.top + 120);
      }
    });
  }

  inspectAtCursor(clientX, clientY) {
    if (!this.score || !this.hoverWidget) return;
    const pos = this.textarea.selectionStart;
    const call = this.score.methodCalls.find((c) => pos >= c.span[0] && pos <= c.span[1]);
    if (!call || !PARAM_SPECS[call.name]) {
      this.hoverWidget.hide();
      return;
    }
    const firstArg = call.args[0] || '';
    const numVal = parseFloat(firstArg);
    if (!Number.isFinite(numVal)) {
      this.hoverWidget.hide();
      return;
    }
    const track = this.score.tracks[call.trackIndex];
    const color = track?.color || '#3ee0b0';
    this.hoverWidget.show(call, numVal, color, {
      left: clientX - 80,
      top: clientY,
      bottom: clientY + 14,
    });
  }

  applyParamWidgetEdit(call, newFirstArg) {
    if (!this.score) return;
    // Locate the first argument span inside `call.argSpan`
    const [argStart, argEnd] = call.argSpan;
    const rawInside = this.code.slice(argStart, argEnd);
    const commaIdx = rawInside.indexOf(',');
    const replaceEnd = commaIdx >= 0 ? argStart + commaIdx : argEnd;
    const nextCode = spliceSource(this.code, argStart, replaceEnd, newFirstArg);
    // Keep call.argSpan updated for smooth continuous dragging
    const delta = newFirstArg.length - (replaceEnd - argStart);
    call.argSpan[1] += delta;
    call.span[1] += delta;
    this.setCode(nextCode, { notify: true, skipHistory: true });
  }

  pushHistory(snapshot) {
    if (this.suppressHistory) return;
    if (this.history[this.historyIndex] === snapshot) return;
    this.history = this.history.slice(0, this.historyIndex + 1);
    this.history.push(snapshot);
    if (this.history.length > 80) this.history.shift();
    this.historyIndex = this.history.length - 1;
  }

  undo() {
    if (this.historyIndex <= 0) return;
    this.historyIndex--;
    this.setCode(this.history[this.historyIndex], { notify: true, skipHistory: true });
  }

  redo() {
    if (this.historyIndex >= this.history.length - 1) return;
    this.historyIndex++;
    this.setCode(this.history[this.historyIndex], { notify: true, skipHistory: true });
  }

  setFilename(name) {
    this.filenameEl.textContent = name;
  }

  setClean() {
    this.dirtyDotEl.classList.remove('is-dirty');
  }

  setCode(code, { notify = false, preserveCursor = null, skipHistory = false } = {}) {
    this.code = String(code ?? '');
    this.textarea.value = this.code;
    if (!skipHistory) this.pushHistory(this.code);
    if (preserveCursor !== null) {
      this.textarea.setSelectionRange(preserveCursor, preserveCursor);
    }
    this.syncSize();
    this.renderHighlight();
    if (notify) this.onChange(this.code);
  }

  insertAtCursor(snippet) {
    const start = this.textarea.selectionStart ?? this.code.length;
    const end = this.textarea.selectionEnd ?? this.code.length;
    const before = this.code.slice(0, start);
    const needSpace = before.length > 0 && !/[\s\n]$/.test(before) && !snippet.startsWith('.');
    const text = (needSpace ? ' ' : '') + snippet;
    const next = before + text + this.code.slice(end);
    this.setCode(next, { notify: true, preserveCursor: start + text.length });
    this.textarea.focus();
  }

  setScore(score, status = 'ok') {
    this.score = score;
    this.renderHighlight();
    this.renderGutter();
    this.syncSize();

    // Update badge & footer stats
    this.badgeEl.classList.remove('is-ok', 'is-queued', 'is-error');
    if (score.errors && score.errors.length > 0) {
      this.badgeEl.classList.add('is-error');
      this.badgeTextEl.textContent = `ERR L${score.errors[0].line}`;
      this.errorBarEl.textContent = score.errors.map((e) => e.message).join(' · ');
      this.errorBarEl.classList.remove('hidden');
    } else if (status === 'queued') {
      this.badgeEl.classList.add('is-queued');
      this.badgeTextEl.textContent = 'QUEUED';
      this.errorBarEl.classList.add('hidden');
    } else {
      this.badgeEl.classList.add('is-ok');
      this.badgeTextEl.textContent = 'COMPILES';
      this.errorBarEl.classList.add('hidden');
    }

    const trCount = score.tracks.length;
    const evCount = score.events.length;
    this.statsEl.textContent = `${trCount} track${trCount === 1 ? '' : 's'} · ${evCount} events · click .fx() to tweak`;
  }

  syncSize() {
    const lines = Math.max(12, this.code.split('\n').length + 2);
    const lh = 22;
    const height = lines * lh;
    this.textarea.style.height = `${height}px`;
    this.highlightEl.style.minHeight = `${height}px`;
  }

  renderGutter() {
    const lines = this.code.split('\n');
    const html = [];
    for (let i = 0; i < lines.length; i++) {
      const trIdx = this.score?.lineTrackMap?.get(i);
      const color = trIdx !== undefined ? this.score.tracks[trIdx]?.color : null;
      const dot = color ? `<span class="gutter-dot" style="background:${color}"></span>` : '';
      html.push(`<div class="gutter-line">${dot}<span>${i + 1}</span></div>`);
    }
    this.gutterEl.innerHTML = html.join('');
  }

  /**
   * Flash a sounding token in the editor synchronized to playback.
   */
  triggerSoundingSpan(span, color, durationMs = 140) {
    if (!span) return;
    const key = `${span[0]}:${span[1]}`;
    this.activeSpans.set(key, {
      start: span[0],
      end: span[1],
      color,
      expiresAt: performance.now() + durationMs,
    });
    this.scheduleHighlightRender();
  }

  clearSoundingHighlights() {
    this.activeSpans.clear();
    this.renderHighlight();
  }

  scheduleHighlightRender() {
    if (this.highlightRafPending) return;
    this.highlightRafPending = true;
    requestAnimationFrame(() => {
      this.highlightRafPending = false;
      const now = performance.now();
      for (const [k, v] of this.activeSpans) {
        if (v.expiresAt <= now) this.activeSpans.delete(k);
      }
      this.renderHighlight();
      if (this.activeSpans.size > 0) {
        setTimeout(() => this.scheduleHighlightRender(), 60);
      }
    });
  }

  /**
   * Track-colored syntax highlighting with sounding-note pill overlay.
   */
  renderHighlight() {
    const lines = this.code.split('\n');
    const now = performance.now();
    const liveSpans = [];
    for (const v of this.activeSpans.values()) {
      if (v.expiresAt > now) liveSpans.push(v);
    }

    let offset = 0;
    const outLines = [];

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      const lineStart = offset;
      offset += line.length + 1;

      const trIdx = this.score?.lineTrackMap?.get(lineIdx);
      const trackColor = trIdx !== undefined ? this.score.tracks[trIdx]?.color : null;

      outLines.push(this.highlightLine(line, lineStart, trackColor, liveSpans));
    }

    // Trailing newline keeps pre height aligned with textarea
    this.highlightEl.innerHTML = outLines.join('\n') + '\n';
  }

  highlightLine(line, lineStart, trackColor, liveSpans) {
    if (!line) return '';

    // Find comment start
    let commentIdx = line.length;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '/' && line[i + 1] === '/') {
        commentIdx = i;
        break;
      }
      if (line[i] === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
        commentIdx = i;
        break;
      }
    }

    const codePart = line.slice(0, commentIdx);
    const commentPart = line.slice(commentIdx);
    const trimmed = codePart.trim();

    let html = '';
    if (trimmed.startsWith('@') && /^@(bpm|bars|swing|title|composer|description|reverb|scale|key)\b/i.test(trimmed)) {
      html = `<span class="tok-directive">${escapeHtml(codePart)}</span>`;
    } else {
      html = this.tokenizeCodeLine(codePart, lineStart, trackColor, liveSpans);
    }

    if (commentPart) {
      html += `<span class="tok-comment">${escapeHtml(commentPart)}</span>`;
    }
    return html;
  }

  tokenizeCodeLine(codePart, lineStart, trackColor, liveSpans) {
    // Split into meaningful spans: track label, @div, .method(args), pattern tokens, whitespace
    const parts = [];
    let i = 0;
    const len = codePart.length;

    while (i < len) {
      // Whitespace
      if (/\s/.test(codePart[i])) {
        const s = i;
        while (i < len && /\s/.test(codePart[i])) i++;
        parts.push(escapeHtml(codePart.slice(s, i)));
        continue;
      }

      // Chained `.method(args)`
      if (codePart[i] === '.' && /[a-zA-Z_]/.test(codePart[i + 1] || '')) {
        const m = /^\.([a-zA-Z_][a-zA-Z0-9_]*)(\(([^)]*)\))?/.exec(codePart.slice(i));
        if (m) {
          const methodName = m[1];
          const args = m[3];
          let frag = `<span class="tok-punct">.</span><span class="tok-method">${escapeHtml(methodName)}</span>`;
          if (m[2] !== undefined) {
            const coloredArgs = escapeHtml(args).replace(
              /(-?\d+(?:\.\d+)?(?:\/\d+)?)/g,
              '<span class="tok-num">$1</span>'
            );
            frag += `<span class="tok-punct">(</span><span class="tok-str">${coloredArgs}</span><span class="tok-punct">)</span>`;
          }
          parts.push(frag);
          i += m[0].length;
          continue;
        }
      }

      // Track label `name:` at start of code
      if (i === codePart.search(/\S/)) {
        const nm = /^([a-zA-Z_][a-zA-Z0-9_-]*)(:)/.exec(codePart.slice(i));
        if (nm) {
          const style = trackColor ? ` style="color:${trackColor}"` : '';
          parts.push(`<span class="tok-track"${style}>${escapeHtml(nm[1])}</span><span class="tok-punct">:</span>`);
          i += nm[0].length;
          continue;
        }
      }

      // Division `@16`
      if (codePart[i] === '@' && /\d/.test(codePart[i + 1] || '')) {
        const dm = /^@\d+/.exec(codePart.slice(i));
        if (dm) {
          parts.push(`<span class="tok-div">${escapeHtml(dm[0])}</span>`);
          i += dm[0].length;
          continue;
        }
      }

      // Pattern token
      const s = i;
      let bracketDepth = 0;
      while (i < len) {
        const ch = codePart[i];
        if (ch === '[') bracketDepth++;
        else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
        else if (ch === '.' && /[a-zA-Z_]/.test(codePart[i + 1] || '') && bracketDepth === 0) break;
        else if (/\s/.test(ch) && bracketDepth === 0) break;
        i++;
      }

      const rawTok = codePart.slice(s, i);
      const absStart = lineStart + s;
      const absEnd = lineStart + i;

      // Check if this token overlaps any currently sounding span
      const sounding = liveSpans.find((sp) => sp.start < absEnd && sp.end > absStart);
      if (sounding) {
        parts.push(
          `<span class="tok-sounding" style="--tok-bg:${sounding.color}55">${escapeHtml(rawTok)}</span>`
        );
      } else if (rawTok === '~' || rawTok === '-' || rawTok === '.') {
        parts.push(`<span class="tok-rest">${escapeHtml(rawTok)}</span>`);
      } else if (trackColor) {
        parts.push(`<span style="color:${trackColor}">${escapeHtml(rawTok)}</span>`);
      } else {
        parts.push(escapeHtml(rawTok));
      }
    }

    return parts.join('');
  }
}
