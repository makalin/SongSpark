/**
 * Curated SongSpark 2.1 Showcase Compositions & Live Syntax Reference.
 * Plus loaders for classic ./examples/*.jsong and ./examples/presets.json.
 */

export const SHOWCASE_COMPOSITIONS = [
  {
    id: 'midnight-kanal',
    title: 'Midnight Kanal',
    genre: 'Analog Techno',
    bpm: 112,
    bars: 4,
    composer: 'SongSpark Studio',
    description: 'B minor analog score with deep sub, sidechained pad, resonant supersaw arp, and intensity-gated layers.',
    code: `// Midnight Kanal — B minor analog groove
// Ride the INTENSITY fader (0–100%) to bring tracks in & out!
@title Midnight Kanal
@bpm 112
@bars 4

sub:   @4  <B1 G1 E1 F#1> ~ ~ ~
       .sound(sub).lpf(320).adsr(0.01, 0.25, 0.78, 0.25).gain(0.92)

pad:   @2  <[B3,D4,F#4] [G3,B3,D4] [E3,G3,B3] [F#3,A#3,C#4]> ~
       .sound(pad).lpf(1450).reverb(0.55, 3.2).chorus(0.42).duck(0.55).gain(0.44)

arp:   @16 B3 D4 F#4 B4 F#4 D4 B3 D4 G3 B3 D4 G4 D4 B3 G3 B3
       .sound(supersaw).lpf(1650).q(3.2).delay(0.38, 3/16, 0.45).reverb(0.24).min(25).gain(0.48)

kick:  @16 bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~
       .gain(1.0).drive(0.16).min(40)

snare: @16 ~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~
       .reverb(0.28, 1.5).gain(0.76).min(40)

hats:  @16 hh ~ hh oh hh ~ hh ~ hh ~ hh oh hh ~ hh hh
       .hpf(700).pan(0.22).delay(0.16, 1/8, 0.25).min(55).gain(0.55)

bell:  @8  ~ F#5 ~ D5 ~ B4 ~ A#4
       .sound(bell).delay(0.45, 3/16, 0.5).reverb(0.52).min(70).during(2..4).gain(0.42)`,
  },
  {
    id: 'neon-acid',
    title: 'Neon Acid 303',
    genre: 'Acid House',
    bpm: 128,
    bars: 4,
    composer: 'SongSpark Studio',
    description: 'Squelchy resonant TB-303 bassline, punchy four-on-the-floor drums, stab chords, and wobbling synth top.',
    code: `// Neon Acid 303 — C minor club burner
@title Neon Acid 303
@bpm 128
@bars 4
@swing 0.14

kick:  @16 bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~
       .gain(1.05).drive(0.22)

acid:  @16 C2 C2 ~ C3 Eb2 ~ G2 ~ Bb2 ~ G2 Eb2 F2 ~ G2 Bb1
       .sound(acid).lpf(1900).q(7.5).wobble(0.5, 950).drive(0.32).delay(0.22, 3/16, 0.35).gain(0.78)

hats:  @16 ~ ~ oh ~ ~ ~ oh ~ ~ ~ oh ~ ~ hh oh hh
       .hpf(900).pan(-0.18).min(25).gain(0.62)

clap:  @16 ~ ~ ~ ~ cp ~ ~ ~ ~ ~ ~ ~ cp ~ ~ sd
       .reverb(0.32, 1.4).min(35).gain(0.74)

stabs: @8  ~ Cm7 ~ ~ ~ Fm7 ~ Gm7
       .sound(supersaw).lpf(2200).adsr(0.005, 0.14, 0.18, 0.22).delay(0.35, 3/16, 0.45).reverb(0.35).duck(0.6).min(55).gain(0.48)

perc:  @16 ~ rim ~ ~ ~ ~ perc ~ ~ rim ~ ~ perc ~ ~ ~
       .pan(0.35).delay(0.28, 1/8, 0.3).min(70).during(2..4).gain(0.54)`,
  },
  {
    id: 'velvet-lofi',
    title: 'Velvet Lo-Fi Rain',
    genre: 'Lo-Fi Hip Hop',
    bpm: 84,
    bars: 4,
    composer: 'SongSpark Studio',
    description: 'Swung dusty boom-bap groove with warm Rhodes-style FM chords, vinyl bitcrush shimmer, and soft bell lead.',
    code: `// Velvet Lo-Fi Rain — Lush swung jazz-hop
@title Velvet Lo-Fi Rain
@bpm 84
@bars 4
@swing 0.34

chords: @2  <Dm9 G7 Cmaj9 Am7> ~
        .sound(fm).lpf(1550).chorus(0.48).reverb(0.48, 2.8).duck(0.35).gain(0.52)

bass:   @8  <D2 G1 C2 A1> ~ ~ <A1 D2 G1 E1> ~ ~ ~ ~
        .sound(sub).lpf(380).gain(0.88)

kick:   @16 bd ~ ~ ~ ~ ~ ~ bd ~ ~ bd ~ ~ ~ ~ ~
        .lpf(900).drive(0.14).min(25).gain(0.95)

snare:  @16 ~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ rim
        .lpf(3200).reverb(0.26, 1.2).min(30).gain(0.72)

shaker: @16 hh ~ sh hh hh ~ sh ~ hh ~ sh hh ~ hh sh ~
        .hpf(1800).pan(-0.24).min(45).gain(0.44)

melody: @8  ~ A4 C5 E5 ~ G5 F5 E5
        .sound(pluck).lpf(2100).delay(0.38, 3/16, 0.44).reverb(0.45).crush(10).min(65).during(2..4).gain(0.46)`,
  },
  {
    id: 'liquid-pulse',
    title: 'Liquid Pulse 172',
    genre: 'Liquid DnB',
    bpm: 172,
    bars: 4,
    composer: 'SongSpark Studio',
    description: 'High-energy 172 BPM liquid drum & bass with rolling breakbeats, soaring Reese bass, and atmospheric chords.',
    code: `// Liquid Pulse 172 — Rolling F# minor drum & bass
@title Liquid Pulse 172
@bpm 172
@bars 4

reese: @2  <F#1 D1 E1 C#1> ~
       .sound(supersaw).lpf(480).q(2.2).wobble(0.5, 260).chorus(0.55).drive(0.18).gain(0.84)

pads:  @1  <[F#3,A3,C#4,E4] [D3,F#3,A3,C#4] [E3,G#3,B3,D#4] [C#3,E3,G#3,B3]>
       .sound(pad).lpf(2200).reverb(0.65, 3.8).duck(0.5).gain(0.42)

kick:  @16 bd ~ ~ ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~
       .drive(0.2).min(25).gain(1.0)

snare: @16 ~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~
       .reverb(0.2, 1.1).min(25).gain(0.86)

break: @16 hh hh ~ hh ~ hh oh hh hh ~ hh hh ~ hh hh ~
       .hpf(1200).pan(0.15).min(45).gain(0.58)

arp:   @16 F#4 A4 C#5 E5 F#5 E5 C#5 A4 ~ A4 C#5 F#5 E5 C#5 A4 E4
       .sound(pluck).lpf(3400).delay(0.42, 3/16, 0.48).reverb(0.38).min(65).during(2..4).gain(0.44)`,
  },
  {
    id: 'solar-drift',
    title: 'Solar Drift',
    genre: 'Ambient Electronica',
    bpm: 96,
    bars: 4,
    composer: 'SongSpark Studio',
    description: 'Shimmering polyrhythmic glass bells, lush convolution reverb washes, warm sub pulse, and gentle clicks.',
    code: `// Solar Drift — E Lydian shimmering ambient
@title Solar Drift
@bpm 96
@bars 4

drone:  @1  <[E2,B2,F#3] [A2,E3,B3] [C#2,G#2,D#3] [B1,F#2,C#3]>
        .sound(pad).lpf(1100).wobble(0.25, 420).reverb(0.75, 4.5).chorus(0.5).gain(0.54)

bells:  @8  E5 B4 G#5 F#5 D#5 B4 A#4 G#4
        .sound(bell).delay(0.52, 3/16, 0.56).reverb(0.68, 4.0).pan(-0.28).min(20).gain(0.42)

pluck:  @16 E4 ~ B4 ~ F#5 ~ G#4 ~ D#5 ~ B4 ~ A#4 ~ F#4 ~
        .sound(pluck).lpf(2400).delay(0.44, 1/4, 0.5).pan(0.32).min(45).gain(0.44)

pulse:  @16 bd ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~ ~ ~
        .lpf(280).reverb(0.35).min(60).gain(0.72)

clicks: @16 ~ ~ rim ~ ~ sh ~ ~ rim ~ ~ ~ ~ sh ~ perc
        .hpf(1400).delay(0.38, 3/16, 0.42).min(70).during(2..4).gain(0.46)`,
  },
  {
    id: 'cyber-trap',
    title: 'Cyber 808',
    genre: 'Future Trap',
    bpm: 142,
    bars: 4,
    composer: 'SongSpark Studio',
    description: 'Booming distorted 808 glides, rapid hi-hat rolls, crisp snare, and dark detuned synth brass.',
    code: `// Cyber 808 — Dark 142 BPM future trap
@title Cyber 808
@bpm 142
@bars 4

sub808: @16 <E1 E1 G1 D1> ~ ~ ~ ~ ~ <E1 B1 G1 F#1> ~ ~ ~ <E1 G1 A1 D1> ~ ~ ~ ~ ~
        .sound(sub).lpf(280).drive(0.38).gain(1.0)

kick:   @16 bd ~ ~ ~ ~ ~ bd ~ ~ ~ bd ~ ~ ~ ~ ~
        .drive(0.25).gain(0.95)

snare:  @16 ~ ~ ~ ~ ~ ~ ~ ~ sd|cp ~ ~ ~ ~ ~ ~ ~
        .reverb(0.26, 1.3).min(20).gain(0.84)

hats:   @16 hh hh hh*2 hh hh hh*4 hh hh hh hh*2 hh hh oh ~ hh*2
        .hpf(1100).pan(0.18).min(35).gain(0.56)

brass:  @4  <Em Em Cmaj7 Bm> ~ ~ ~
        .sound(supersaw).lpf(1600).q(2.4).drive(0.2).reverb(0.42, 2.4).duck(0.65).min(55).gain(0.5)

lead:   @8  ~ E5 G5 F#5 ~ B4 D5 C5
        .sound(fm).delay(0.36, 3/16, 0.45).reverb(0.38).min(75).during(2..4).gain(0.42)`,
  },
  {
    id: 'euclid-garden',
    title: 'Euclid Garden',
    genre: 'Generative Polyrhythm',
    bpm: 118,
    bars: 4,
    composer: 'SongSpark Studio',
    description:
      'Euclidean polyrhythms, scale-degree melodies in D dorian, probabilistic hats, humanized velocity, and .every() fills — a little different every loop.',
    code: `// Euclid Garden — generative D dorian polyrhythms
// Every loop re-rolls hat probability & humanize. Store scenes with Shift+A–D!
@title Euclid Garden
@bpm 118
@bars 4
@scale D:dorian

kick:  @16 bd(5,16) .drive(0.12).gain(0.95)

clap:  @16 ~ ~ ~ ~ cp ~ ~ ~ ~ ~ ~ ~ cp ~ ~ cp?0.4
       .reverb(0.3, 1.6).min(25).gain(0.7)

hats:  @16 hh(11,16,2)?0.85
       .hpf(900).pan(0.25).vel(0.35..0.9).humanize(0.2).min(35).gain(0.55)

perc:  @16 rim(3,8) ~ ~ ~ ~ ~ ~ ~ ~
       .delay(0.3, 3/16, 0.4).every(4, rev, 3).pan(-0.3).min(50).gain(0.5)

bass:  @8  0 ~ 0 4 ~ 3 ~ 2
       .sound(acid).oct(-1).lpf(900).q(6).wobble(0.5, 500).every(2, rot 2).duck(0.5).gain(0.7)

keys:  @2  <[0,2,4] [3,5,7] [-2,0,2] [4,6,8]>
       .sound(pad).lpf(1500).reverb(0.6, 3.6).chorus(0.4).duck(0.5).gain(0.38)

lead:  @16 deg(7 ~ 9 11 ~ 9 7 ~ 4 ~ 6 7 ~ ~ 4 2)
       .sound(pluck).degrade(0.25).humanize(0.15).delay(0.42, 3/16, 0.5).reverb(0.35).min(65).gain(0.44)`,
  },
];

