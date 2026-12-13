/**
 * Walzer-inspired Floating Parameter Inspector Tooltip
 * Displays a miniature live SVG DSP curve and interactive slider when inspecting
 * any numeric `.method(val)` call inside the code editor, rewriting code live.
 */

export const PARAM_SPECS = {
  lpf: { min: 80, max: 16000, step: 20, unit: 'Hz', desc: 'Resonant low-pass cutoff frequency', log: true, graph: 'lpf' },
  cutoff: { min: 80, max: 16000, step: 20, unit: 'Hz', desc: 'Resonant low-pass cutoff frequency', log: true, graph: 'lpf' },
  hpf: { min: 20, max: 8000, step: 10, unit: 'Hz', desc: 'High-pass filter cutoff frequency', log: true, graph: 'hpf' },
  bpf: { min: 100, max: 10000, step: 20, unit: 'Hz', desc: 'Band-pass center frequency', log: true, graph: 'bpf' },
  q: { min: 0.4, max: 16, step: 0.1, unit: 'Q', desc: 'Filter resonance peak', graph: 'lpf' },
  gain: { min: 0, max: 1.6, step: 0.02, unit: '', desc: 'Track output level', graph: 'bar' },
  pan: { min: -1, max: 1, step: 0.02, unit: '', desc: 'Stereo panorama (-1 L … +1 R)', graph: 'pan' },
  drive: { min: 0, max: 1, step: 0.02, unit: '', desc: 'Waveshaper analog saturation', graph: 'drive' },
  dist: { min: 0, max: 1, step: 0.02, unit: '', desc: 'Waveshaper distortion drive', graph: 'drive' },
  crush: { min: 2, max: 16, step: 1, unit: 'bit', desc: 'Lo-fi bit-depth quantizer', graph: 'drive' },
  reverb: { min: 0, max: 1, step: 0.02, unit: '', desc: 'Convolution reverb wet send', graph: 'reverb' },
  room: { min: 0, max: 1, step: 0.02, unit: '', desc: 'Convolution reverb wet send', graph: 'reverb' },
  delay: { min: 0, max: 1, step: 0.02, unit: '', desc: 'Stereo ping-pong delay send', graph: 'delay' },
  chorus: { min: 0, max: 1, step: 0.02, unit: '', desc: 'Stereo modulated chorus depth', graph: 'wave' },
  duck: { min: 0, max: 0.95, step: 0.02, unit: '', desc: 'Sidechain kick ducking depth', graph: 'duck' },
  min: { min: 0, max: 100, step: 5, unit: '%', desc: 'Intensity slider entry threshold', graph: 'bar' },
  intensity: { min: 0, max: 100, step: 5, unit: '%', desc: 'Intensity slider entry threshold', graph: 'bar' },
  wobble: { min: 0, max: 8, step: 0.25, unit: '/bar', desc: 'Filter LFO cycles per bar', graph: 'wave' },
  speed: { min: 0.25, max: 2.5, step: 0.05, unit: '×', desc: 'Sample playback speed/pitch', graph: 'bar' },
  degrade: { min: 0, max: 1, step: 0.05, unit: '', desc: 'Chance each step is dropped (re-rolled every loop)', graph: 'bar' },
  humanize: { min: 0, max: 1, step: 0.05, unit: '', desc: 'Micro-timing jitter + velocity drift', graph: 'bar' },
  fast: { min: 0.25, max: 4, step: 0.25, unit: '×', desc: 'Play the pattern faster (more steps per bar)', graph: 'bar' },
  slow: { min: 0.25, max: 4, step: 0.25, unit: '×', desc: 'Play the pattern slower (fewer steps per bar)', graph: 'bar' },
  rot: { min: -16, max: 16, step: 1, unit: 'st', desc: 'Rotate pattern steps left', graph: 'bar' },
};

