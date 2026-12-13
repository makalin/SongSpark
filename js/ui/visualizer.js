/**
 * Walzer-inspired Isometric "Unknown Pleasures" 3D Ridgeline Spectrum Visualizer
 * + Oscilloscope ("SCOPE") + Harmonic Bar Spectrum ("SPECTRUM") + Stereo OUT dB Meter
 *
 * - Idle mode: Renders the compiled SongSpark score as an isometric pitch/energy landscape
 *   with C2 / C4 / C6 reference markers.
 * - Live mode: Captures real-time Web Audio AnalyserNode FFT curves (log-scaled 40Hz–14kHz)
 *   every ~65ms into a 16-row rolling isometric ridgeline with hidden-line surface fill
 *   and crisp frequency axis labels (63 / 250 / 1k / 4k).
 */

const COLS = 56;
const ROWS = 16;

export class VisualizerUI {
  constructor(engine) {
    this.engine = engine;
    this.wrapEl = document.getElementById('viz-canvas-wrap');
    this.gridCanvas = document.getElementById('viz-grid-canvas');
    this.liveCanvas = document.getElementById('viz-live-canvas');
    this.meterCanvas = document.getElementById('meter-canvas');
    this.meterDbEl = document.getElementById('meter-db');
    this.modePills = Array.from(document.querySelectorAll('.viz-pill'));

    this.mode = 'ridge'; // 'ridge' | 'scope' | 'bars'
    this.score = null;

    // Rolling FFT history for 3D ridge
    this.history = Array.from({ length: ROWS }, () => new Float32Array(COLS));
    this.idleTerrain = Array.from({ length: ROWS }, () => new Float32Array(COLS));
    this.lastRidgeSampleMs = 0;

    // Peak hold for stereo OUT meter
    this.peakL = 0;
    this.peakR = 0;
    this.holdL = 0;
    this.holdR = 0;

    this.fftBuf = new Uint8Array(1024);
    this.timeBuf = new Float32Array(1024);
    this.meterBufL = new Float32Array(512);
    this.meterBufR = new Float32Array(512);

    this.modePills.forEach((pill) => {
      pill.addEventListener('click', () => {
        this.mode = pill.dataset.viz;
        this.modePills.forEach((p) => p.classList.toggle('is-active', p === pill));
        this.drawStaticGrid();
      });
    });

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.wrapEl);
    this.resize();
  }

  resize() {
    const rect = this.wrapEl.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.gridCanvas, this.liveCanvas]) {
      c.width = Math.round(rect.width * dpr);
      c.height = Math.round(rect.height * dpr);
      const ctx = c.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    this.W = rect.width;
    this.H = rect.height;

    // Meter canvas
    const mRect = this.meterCanvas.getBoundingClientRect();
    if (mRect.width > 0 && mRect.height > 0) {
      this.meterCanvas.width = Math.round(mRect.width * dpr);
      this.meterCanvas.height = Math.round(mRect.height * dpr);
      this.meterCanvas.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
      this.mW = mRect.width;
      this.mH = mRect.height;
    }

    this.drawStaticGrid();
  }

  /**
   * Build the idle isometric landscape directly from the compiled score (notes & drum energy)!
   */
  setScore(score) {
    this.score = score;
    for (let r = 0; r < ROWS; r++) this.idleTerrain[r].fill(0);
    if (!score || score.events.length === 0) {
      this.drawStaticGrid();
      return;
    }

    const totalBeats = Math.max(4, score.totalBeats);
    for (const ev of score.events) {
      const row = Math.min(ROWS - 1, Math.floor((ev.timeBeats / totalBeats) * ROWS));
      if (ev.type === 'note') {
        for (const midi of ev.midis) {
          // Map MIDI 28..92 across columns 4..COLS-5
          const col = Math.round(4 + ((Math.max(28, Math.min(92, midi)) - 28) / 64) * (COLS - 9));
          this.addGaussianPeak(this.idleTerrain[row], col, 0.72, 2.3);
        }
      } else {
        const tok = (ev.sample || '').toLowerCase();
        const col = /^(bd|kick|808)$/.test(tok) ? 8 : /^(sd|cp|snare)$/.test(tok) ? 24 : /^(hh|oh|sh)$/.test(tok) ? 44 : 32;
        const amp = /^(bd|kick|808|sd)$/.test(tok) ? 0.85 : 0.45;
        this.addGaussianPeak(this.idleTerrain[row], col, amp, 2.6);
      }
    }

    // Gentle neighbor smoothing for lush ridgelines
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        this.idleTerrain[r][c] = Math.min(1, this.idleTerrain[r][c]);
      }
    }

    this.drawStaticGrid();
  }

  addGaussianPeak(arr, center, amp, sigma) {
    for (let c = Math.max(0, center - 6); c < Math.min(COLS, center + 7); c++) {
      const d = (c - center) / sigma;
      arr[c] = Math.min(1, arr[c] + amp * Math.exp(-0.5 * d * d));
    }
  }

  drawStaticGrid() {
    if (!this.W || !this.H) return;
    const ctx = this.gridCanvas.getContext('2d');
    ctx.clearRect(0, 0, this.W, this.H);
  }

  drawRidgeAxisLabels(ctx, playing) {
    ctx.fillStyle = '#6c6c75';
    ctx.font = '500 9.5px "Geist Mono", "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    const labels = playing ? ['63', '250', '1k', '4k'] : ['C2', 'C4', 'C6'];
    const xs = playing ? [0.17, 0.34, 0.54, 0.74] : [0.22, 0.44, 0.66];
    labels.forEach((lbl, i) => {
      ctx.fillText(lbl, this.W * xs[i], this.H - 5);
    });
  }

  /**
   * 60fps render tick for visualizer + stereo OUT meter.
   */
  tick(playing) {
    if (!this.W || !this.H) return;

    if (this.mode === 'ridge') {
      this.renderRidge(playing);
    } else if (this.mode === 'scope') {
      this.renderScope(playing);
    } else {
      this.renderBars(playing);
    }

    this.renderMeter(playing);
  }

  sampleLiveSpectrumRow() {
    const row = new Float32Array(COLS);
    const analyser = this.engine.analyser;
    if (!analyser) return row;

    if (this.fftBuf.length !== analyser.frequencyBinCount) {
      this.fftBuf = new Uint8Array(analyser.frequencyBinCount);
    }
    analyser.getByteFrequencyData(this.fftBuf);

    const sr = this.engine.ctx?.sampleRate || 44100;
    const nyquist = sr / 2;
    const minF = 38;
    const maxF = 14000;

    for (let c = 0; c < COLS; c++) {
      // Taper outer edges softly like Walzer's Joy Division silhouette
      const edgeNorm = c / (COLS - 1);
      const edgeWindow = Math.sin(edgeNorm * Math.PI);
      const f0 = minF * Math.pow(maxF / minF, c / COLS);
      const f1 = minF * Math.pow(maxF / minF, (c + 1) / COLS);
      const i0 = Math.max(0, Math.floor((f0 / nyquist) * this.fftBuf.length));
      const i1 = Math.min(this.fftBuf.length - 1, Math.max(i0, Math.ceil((f1 / nyquist) * this.fftBuf.length)));

      let peak = 0;
      for (let i = i0; i <= i1; i++) {
        const v = this.fftBuf[i] / 255;
        if (v > peak) peak = v;
      }
      row[c] = Math.pow(peak, 1.35) * (0.25 + 0.75 * Math.pow(edgeWindow, 0.55));
    }
    return row;
  }

  renderRidge(playing) {
    const now = performance.now();
    if (playing && now - this.lastRidgeSampleMs >= 62) {
      this.lastRidgeSampleMs = now;
      this.history.pop();
      this.history.unshift(this.sampleLiveSpectrumRow());
    }

    const ctx = this.liveCanvas.getContext('2d');
    ctx.clearRect(0, 0, this.W, this.H);

    const dataRows = playing ? this.history : this.idleTerrain;
    const breathe = playing ? 1 : 0.92 + 0.08 * Math.sin(now * 0.0016);

    const padX = 24;
    const baseLeftX = padX + this.W * 0.06;
    const spanX = this.W * 0.62;
    const skewX = this.W * 0.24; // isometric horizontal depth shift
    const topY = 30;
    const bottomY = this.H - 22;
    const maxPeakH = Math.min(62, this.H * 0.36);

    // Draw back-to-front so nearer ridges occlude farther ones cleanly
    for (let r = ROWS - 1; r >= 0; r--) {
      const depth = r / (ROWS - 1); // 0 = front, 1 = back
      const rowData = dataRows[r];
      const yBase = bottomY - depth * (bottomY - topY);
      const xShift = depth * skewX;
      const tiltSlope = -0.14; // slight upward isometric diagonal tilt

      ctx.beginPath();
      for (let c = 0; c < COLS; c++) {
        const u = c / (COLS - 1);
        const x = baseLeftX + xShift + u * spanX;
        const yDiag = yBase + (u - 0.5) * spanX * tiltSlope;
        const amp = rowData[c] * breathe;
        const y = yDiag - amp * maxPeakH;
        if (c === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      // Close underneath with tile background color for authentic hidden-line occlusion
      const lastX = baseLeftX + xShift + spanX;
      const firstX = baseLeftX + xShift;
      const lastYDiag = yBase + 0.5 * spanX * tiltSlope;
      const firstYDiag = yBase - 0.5 * spanX * tiltSlope;

      ctx.lineTo(lastX, lastYDiag + 26);
      ctx.lineTo(firstX, firstYDiag + 26);
      ctx.closePath();
      ctx.fillStyle = '#121214';
      ctx.fill();

      // Re-stroke top crest line
      ctx.beginPath();
      for (let c = 0; c < COLS; c++) {
        const u = c / (COLS - 1);
        const x = baseLeftX + xShift + u * spanX;
        const yDiag = yBase + (u - 0.5) * spanX * tiltSlope;
        const amp = rowData[c] * breathe;
        const y = yDiag - amp * maxPeakH;
        if (c === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      const alpha = (1 - depth * 0.72) * (playing ? 0.95 : 0.78);
      if (playing && r === 0) {
        ctx.strokeStyle = `rgba(62, 224, 176, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 1.65;
      } else if (playing && r === 1) {
        ctx.strokeStyle = `rgba(210, 245, 236, ${(alpha * 0.85).toFixed(2)})`;
        ctx.lineWidth = 1.25;
      } else {
        ctx.strokeStyle = `rgba(225, 225, 232, ${(alpha * 0.72).toFixed(2)})`;
        ctx.lineWidth = r < 3 ? 1.15 : 0.95;
      }
      ctx.stroke();
    }

    this.drawRidgeAxisLabels(ctx, playing);
  }

  renderScope(playing) {
    const ctx = this.liveCanvas.getContext('2d');
    ctx.clearRect(0, 0, this.W, this.H);

    // Center zero line
    const midY = this.H / 2 + 6;
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(12, midY);
    ctx.lineTo(this.W - 12, midY);
    ctx.stroke();

    const analyser = this.engine.analyser;
    if (playing && analyser) {
      if (this.timeBuf.length !== analyser.fftSize) {
        this.timeBuf = new Float32Array(analyser.fftSize);
      }
      analyser.getFloatTimeDomainData(this.timeBuf);

      // Zero-crossing trigger for stable oscilloscope lock
      let startIdx = 0;
      for (let i = 1; i < this.timeBuf.length / 2; i++) {
        if (this.timeBuf[i - 1] < 0 && this.timeBuf[i] >= 0) {
          startIdx = i;
          break;
        }
      }

      const span = Math.min(512, this.timeBuf.length - startIdx);
      ctx.beginPath();
      for (let i = 0; i < span; i++) {
        const x = 12 + (i / (span - 1)) * (this.W - 24);
        const y = midY - this.timeBuf[startIdx + i] * (this.H * 0.42);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#3ee0b0';
      ctx.lineWidth = 1.9;
      ctx.shadowColor = 'rgba(62, 224, 176, 0.5)';
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else {
      // Gentle idle sine wave
      const t = performance.now() * 0.002;
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const u = i / 120;
        const x = 12 + u * (this.W - 24);
        const y = midY - Math.sin(u * Math.PI * 4 + t) * Math.sin(u * Math.PI) * 14;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(230,230,231,0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  renderBars(playing) {
    const ctx = this.liveCanvas.getContext('2d');
    ctx.clearRect(0, 0, this.W, this.H);

    const row = playing ? this.sampleLiveSpectrumRow() : this.idleTerrain[0];
    const barCount = 40;
    const usableW = this.W - 24;
    const stepW = usableW / barCount;
    const baseY = this.H - 14;
    const maxH = this.H - 46;

    for (let i = 0; i < barCount; i++) {
      const idx = Math.floor((i / barCount) * COLS);
      const val = row[idx] || 0;
      const h = Math.max(3, val * maxH);
      const x = 12 + i * stepW;
      const grad = ctx.createLinearGradient(0, baseY - h, 0, baseY);
      grad.addColorStop(0, playing ? '#3ee0b0' : '#8a8a94');
      grad.addColorStop(1, playing ? 'rgba(60, 200, 236, 0.25)' : 'rgba(138, 138, 148, 0.16)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, baseY - h, Math.max(2, stepW - 2.5), h);
    }
  }

  renderMeter(playing) {
    if (!this.mW || !this.mH) return;
    const ctx = this.meterCanvas.getContext('2d');
    ctx.clearRect(0, 0, this.mW, this.mH);

    let rmsL = 0;
    let rmsR = 0;
    if (playing && this.engine.analyserL && this.engine.analyserR) {
      this.engine.analyserL.getFloatTimeDomainData(this.meterBufL);
      this.engine.analyserR.getFloatTimeDomainData(this.meterBufR);
      let sL = 0;
      let sR = 0;
      for (let i = 0; i < this.meterBufL.length; i++) {
        sL += this.meterBufL[i] * this.meterBufL[i];
        sR += this.meterBufR[i] * this.meterBufR[i];
      }
      rmsL = Math.sqrt(sL / this.meterBufL.length);
      rmsR = Math.sqrt(sR / this.meterBufR.length);
    }

    this.peakL = Math.max(rmsL * 1.9, this.peakL * 0.86);
    this.peakR = Math.max(rmsR * 1.9, this.peakR * 0.86);
    this.holdL = Math.max(this.peakL, this.holdL * 0.985);
    this.holdR = Math.max(this.peakR, this.holdR * 0.985);

    const segs = 24;
    const segH = (this.mH - (segs - 1) * 2) / segs;
    const barW = (this.mW - 4) / 2;

    const drawCol = (x, level, hold) => {
      const litCount = Math.round(Math.min(1, level) * segs);
      const holdIdx = Math.round(Math.min(1, hold) * segs) - 1;
      for (let s = 0; s < segs; s++) {
        const y = this.mH - (s + 1) * (segH + 2) + 2;
        const frac = s / segs;
        const activeColor = frac > 0.88 ? '#ff5468' : frac > 0.7 ? '#ffaa3c' : '#3ee0b0';
        const isLit = s < litCount || (hold > 0.04 && s === holdIdx);
        ctx.fillStyle = isLit ? activeColor : '#222226';
        ctx.fillRect(x, y, barW, Math.max(1.5, segH));
      }
    };

    drawCol(0, this.peakL, this.holdL);
    drawCol(barW + 4, this.peakR, this.holdR);

    const maxPeak = Math.max(this.peakL, this.peakR);
    if (maxPeak < 0.004) {
      this.meterDbEl.textContent = '-∞ dB';
    } else {
      const db = Math.max(-48, Math.min(3, 20 * Math.log10(maxPeak)));
      this.meterDbEl.textContent = `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
    }
  }
}
