/**
 * Walzer-inspired Multi-Track Arrangement & Stem Waveform Timeline
 * - Top bar ruler (click bar to seek)
 * - Per-track header: track number, color-coded name (click to open FX), Mute/Solo,
 *   intensity gate badge (click to cycle), flashing activity LED, perceptual quadratic gain fader
 * - Per-track Canvas stem waveform / event envelope visualization
 * - Live Intensity dimming & smooth 60fps playhead sweep
 */

export class TimelineUI {
  constructor({ engine, onSelectTrackFx, onTrackGainCommit, onTrackGateCycle, onBarSeek }) {
    this.engine = engine;
    this.rulerEl = document.getElementById('timeline-ruler');
    this.lanesEl = document.getElementById('timeline-lanes');
    this.playheadEl = document.getElementById('timeline-playhead');

    this.onSelectTrackFx = onSelectTrackFx;
    this.onTrackGainCommit = onTrackGainCommit;
    this.onTrackGateCycle = onTrackGateCycle;
    this.onBarSeek = onBarSeek;

    this.score = null;
    this.laneRefs = new Map(); // trackIndex -> { el, led, canvas, gainSlider, gainNum }
    this.barEls = [];
    this.lastActiveBar = -1;
  }

  /**
   * Perceptual quadratic mapping (Walzer-style): slider 0..100 -> gain 0..2.0
   */
  sliderToGain(pos) {
    const t = Math.max(0, Math.min(1, pos / 100));
    return 2 * t * t;
  }

  gainToSlider(gain) {
    const g = Math.max(0, Math.min(2, gain));
    return Math.round(Math.sqrt(g / 2) * 100);
  }