export function renderParamSvg(svgEl, kind, norm, color = '#3ee0b0') {
  const W = 180;
  const H = 54;
  let path = '';
  let fill = '';

  if (kind === 'lpf') {
    const cutX = 18 + norm * (W - 36);
    path = `M 6 16 L ${Math.max(10, cutX - 18)} 16 Q ${cutX - 4} 16 ${cutX} 10 Q ${cutX + 4} 16 ${Math.min(W - 6, cutX + 26)} 48 L ${W - 6} 48`;
    fill = `${path} L ${W - 6} ${H} L 6 ${H} Z`;
  } else if (kind === 'hpf') {
    const cutX = 18 + norm * (W - 36);
    path = `M 6 48 L ${Math.max(6, cutX - 24)} 48 Q ${cutX - 4} 16 ${cutX} 12 Q ${cutX + 8} 16 ${Math.min(W - 6, cutX + 18)} 16 L ${W - 6} 16`;
    fill = `${path} L ${W - 6} ${H} L 6 ${H} Z`;
  } else if (kind === 'bpf') {
    const cx = 24 + norm * (W - 48);
    path = `M 6 48 L ${Math.max(6, cx - 32)} 48 Q ${cx} 6 ${Math.min(W - 6, cx + 32)} 48 L ${W - 6} 48`;
    fill = `${path} L ${W - 6} ${H} L 6 ${H} Z`;
  } else if (kind === 'drive') {
    const k = 1 + norm * 10;
    const pts = [];
    for (let i = 0; i <= 36; i++) {
      const x = (i / 36) * 2 - 1;
      const y = Math.tanh(x * k) / Math.tanh(k);
      pts.push(`${(12 + (i / 36) * (W - 24)).toFixed(1)} ${(H / 2 - y * 20).toFixed(1)}`);
    }
    path = `M ${pts.join(' L ')}`;
  } else if (kind === 'reverb') {
    const pts = [];
    const tail = 0.25 + norm * 0.72;
    for (let i = 0; i <= 36; i++) {
      const t = i / 36;
      const amp = Math.exp(-t / tail) * (0.65 + 0.35 * Math.sin(i * 2.4));
      pts.push(`${(8 + t * (W - 16)).toFixed(1)} ${(48 - amp * 38).toFixed(1)}`);
    }
    path = `M ${pts.join(' L ')}`;
    fill = `${path} L ${W - 8} 48 L 8 48 Z`;
  } else if (kind === 'delay') {
    const bars = [];
    for (let i = 0; i < 6; i++) {
      const amp = Math.pow(0.45 + norm * 0.42, i);
      const x = 16 + i * 28;
      const h = Math.max(3, amp * 38);
      bars.push(`<rect x="${x}" y="${48 - h}" width="10" height="${h}" rx="2" fill="${color}" opacity="${(0.9 - i * 0.12).toFixed(2)}"/>`);
    }
    svgEl.innerHTML = bars.join('');
    return;
  } else if (kind === 'duck') {
    const dip = 14 + norm * 32;
    path = `M 6 14 L 22 14 L 30 ${dip.toFixed(1)} Q 72 ${dip.toFixed(1)} 110 14 L 174 14`;
    fill = `${path} L 174 48 L 6 48 Z`;
  } else if (kind === 'wave') {
    const cycles = 1 + norm * 5;
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const y = H / 2 - Math.sin(t * Math.PI * 2 * cycles) * 16;
      pts.push(`${(8 + t * (W - 16)).toFixed(1)} ${y.toFixed(1)}`);
    }
    path = `M ${pts.join(' L ')}`;
  } else if (kind === 'pan') {
    const cx = 14 + norm * (W - 28);
    svgEl.innerHTML = `
      <line x1="14" y1="27" x2="${W - 14}" y2="27" stroke="#2a2a2e" stroke-width="3" stroke-linecap="round"/>
      <line x1="${W / 2}" y1="16" x2="${W / 2}" y2="38" stroke="#45454c" stroke-width="1.5"/>
      <circle cx="${cx.toFixed(1)}" cy="27" r="7" fill="${color}"/>
    `;
    return;
  } else {
    const w = Math.max(4, norm * (W - 20));
    svgEl.innerHTML = `
      <rect x="10" y="22" width="${W - 20}" height="10" rx="5" fill="#222226"/>
      <rect x="10" y="22" width="${w.toFixed(1)}" height="10" rx="5" fill="${color}"/>
    `;
    return;
  }

  svgEl.innerHTML = `
    ${fill ? `<path d="${fill}" fill="${color}" opacity="0.14"/>` : ''}
    <path d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  `;
}