export const SYNTAX_REFERENCE = [
  {
    group: 'STRUCTURE & TIMING',
    items: [
      { code: '@bpm 124', help: 'Set tempo' },
      { code: '@bars 4', help: 'Set loop bar length' },
      { code: '@swing 0.2', help: '16th-note groove swing' },
      { code: 'kick: @16 bd ~ ~ ~', help: 'Named track + steps/bar' },
      { code: '<B1 G1 E1 F#1>', help: 'Alternate per bar' },
      { code: 'bd|A4  hh*4', help: 'Stack parallel | repeat *n' },
      { code: '[B3,D4,F#4]  Cm7', help: 'Bracket or named chords' },
    ],
  },
  {
    group: 'SYNTH ENGINES',
    items: [
      { code: '.sound(supersaw)', help: '3-voice detuned saw' },
      { code: '.sound(acid)', help: '303 resonant filter env' },
      { code: '.sound(fm)', help: '2-op FM keys / bass' },
      { code: '.sound(pad)', help: 'Warm slow stereo pad' },
      { code: '.sound(pluck)', help: 'Crisp plucked synth' },
      { code: '.sound(sub)', help: 'Deep sub + 2nd harmonic' },
      { code: '.sound(bell)', help: 'Metallic FM chimes' },
    ],
  },
  {
    group: 'DSP EFFECTS & MIX',
    items: [
      { code: '.lpf(1400).q(4)', help: 'Lowpass cutoff + resonance' },
      { code: '.hpf(400)', help: 'Highpass filter' },
      { code: '.wobble(2, 700)', help: 'Tempo-synced filter LFO' },
      { code: '.reverb(0.45, 2.8)', help: 'Convolution reverb + decay' },
      { code: '.delay(0.35, 3/16, 0.45)', help: 'Ping-pong tape delay' },
      { code: '.drive(0.3)', help: 'Warm waveshaper saturation' },
      { code: '.crush(8)', help: 'Lo-fi bitcrusher' },
      { code: '.chorus(0.4)', help: 'Stereo modulated chorus' },
      { code: '.duck(0.6)', help: 'Sidechain pump under kick' },
    ],
  },
  {
    group: 'ARRANGEMENT & INTENSITY',
    items: [
      { code: '.min(40)', help: 'Enters when Intensity ≥40%' },
      { code: '.during(2..4)', help: 'Active only on bars 2–4' },
      { code: '.gain(0.8).pan(-0.3)', help: 'Track volume & stereo pan' },
      { code: '.adsr(0.01,0.2,0.5,0.3)', help: 'Custom amp envelope' },
      { code: '.oct(-1)', help: 'Transpose track octaves' },
    ],
  },
  {
    group: 'RHYTHM & SCALES',
    items: [
      { code: 'bd(3,8)  hh(5,16,2)', help: 'Euclidean hits (k, n, rotate)' },
      { code: '@scale B:minor', help: 'Song key: bare numbers = degrees' },
      { code: '0 2 4 [0,2,4] -1', help: 'Scale degrees & degree chords' },
      { code: 'deg(0 2 4 7)', help: 'Degrees (C:major if no scale)' },
      { code: '.scale(D:dorian:4)', help: 'Per-track scale + root octave' },
    ],
  },
  {
    group: 'TRANSFORMS & CHANCE',
    items: [
      { code: 'hh?0.7', help: 'Step plays with 70% chance' },
      { code: '.fast(2)  .slow(2)', help: 'Speed pattern up / down' },
      { code: '.rev()  .rot(1)', help: 'Reverse / rotate steps' },
      { code: '.every(4, rev, 3)', help: 'Transform bar 4 of every 4' },
      { code: '.every(2, fast 2)', help: 'Ops: rev fast slow rot degrade mute' },
      { code: '.degrade(0.3)', help: 'Randomly drop 30% of hits' },
      { code: '.vel(0.4..1.0)', help: 'Random velocity range' },
      { code: '.humanize(0.15)', help: 'Timing & velocity drift' },
    ],
  },
];

/**
 * Fetch classic SongSpark ./examples/index.json and individual .jsong files.
 */
export async function fetchClassicExamples() {
  try {
    const resp = await fetch('./examples/index.json');
    if (!resp.ok) return [];
    const items = await resp.json();
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function fetchClassicSong(file) {
  const resp = await fetch(`./examples/${encodeURIComponent(file)}`);
  if (!resp.ok) throw new Error('Failed to load example song');
  return resp.json();
}

export async function fetchClassicPresets() {
  try {
    const resp = await fetch('./examples/presets.json');
    if (!resp.ok) return [];
    const items = await resp.json();
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}
