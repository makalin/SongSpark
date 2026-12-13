/**
 * Walzer-inspired Tape-Deck Transport & Intensity Console
 * - Twin SVG reel-to-reel tape packs trading radius across the loop
 * - Constant linear tape speed rotation (smaller reel spins faster!)
 * - Monospaced hundredths clock (0:00.00), 4 beat-tick LEDs, Bar readout
 * - Editable BPM telemetry, Metronome & Master Mute toggles
 * - Intensity performance slider (0–100%) with color-coded track threshold ticks
 */

const PACK_MIN = 21;
const PACK_MAX = 40;
const TAPE_SPEED = 115; // linear tape pixels/sec for authentic reel velocity

export class TransportUI {
  constructor({ engine, onTogglePlay, onStop, onBpmChange, onIntensityChange, onToggleMetro, onToggleMute }) {
    this.engine = engine;

    this.bpmInput = document.getElementById('bpm-input');
    this.statBars = document.getElementById('stat-bars');
    this.statTracks = document.getElementById('stat-tracks');
    this.statDuration = document.getElementById('stat-duration');
    this.metroBtn = document.getElementById('metro-btn');
    this.muteBtn = document.getElementById('mute-master-btn');

    this.clockMain = document.getElementById('clock-main');
    this.clockFrac = document.getElementById('clock-frac');
    this.barCounter = document.getElementById('bar-counter');
    this.beatLeds = Array.from(document.querySelectorAll('#beat-leds .beat-led'));

    this.playBtn = document.getElementById('play-btn');
    this.playIcon = document.getElementById('play-icon');
    this.playLabel = document.getElementById('play-label');
    this.stopBtn = document.getElementById('stop-btn');

    this.leftPack = document.getElementById('reel-left-pack');
    this.rightPack = document.getElementById('reel-right-pack');
    this.leftSpokes = document.getElementById('reel-left-spokes');
    this.rightSpokes = document.getElementById('reel-right-spokes');

    this.intensitySlider = document.getElementById('intensity-slider');
    this.intensityVal = document.getElementById('intensity-val');
    this.intensityMarks = document.getElementById('intensity-marks');

    this.leftAngle = 0;
    this.rightAngle = 0;
    this.lastFrameTime = performance.now();

    this.playBtn.addEventListener('click', () => onTogglePlay?.());
    this.stopBtn.addEventListener('click', () => onStop?.());

    this.bpmInput.addEventListener('change', () => {
      const val = parseInt(this.bpmInput.value, 10);
      if (Number.isFinite(val)) onBpmChange?.(val);
    });

    this.intensitySlider.addEventListener('input', () => {
      const val = parseInt(this.intensitySlider.value, 10);
      this.intensityVal.textContent = String(val);
      onIntensityChange?.(val);
    });

    this.intensitySlider.addEventListener('dblclick', () => {
      this.setIntensityValue(75);
      onIntensityChange?.(75);
    });

    this.metroBtn.addEventListener('click', () => onToggleMetro?.());
    this.muteBtn.addEventListener('click', () => onToggleMute?.());
  }

  setIntensityValue(val) {
    const clamped = Math.max(0, Math.min(100, Math.round(val)));
    this.intensitySlider.value = String(clamped);
    this.intensityVal.textContent = String(clamped);
  }

  setPlayingState(playing) {
    this.playBtn.classList.toggle('is-playing', playing);
    this.playLabel.textContent = playing ? 'PAUSE' : 'PLAY';
    this.playIcon.innerHTML = playing
      ? '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>'
      : '<path d="M7 5.2v13.6L19 12 7 5.2z" fill="currentColor"/>';
    if (!playing) {
      this.beatLeds.forEach((l) => l.classList.remove('is-lit', 'is-accent'));
    }
  }

  setMetronomeState(on) {
    this.metroBtn.classList.toggle('is-active', on);
  }

  setMuteState(muted) {
    this.muteBtn.classList.toggle('is-danger', muted);
    this.muteBtn.textContent = muted ? 'MUTED' : 'MUTE';
  }

  /**
   * Update telemetry & color-coded intensity threshold tick marks under the Intensity slider.
   */
  updateScoreTelemetry(score, bpm) {
    if (!score) return;
    this.bpmInput.value = String(bpm);
    this.statBars.textContent = String(score.bars);
    this.statTracks.textContent = String(score.tracks.length);

    const durSec = (score.totalBeats * 60) / Math.max(20, bpm);
    const mins = Math.floor(durSec / 60);
    const secs = Math.floor(durSec % 60);
    this.statDuration.textContent = `${mins}:${String(secs).padStart(2, '0')}`;

    // Render colored threshold marks beneath intensity slider
    this.intensityMarks.innerHTML = '';
    const seen = new Map();
    for (const tr of score.tracks) {
      const th = tr.fx.minIntensity || 0;
      if (th <= 0) continue;
      // Offset duplicate thresholds slightly so multiple track marks stay visible
      const count = seen.get(th) || 0;
      seen.set(th, count + 1);
      const mark = document.createElement('span');
      mark.className = 'intensity-mark';
      mark.style.left = `calc(${th}% + ${count * 4}px)`;
      mark.style.background = tr.color;
      mark.title = `${tr.name} enters at ≥${th}%`;
      this.intensityMarks.appendChild(mark);
    }
  }

  flashBeat(beatIndex) {
    this.beatLeds.forEach((led, idx) => {
      led.classList.toggle('is-lit', idx === beatIndex && beatIndex !== 0);
      led.classList.toggle('is-accent', idx === beatIndex && beatIndex === 0);
    });
  }

  /**
   * 60fps animation update: clock, bar counter, and twin spinning tape reels.
   */
  tick(pos, playing) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (!playing) {
      this.clockMain.textContent = '0:00';
      this.clockFrac.textContent = '.00';
      this.barCounter.textContent = 'Bar 01.1';
      this.leftPack.setAttribute('r', '36');
      this.rightPack.setAttribute('r', '24');
      return;
    }

    const t = pos.elapsedSec;
    const mins = Math.floor(t / 60);
    const secs = Math.floor(t % 60);
    const hundredths = Math.floor((t % 1) * 100);
    this.clockMain.textContent = `${mins}:${String(secs).padStart(2, '0')}`;
    this.clockFrac.textContent = `.${String(hundredths).padStart(2, '0')}`;
    this.barCounter.textContent = `Bar ${String(pos.bar).padStart(2, '0')}.${pos.beatInBar}`;

    // Tape pack radii smoothly trade area across loop progress (left unwinds, right winds up)
    const p = pos.loopProgress;
    const minArea = PACK_MIN * PACK_MIN;
    const maxArea = PACK_MAX * PACK_MAX;
    const leftR = Math.sqrt(maxArea - p * (maxArea - minArea));
    const rightR = Math.sqrt(minArea + p * (maxArea - minArea));

    this.leftPack.setAttribute('r', leftR.toFixed(1));
    this.rightPack.setAttribute('r', rightR.toFixed(1));

    // Constant linear tape speed -> angular velocity inversely proportional to pack radius!
    this.leftAngle = (this.leftAngle + (TAPE_SPEED / leftR) * dt * (180 / Math.PI)) % 360;
    this.rightAngle = (this.rightAngle + (TAPE_SPEED / rightR) * dt * (180 / Math.PI)) % 360;

    this.leftSpokes.style.transform = `rotate(${this.leftAngle.toFixed(1)}deg)`;
    this.rightSpokes.style.transform = `rotate(${this.rightAngle.toFixed(1)}deg)`;
  }
}
