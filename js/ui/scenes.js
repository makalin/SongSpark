/**
 * Scene Snapshots (A / B / C / D): instant-recall performance macros.
 * A scene stores Intensity, per-track Mute/Solo/Gain & FX Rack overrides, and Master FX settings.
 * Recall is bar-quantized while playing (follows SYNC: BAR / NOW).
 *
 *  click         -> recall (or store if the slot is empty)
 *  shift+click   -> store / overwrite
 *  alt+click     -> clear
 *  keys A–D      -> recall,  Shift+A–D -> store
 */

export const SCENE_SLOTS = ['A', 'B', 'C', 'D'];
const MASTER_KEYS = ['djFilter', 'warmth', 'compThreshold', 'compRatio', 'reverbDecay', 'swing'];

export function captureScene(engine) {
  const overrides = [];
  for (const [idx, ov] of engine.trackOverrides) {
    overrides.push([idx, { ...ov, fxPatch: { ...(ov.fxPatch || {}) } }]);
  }
  const master = {};
  for (const k of MASTER_KEYS) master[k] = engine.masterState[k];
  return { intensity: engine.intensity, overrides, master };
}

export function applyScene(engine, scene) {
  engine.trackOverrides.clear();
  for (const [idx, ov] of scene.overrides) {
    engine.trackOverrides.set(idx, { ...ov, fxPatch: { ...(ov.fxPatch || {}) } });
  }
  for (const k of MASTER_KEYS) {
    if (scene.master[k] !== undefined && scene.master[k] !== engine.masterState[k]) {
      engine.setMasterParam(k, scene.master[k]);
    }
  }
  engine.setIntensity(scene.intensity); // also re-syncs track buses
}

export class ScenesUI {
  constructor({ engine, containerEl, onApplied, onToast }) {
    this.engine = engine;
    this.containerEl = containerEl;
    this.onApplied = onApplied;
    this.onToast = onToast;
    this.slots = new Map();
    this.pending = null;
    this.active = null;
    this.buttons = new Map();
    this.render();
  }

  render() {
    this.containerEl.innerHTML = '';
    for (const slot of SCENE_SLOTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scene-btn';
      btn.textContent = slot;
      btn.title = `Scene ${slot}: click recall · Shift+click store · Alt+click clear (key ${slot} / Shift+${slot})`;
      btn.addEventListener('click', (e) => {
        if (e.altKey) this.clear(slot);
        else if (e.shiftKey || !this.slots.has(slot)) this.store(slot);
        else this.recall(slot);
      });
      this.containerEl.appendChild(btn);
      this.buttons.set(slot, btn);
    }
    this.refresh();
  }

  refresh() {
    for (const [slot, btn] of this.buttons) {
      btn.classList.toggle('is-stored', this.slots.has(slot));
      btn.classList.toggle('is-active', this.active === slot);
      btn.classList.toggle('is-pending', this.pending === slot);
    }
  }

  store(slot) {
    this.slots.set(slot, captureScene(this.engine));
    this.active = slot;
    this.refresh();
    this.onToast?.(`Scene ${slot} stored`);
  }

  clear(slot) {
    this.slots.delete(slot);
    if (this.active === slot) this.active = null;
    this.refresh();
    this.onToast?.(`Scene ${slot} cleared`);
  }

  recall(slot) {
    const scene = this.slots.get(slot);
    if (!scene) {
      this.onToast?.(`Scene ${slot} is empty — Shift+${slot} to store`);
      return;
    }
    this.pending = slot;
    this.refresh();
    this.engine.onNextBar(() => {
      if (this.pending !== slot) return; // superseded by a later recall
      applyScene(this.engine, scene);
      this.pending = null;
      this.active = slot;
      this.refresh();
      this.onApplied?.(scene);
    });
    if (this.pending === slot) this.onToast?.(`Scene ${slot} queued for next bar`);
  }

  /** Forget all scenes (track indices are song-specific). */
  reset() {
    this.slots.clear();
    this.pending = null;
    this.active = null;
    this.refresh();
  }
}