  render(score) {
    this.score = score;
    this.laneRefs.clear();
    this.barEls = [];

    const bars = score?.bars || 4;

    // 1) Render bar ruler
    this.rulerEl.innerHTML = '';
    for (let b = 1; b <= bars; b++) {
      const el = document.createElement('div');
      el.className = 'ruler-bar';
      el.textContent = String(b);
      el.title = `Jump to Bar ${b}`;
      el.addEventListener('click', () => this.onBarSeek?.(b - 1));
      this.rulerEl.appendChild(el);
      this.barEls.push(el);
    }

    // 2) Render track lanes
    this.lanesEl.innerHTML = '';
    if (!score || score.tracks.length === 0) {
      this.lanesEl.innerHTML = `<div style="padding:26px;color:var(--dim);font-family:var(--mono);font-size:12px;">Write a pattern in the editor or open Compositions (O) to populate tracks.</div>`;
      return;
    }

    for (const track of score.tracks) {
      const fx = this.engine.getEffectiveTrackFx(track);
      const ov = this.engine.getTrackOverride(track.index);
      const effGain = fx.gain * ov.gainScale;
      const isGated = this.engine.intensity < (fx.minIntensity || 0);
      const isMuted = ov.muted;

      const lane = document.createElement('div');
      lane.className = 'track-lane';
      lane.style.setProperty('--lane-color', track.color);
      if (isGated) lane.classList.add('is-gated');
      if (isMuted) lane.classList.add('is-muted');

      const numStr = String(track.index + 1).padStart(2, '0');
      const gateHtml =
        fx.minIntensity > 0
          ? `<button type="button" class="lane-gate" title="Intensity threshold (click to adjust)">≥${fx.minIntensity}</button>`
          : `<button type="button" class="lane-gate" title="Set intensity gate" style="opacity:0.45">ALL</button>`;

      lane.innerHTML = `
        <div class="lane-head">
          <div class="lane-top">
            <div class="lane-id">
              <span class="lane-num">${numStr}</span>
              <span class="lane-name" title="Click to open ${track.name} in FX Rack">${track.name}</span>
            </div>
            <div class="lane-badges">
              <span class="lane-led"></span>
              ${gateHtml}
              <button type="button" class="lane-ms-btn ${ov.muted ? 'is-mute' : ''}" data-act="mute" title="Mute track">M</button>
              <button type="button" class="lane-ms-btn ${ov.solo ? 'is-solo' : ''}" data-act="solo" title="Solo track">S</button>
            </div>
          </div>
          <div class="lane-gain-row">
            <input type="range" class="lane-gain-slider" min="0" max="100" value="${this.gainToSlider(effGain)}" title="Track gain (double-click to reset)" />
            <span class="lane-gain-num">${effGain.toFixed(2)}</span>
          </div>
        </div>
        <div class="lane-roll-wrap">
          <canvas class="lane-canvas"></canvas>
        </div>
      `;

      const led = lane.querySelector('.lane-led');
      const nameEl = lane.querySelector('.lane-name');
      const gateBtn = lane.querySelector('.lane-gate');
      const muteBtn = lane.querySelector('[data-act="mute"]');
      const soloBtn = lane.querySelector('[data-act="solo"]');
      const gainSlider = lane.querySelector('.lane-gain-slider');
      const gainNum = lane.querySelector('.lane-gain-num');
      const canvas = lane.querySelector('.lane-canvas');

      nameEl.addEventListener('click', () => this.onSelectTrackFx?.(track.index));

      gateBtn.addEventListener('click', () => {
        const steps = [0, 25, 40, 55, 70, 85];
        const cur = fx.minIntensity || 0;
        const next = steps[(steps.indexOf(cur) + 1) % steps.length];
        this.onTrackGateCycle?.(track, next);
      });

      muteBtn.addEventListener('click', () => {
        const cur = this.engine.getTrackOverride(track.index);
        this.engine.setTrackOverride(track.index, { muted: !cur.muted });
        this.refreshVisibilityState();
      });

      soloBtn.addEventListener('click', () => {
        const cur = this.engine.getTrackOverride(track.index);
        this.engine.setTrackOverride(track.index, { solo: !cur.solo });
        this.refreshVisibilityState();
      });

      gainSlider.addEventListener('input', () => {
        const g = this.sliderToGain(Number(gainSlider.value));
        gainNum.textContent = g.toFixed(2);
        const baseGain = Math.max(0.01, track.fx.gain || 0.85);
        this.engine.setTrackOverride(track.index, { gainScale: g / baseGain });
      });

      gainSlider.addEventListener('change', () => {
        const g = this.sliderToGain(Number(gainSlider.value));
        this.onTrackGainCommit?.(track, g);
      });

      gainSlider.addEventListener('dblclick', () => {
        const resetGain = 0.85;
        gainSlider.value = String(this.gainToSlider(resetGain));
        gainNum.textContent = resetGain.toFixed(2);
        this.engine.setTrackOverride(track.index, { gainScale: resetGain / Math.max(0.01, track.fx.gain || 0.85) });
        this.onTrackGainCommit?.(track, resetGain);
      });

      // Clicking canvas seeks to that bar OR auditions track
      canvas.addEventListener('click', (e) => {
        const rect = canvas.getBoundingClientRect();
        const frac = (e.clientX - rect.left) / Math.max(1, rect.width);
        const targetBar = Math.floor(frac * bars);
        if (this.engine.isPlaying) {
          this.onBarSeek?.(targetBar);
        } else {
          // Audition first sample or note of track
          const firstEv = track.events[0];
          if (firstEv && firstEv.type === 'sample') {
            this.engine.previewSample(firstEv.sample);
            this.flashTrackLed(track.index, 140);
          } else {
            this.onSelectTrackFx?.(track.index);
          }
        }
      });

      this.lanesEl.appendChild(lane);
      this.laneRefs.set(track.index, { el: lane, led, canvas, gainSlider, gainNum, muteBtn, soloBtn, track });
    }

    // Draw all stem waveforms on next animation frame once layout widths exist
    requestAnimationFrame(() => this.drawAllWaveforms());
  }

  refreshVisibilityState() {
    if (!this.score) return;
    const anySolo = Array.from(this.engine.trackOverrides.values()).some((o) => o.solo);
    for (const [idx, ref] of this.laneRefs) {
      const fx = this.engine.getEffectiveTrackFx(ref.track);
      const ov = this.engine.getTrackOverride(idx);
      const gated = this.engine.intensity < (fx.minIntensity || 0);
      const muted = ov.muted || (anySolo && !ov.solo);
      ref.el.classList.toggle('is-gated', gated);
      ref.el.classList.toggle('is-muted', muted);
      ref.muteBtn.classList.toggle('is-mute', ov.muted);
      ref.soloBtn.classList.toggle('is-solo', ov.solo);
    }
  }

