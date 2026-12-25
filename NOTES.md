# Notes on choices

- Tempo: `(tempo n)` and `(tempo! n)` both add one global tempo event to `Song.tempo`, because the
  song has a single tempo map. `(key-sig! ...)` replaces every part's key signature; `(key-sig ...)`
  changes the current part (or the default before any part).
- `mix.json`: defaults are `lufs -16`, `peak_db -1.6`, `room small_wood` with `wet_db -14`,
  `tape depth 1`, neutral per-part gain/pan, no cents/offset_ms/accents/ring, no cuts or hush.
  A cut keeps notes starting between its markers and fades them out over `fade_ms` ending at `to`,
  so tails and room stop cleanly at the cut. `room.wet_db` is relative to `-14`; higher values add
  more room. `PartMix.offset_ms` adds per-note human timing spread while leaving notes on song
  markers unshifted.
- The built-in bass voice uses a bright sine-partial upright synthesis rather than a short
  Karplus-Strong pluck so its upper partials carry clearly on small speakers.
- `wav` writes 32-bit float (`audio.encode_wav_f32`) so rests remain exact zero without dither.
- `listen` checks all pitched notes; percussion parts are skipped for the pitch check. Per-bar
  levels are the mean Goertzel strength of each part's notes in that bar. Bar numbers reset at
  every marker, so repeated bar numbers across sections are expected.
- `from_midi` preserves notes, tempo, metres, markers, chord text, programs, volume and pan. A
  MIDI note carries one duration, so quantization (`sounds` vs `length`) is not preserved; chord
  symbols read back have zero length.
- The command line lives in `cli/package.blood`, which declares `ffi: Ffi { symbols: [] }` only so
  its `main` may provide `std.os.Libc`, which `watch.Watch.next_batch` requests; neither package
  contains C code.

## SoundFont 2 player

- The reader checks the RIFF `sfbk` structure, `sdta/smpl` 16-bit data, all nine `pdta` lists and
  their record sizes, and every bag, generator, modulator, instrument, sample and stereo link
  index. Samples stay raw in memory; only zones a note actually plays are rendered.
- Global preset and instrument zones are supported; local zones override globals, preset generators
  add to instrument generators, and key/velocity ranges intersect.
- The player implements key/velocity ranges, root key, coarse/fine/scale tuning, sample offsets,
  loop modes 0, 1 and 3, volume envelope delay/attack/hold/decay/sustain/release (attack linear in
  amplitude; decay and release linear in dB at 100 dB per timecent span per SF2 2.04), initial
  attenuation, two-pole RBJ low-pass filter with velocity-to-filter (-2400c default plus explicit
  `pmod`/`imod` velocity and key cutoff modulators), pan, concave velocity-to-attenuation curve,
  Hermite-4 interpolation, and stereo pairs.
- Left out: modulators other than velocity-to-attenuation and velocity/key-to-filter-cutoff, the
  modulation envelope, LFOs, chorus and reverb sends, exclusive class, fixed keynum/velocity,
  SoundFont 3 / Ogg samples, ROM samples, and instrument-level sample offsets outside the checked
  range.
- Calibration: each SF2 preset is scaled once per render so a held A4 at volume 80 has RMS 0.11
  (-19.17 dBFS) before mix gain; Alda volume maps to MIDI velocity as `round(volume * 127 / 100)`.
- `songs/danse.mix.json` and `songs/danse-hurt.mix.json` reference `GeneralUserGS.sf2` beside the
  mix file. Neither the SoundFont nor rendered WAVs are committed.