export class ParamHoverWidget {
  constructor(onLiveChange) {
    this.el = document.getElementById('param-tooltip');
    this.nameEl = document.getElementById('pt-name');
    this.valEl = document.getElementById('pt-val');
    this.graphEl = document.getElementById('pt-graph');
    this.sliderEl = document.getElementById('pt-slider');
    this.descEl = document.getElementById('pt-desc');
    this.onLiveChange = onLiveChange;

    this.activeCall = null;
    this.activeColor = '#3ee0b0';
    this.hideTimer = null;
    this.isPinned = false;

    this.sliderEl.addEventListener('input', () => {
      if (!this.activeCall) return;
      const spec = PARAM_SPECS[this.activeCall.name];
      if (!spec) return;
      const raw = parseFloat(this.sliderEl.value);
      const val = spec.log ? this.sliderToLog(raw, spec.min, spec.max) : raw;
      const formatted = spec.max >= 100 ? String(Math.round(val)) : String(Number(val.toFixed(2)));
      this.valEl.textContent = `${formatted}${spec.unit ? ' ' + spec.unit : ''}`;
      const norm = this.valueToNorm(val, spec);
      renderParamSvg(this.graphEl, spec.graph, norm, this.activeColor);
      this.onLiveChange?.(this.activeCall, formatted);
    });

    this.el.addEventListener('mouseenter', () => {
      clearTimeout(this.hideTimer);
    });
    this.el.addEventListener('mouseleave', () => {
      if (!this.isPinned) this.scheduleHide(180);
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.el.contains(e.target) && !e.target.closest?.('#code-textarea')) {
        this.hide();
      }
    });
  }

  sliderToLog(pos, min, max) {
    const t = pos / 1000;
    return min * Math.pow(max / min, t);
  }

  logToSlider(val, min, max) {
    const clamped = Math.max(min, Math.min(max, val));
    return Math.round((Math.log(clamped / min) / Math.log(max / min)) * 1000);
  }

  valueToNorm(val, spec) {
    if (spec.log) {
      return Math.max(0, Math.min(1, Math.log(Math.max(spec.min, val) / spec.min) / Math.log(spec.max / spec.min)));
    }
    return Math.max(0, Math.min(1, (val - spec.min) / (spec.max - spec.min)));
  }

  show(call, currentNumVal, color, rect) {
    const spec = PARAM_SPECS[call.name];
    if (!spec) return;
    clearTimeout(this.hideTimer);

    this.activeCall = call;
    this.activeColor = color || '#3ee0b0';
    this.nameEl.textContent = `.${call.name}()`;
    this.nameEl.style.color = this.activeColor;
    this.descEl.textContent = spec.desc;

    const val = Number.isFinite(currentNumVal) ? currentNumVal : (spec.min + spec.max) / 2;
    if (spec.log) {
      this.sliderEl.min = '0';
      this.sliderEl.max = '1000';
      this.sliderEl.step = '1';
      this.sliderEl.value = String(this.logToSlider(val, spec.min, spec.max));
    } else {
      this.sliderEl.min = String(spec.min);
      this.sliderEl.max = String(spec.max);
      this.sliderEl.step = String(spec.step);
      this.sliderEl.value = String(Math.max(spec.min, Math.min(spec.max, val)));
    }

    const formatted = spec.max >= 100 ? String(Math.round(val)) : String(Number(val.toFixed(2)));
    this.valEl.textContent = `${formatted}${spec.unit ? ' ' + spec.unit : ''}`;
    renderParamSvg(this.graphEl, spec.graph, this.valueToNorm(val, spec), this.activeColor);

    // Position safely inside viewport
    const x = Math.min(window.innerWidth - 230, Math.max(12, rect.left));
    const y = rect.top > 180 ? rect.top - 146 : rect.bottom + 10;
    this.el.style.left = `${x}px`;
    this.el.style.top = `${y}px`;
    this.el.classList.remove('hidden');
  }

  scheduleHide(ms = 220) {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.hide(), ms);
  }

  hide() {
    clearTimeout(this.hideTimer);
    this.activeCall = null;
    this.el.classList.add('hidden');
  }
}