  flashTrackLed(trackIndex, durationMs = 130) {
    const ref = this.laneRefs.get(trackIndex);
    if (!ref) return;
    ref.led.classList.add('is-lit');
    clearTimeout(ref.ledTimer);
    ref.ledTimer = setTimeout(() => ref.led.classList.remove('is-lit'), durationMs);
  }

  /**
   * Draw Walzer-inspired stem waveforms for every track across the arrangement bars.
   */
  drawAllWaveforms() {
    if (!this.score) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const totalBeats = Math.max(4, this.score.totalBeats);
    const bars = this.score.bars;

    for (const [, ref] of this.laneRefs) {
      const { canvas, track } = ref;
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) continue;

      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);

      const W = rect.width;
      const H = rect.height;
      const midY = H / 2;

      ctx.clearRect(0, 0, W, H);

      // Subtle dark track clip background
      ctx.fillStyle = '#121214';
      ctx.fillRect(0, 0, W, H);

      // Vertical bar gridlines
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1;
      for (let b = 1; b < bars; b++) {
        const x = (b / bars) * W;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }

      // Highlight `.during(start..end)` active region
      const startFrac = (track.fx.duringStart - 1) / bars;
      const endFrac = (track.fx.duringEnd || bars) / bars;
      ctx.fillStyle = `${track.color}14`;
      ctx.fillRect(startFrac * W, 2, (endFrac - startFrac) * W, H - 4);

      // Synthesize a clean envelope-based stem waveform across columns (Walzer aesthetic!)
      const cols = Math.min(260, Math.max(96, Math.floor(W / 2.2)));
      const peaks = new Float32Array(cols);
      const fx = this.engine.getEffectiveTrackFx(track);
      const isSustained = track.isSynth && ['pad', 'sub', 'supersaw', 'fm'].includes(fx.sound);

      for (const ev of track.events) {
        if (ev.bar < track.fx.duringStart || ev.bar > (track.fx.duringEnd || bars)) continue;
        const startCol = Math.floor((ev.timeBeats / totalBeats) * cols);
        const durCols = Math.max(
          2,
          Math.ceil(((ev.durationBeats * (isSustained ? 1.15 : 0.72)) / totalBeats) * cols)
        );
        const baseAmp = ev.type === 'note' ? 0.72 : /^(bd|kick|808|sd|cp)$/i.test(ev.sample) ? 0.92 : 0.56;

        for (let k = 0; k < durCols && startCol + k < cols; k++) {
          const t = k / durCols;
          const env = isSustained
            ? Math.sin(Math.min(1, t * 4) * (Math.PI / 2)) * (0.72 + 0.28 * (1 - t))
            : Math.exp(-t * 3.1);
          // Micro-modulation gives authentic organic audio-stem texture
          const micro = 0.78 + 0.22 * Math.abs(Math.sin((startCol + k) * 1.9 + track.index * 3.1));
          const val = baseAmp * env * micro;
          if (val > peaks[startCol + k]) peaks[startCol + k] = val;
        }
      }

      // Draw center baseline
      ctx.strokeStyle = `${track.color}30`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(W, midY);
      ctx.stroke();

      // Draw symmetric stem waveform bars
      const colW = W / cols;
      ctx.fillStyle = track.color;
      for (let i = 0; i < cols; i++) {
        const amp = peaks[i];
        if (amp < 0.02) continue;
        const barH = Math.max(2, amp * (H - 8));
        ctx.fillRect(i * colW, midY - barH / 2, Math.max(1.2, colW - 0.5), barH);
      }
    }
  }

  /**
   * Update smooth playhead line & active bar highlight on 60fps animation tick.
   */
  updatePlayhead(pos) {
    if (!this.score) return;
    const rollWidth = this.rulerEl.getBoundingClientRect().width;
    if (rollWidth > 0) {
      const px = pos.loopProgress * rollWidth;
      this.playheadEl.style.transform = `translateX(${px.toFixed(1)}px)`;
    }

    if (pos.bar !== this.lastActiveBar) {
      this.lastActiveBar = pos.bar;
      this.barEls.forEach((el, idx) => {
        el.classList.toggle('is-current', idx + 1 === pos.bar && this.engine.isPlaying);
      });
    }
  }
}
