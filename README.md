# SongSpark 2.1

**SongSpark** is an open-source, browser-based live-coding music workstation inspired by [Walzer](https://dominikscholz.github.io/walzer/), [Strudel](https://strudel.cc), and [TidalCycles](https://tidalcycles.org).

Write expressive multi-track patterns with chained DSP effects, perform live with an intensity fader and stem timeline, sculpt sounds in a modular Web Audio FX rack, and watch your music unfold on an isometric 3D ridgeline visualizer — with **zero build step** and **100% compatibility** with classic SongSpark `.jsong` songs and `.jsamp` sample packs.

![SongSpark playing the "Euclid Garden" showcase: live-highlighted code, stem timeline, tape-deck transport with scene slots, and 3D ridgeline visualizer](screen_shot.png)

## What's New in 2.1

- **Euclidean rhythms**: `bd(5,16)`, `hh(11,16,2)`.
- **Scale degrees**: `@scale D:dorian`, then write melodies as `0 2 4 [0,2,4]`, or use `deg(...)`.
- **Chance and feel**: `hh?0.7`, `.degrade(0.3)`, `.vel(0.4..1.0)`, `.humanize(0.15)`. Re-rolled every loop and honored by the WAV, stem and MIDI exports.
- **Pattern transforms**: `.fast()`, `.slow()`, `.rev()`, `.rot()`, `.every(4, rev, 3)`.
- **Scene snapshots A–D**: `Shift+A`–`D` stores a scene, `A`–`D` recalls it on the next bar.
- **Tap tempo**: `Shift+T` or the **TAP** chip.
- **Share links**: `L` or the **SHARE** button copies a `#song=` URL containing the whole song.
- **STEMS export**: one sample-aligned WAV per track, bundled as a `.zip`.
- **New showcase**: *Euclid Garden* (press `O`), a generative D dorian piece that uses all of the above.

## Highlights

- **Flat Dark Hardware Workstation UI**: Tonal near-black tile architecture (`#0a0a0b` / `#121214` / `#18181b`), system monospace & sans typography, collapsible code pane (`E`), progressive edge blur, and 10-track chromatic coding.
- **Track-Colored Live Editor & Interactive Parameter Sliders**: Sounding tokens illuminate in real time in their track's color; click any `.lpf()`, `.reverb()`, `.delay()`, `.drive()`, `.duck()`, or `.gain()` call to open a floating DSP response-curve tooltip and drag to rewrite code live.
- **Multi-View Studio Deck (`1` / `2` / `3`)**:
  - **Timeline**: Color-coded arrangement & stem waveform roll, clickable bar ruler, Mute/Solo, activity LEDs, intensity gate badges (`≥25`, `≥40`), and perceptual quadratic gain faders.
  - **FX Rack**: Real-time Master Bus (DJ Filter, Tape Warmth, Bus Compressor with live GR readout, Convolution Reverb Decay, Global Swing) and per-track Synth Engine, Filter + LFO Wobble, Saturation/Bitcrusher, Reverb/Delay/Chorus sends, and Sidechain Ducking — with one-click **Sync FX → Code**.
  - **Samples & Pads**: Auto-loaded built-in WAV banks (`samples/Drums`, `samples/808`, `samples/FX`), tactile pads with AudioBuffer waveforms, procedural analog drum fallback, `.jsamp` loader, URL pack loader, and drag/upload audio files.
- **Tape-Deck Transport & Intensity Performance Fader**: Twin spinning SVG reel-to-reel tape packs that trade tape radius at constant linear velocity, hundredths clock (`0:00.00`), 4 beat LEDs, metronome (`T`), and a 0–100% **Intensity** fader with colored track-threshold ticks.
- **Isometric 3D Ridgeline Visualizer & Stereo Meter**: *Unknown Pleasures*-inspired 3D spectrum terrain (idle score landscape + live scrolling FFT ridgelines), plus `SCOPE` and `SPECTRUM` modes and a dual-channel segmented `OUT` dB meter.
- **Local Exports**: Offline 44.1 kHz 16-bit Stereo **WAV** renderer (with reverb/delay ring-out tail), **multi-track STEMS** (one WAV per audible track, zipped, sample-aligned so they sum back to the mix), velocity-accurate **MIDI** (`.mid`), and **JSON** (`.jsong`) save/load.
- **Generative Pattern Language**: Euclidean rhythms (`bd(3,8)`), scale-degree melodies (`@scale D:dorian` + `0 2 4`), step probability (`hh?0.7`), transforms (`.fast()`, `.rev()`, `.every(4, rev, 3)`, `.degrade()`), velocity ranges and humanize.
- **Performance Tools**: Bar-quantized **Scene Snapshots** (`A`–`D`) for Intensity, Mute/Solo, gains, FX Rack & Master settings; **Tap Tempo**; and 1-click **Share Links** that pack the whole song into a `#song=` URL — no server needed.

## Quick Start

Zero compilation required — serve the repository with any static web server or the included Node dev server:

```bash
npm run dev
# Opens on http://127.0.0.1:8080
```

Or serve directly from Apache / Nginx / `htdocs` / `python3 -m http.server`.

To share a sketch, press `L` (or **SHARE**) and send the copied link. Anyone opening it gets the exact code, tempo and credits, and no backend is involved.

## Running Tests

```bash
npm test
```

The suite covers the parser (classic compatibility, all bundled songs, Euclid, scales, probability, transforms), source editing, MIDI and ZIP encoding, and share-link round trips.

## Project Structure

```text
index.html            Studio shell (4-tile layout, modals)
styles.css            Flat dark hardware theme
js/main.js            Workstation controller: wiring, shortcuts, share / tap / scenes
js/parser/            DSL parser, music theory (chords, scales, Euclid), live source edits
js/audio/             Web Audio engine, synths, drums, reverb, per-hit performance (prob / vel / humanize)
js/ui/                Editor, timeline, FX rack, pads, transport, visualizer, modals, scenes
js/export.js          Offline WAV / stem render, MIDI, .jsong
js/share.js           #song= link encode / decode (deflate-raw + base64url)
js/zip.js             Dependency-free ZIP writer for stems
js/songs/             Showcase compositions & syntax reference
examples/ packs/ samples/   Classic songs, .jsamp packs, built-in WAV banks
tests/                node:test suites
```

## Live Coding Syntax

Classic SongSpark syntax (`bd sd hh*2 cp`, `bd|A4`, `@4`/`@16` channels) works out of the box alongside SongSpark 2.0's expressive track & DSP chaining syntax:

```text
@title Midnight Kanal
@bpm 112
@bars 4

sub:   @4  <B1 G1 E1 F#1> ~ ~ ~
       .sound(sub).lpf(320).gain(0.92)

pad:   @2  <[B3,D4,F#4] [G3,B3,D4] [E3,G3,B3] [F#3,A#3,C#4]> ~
       .sound(pad).lpf(1450).reverb(0.55, 3.2).chorus(0.42).duck(0.55).gain(0.44)

arp:   @16 B3 D4 F#4 B4 F#4 D4 B3 D4 G3 B3 D4 G4 D4 B3 G3 B3
       .sound(supersaw).lpf(1650).q(3.2).delay(0.38, 3/16, 0.45).min(25).gain(0.48)

kick:  @16 bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~
       .gain(1.0).drive(0.16).min(40)
```

### Rhythm, Scales & Chance (2.1)

```text
@scale D:dorian                     // song key — bare numbers become scale degrees

kick:  @16 bd(5,16)                 // Euclidean: 5 hits spread over 16 steps
hats:  @16 hh(11,16,2)?0.85         // rotate by 2, each hit plays with 85% chance
       .vel(0.35..0.9).humanize(0.2)
bass:  @8  0 ~ 0 4 ~ 3 ~ 2          // degrees: 0 = D3, 7 = D4, -1 = C3
       .sound(acid).every(2, rot 2)
keys:  @2  <[0,2,4] [3,5,7]>        // degree chords
lead:  @16 deg(7 ~ 9 11) .scale(A:minor:4).degrade(0.25)
```

| Syntax | Meaning |
|---|---|
| `bd(k,n[,rot])` | Euclidean rhythm: `k` hits over `n` steps, rotated left by `rot` |
| `tok?0.7` / `tok?` | Step plays with 70% / 50% probability (re-rolled every loop) |
| `@scale B:minor` / `.scale(C:dorian:4)` | Song / track key; optional root octave (default 3) |
| `0 2 4`, `[0,2,4]`, `deg(...)` | Scale degrees & degree chords (`deg()` defaults to `C:major`) |
| `.fast(2)` / `.slow(2)` | Speed the pattern up / down |
| `.rev()` / `.rot(n)` | Reverse / rotate steps in each bar |
| `.every(n, op[, offset])` | Apply `rev`, `fast 2`, `slow 2`, `rot 1`, `degrade 0.5` or `mute` on bars where `(bar-1) % n == offset` |
| `.degrade(0.3)` | Randomly drop 30% of hits |
| `.vel(0.4..1.0)` / `.vel(0.8)` | Random velocity range / fixed velocity |
| `.humanize(0.15)` | Micro-timing jitter (up to ±0.06 beats at 1.0) + velocity drift |

Scales: `major minor dorian phrygian lydian mixolydian locrian harmonicminor melodicminor pentatonic minpent blues wholetone chromatic`.

Bare numbers stay sample names when no scale is active (and numbers above 48, like `808`, always do), so classic songs are unaffected.

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Play / Pause (outside editor) |
| `⌘/Ctrl + Enter` | Play or force-sync live code |
| `O` | Open Compositions & Syntax Reference |
| `E` | Collapse / Expand Code Editor pane |
| `1` / `2` / `3` | Switch Timeline / FX Rack / Samples & Pads |
| `T` | Toggle Metronome click |
| `M` | Mute / Unmute Master |
| `↑` / `↓` | Nudge Intensity ±5% |
| `A` – `D` | Recall scene snapshot (on the next bar while playing) |
| `Shift + A` – `D` | Store scene snapshot (Alt+click a slot to clear) |
| `Shift + T` | Tap tempo |
| `L` | Copy shareable `#song=` link |
| `Esc` | Close modals / tooltips |

## Roadmap

Shipped items are checked; the rest are planned for upcoming SongSpark releases:

### Live-Coding Language & Musical Functions
- [x] **Euclidean Rhythms**: `bd(3,8)`, `hh(5,16)`, and rotation `bd(3,8,2)` for instant polyrhythmic grooves.
- [x] **Scale & Degree Mode**: `@scale B:minor` with `deg(0 2 4 7)` so melodies stay in key and transpose live.
- [x] **Probability & Humanization**: Per-step trigger probability (`hh?0.7`), micro-timing jitter (`.humanize(0.15)`), and velocity ranges (`.vel(0.4..1.0)`).
- [x] **Pattern Transforms**: Algebraic TidalCycles/Strudel-style transforms (`.fast(2)`, `.slow(2)`, `.rev()`, `.every(4, rev)`, `.degrade(0.2)`).
- [ ] **Continuous Modulation Signals**: Slow LFO/curve signals (`sine`, `saw`, `tri`, `rand`) routable into `.lpf()`, `.pan()`, `.drive()`, or `.gain()` (e.g. `.lpf(sine.slow(8).range(300, 3200))`).
- [ ] **Sample Slicing & Chopping**: `.chop(8)`, `.slice(0 2 5 3)`, and `.begin(0.2).end(0.6)` for slicing built-in drum and melodic loops.

### DSP Effects & Synth Engines
- [ ] **Formant / Vowel Filter**: `.vowel("a e i o u")` vocal-resonance sweeps.
- [ ] **Stereo Phaser & Flanger**: `.phaser(0.5)` and `.flanger(0.4)` modulation modules.
- [ ] **Dub Tape Echo & Pitch Drift**: Dirty analog tape delay mode with wow/flutter pitch wobble, saturation, and self-oscillating feedback.
- [ ] **Lo-Fi / Vinyl Texture Bus**: Subtle vinyl crackle, tape hiss, wow/flutter pitch drift, and radio band-limiting on the Master FX Rack.
- [ ] **Retro Chiptune & ZzFX Engine**: `.sound(chip)` with pulse-width modulation (`.pw()`) and `.sound(zzfx)` retro game sound effects.
- [ ] **3-Band DJ Isolator EQ & Stereo Width**: Per-track Low/Mid/High kill switches (`.eq(low, mid, high)`) and Mid/Side stereo widening (`.width(1.4)`).

### Studio & Performance UI Tools
- [ ] **Click-to-Paint Step Grid & Drag-to-Arrange Clips**: Click cells on Timeline lanes to toggle steps directly and drag clip edges to live-edit `.during(start..end)`.
- [ ] **Live XY Morph Pad**: Assignable X/Y macro performance pad (e.g. Filter Cutoff × Reverb Wash) with touch/mouse morphing and motion capture.
- [x] **Scene Snapshots (`A` / `B` / `C` / `D`)**: Instant-recall performance macros saving Intensity, Mute/Solo states, and FX Rack settings for bar-quantized transitions.
- [ ] **Interactive Synth Keyboard & Live Capture**: Play chords/melodies via QWERTY or MIDI through the active track's synth and transcribe the last bars straight into code.
- [ ] **Fullscreen Visualizer Gig Mode**: Clean stage view with fullscreen 3D Ridgeline, subtle track meters, and Intensity bar for live visuals or recording.

### Connectivity, Export & Editor Workflow
- [x] **1-Click Shareable Song Links**: Compress song code, BPM, and metadata into a `#song=...` URL hash for instant zero-backend sharing.
- [ ] **Web MIDI In & Out**: Play SongSpark synths from external MIDI controllers or sequence external hardware synths and DAWs.
- [x] **Multi-Track Stem Export**: Render isolated per-track WAV stems (zipped) alongside the master mixdown.
- [ ] **Browser Mic / Quick Sampler**: Record a short vocal chop or percussion hit from the mic, auto-trim it, and trigger it directly as a sample token (`mic1`).
- [ ] **Inline Autocomplete & Hover Step-Grid Preview**: Method/sample/chord autocomplete when typing `.` and miniature beat-grid previews when hovering pattern lines.

## License

MIT License — see [LICENSE](LICENSE).
