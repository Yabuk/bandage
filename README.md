# Bandage

Written music for [Blood](https://blood-lang.org): a strict subset of Alda 2 as plain text, Standard
MIDI in and out, harmony and mix checks, an SVG piano roll, five built-in voices, and a SoundFont 2
player. Its library runs on Blood's own `audio` and `std` packages, its command line also uses
`watch`, and it has no C code of its own.

![Piano roll of Danse macabre](docs/danse-roll.svg)

## Install

Add the package to a Blood project with:

```sh
blood pkg add github:Yabuk/bandage@v0.1.0 --caps .Fs
```

Then add the grant for its `audio` dependency to `package.blood` or `workspace.blood` and run
`blood pkg lock`:

```blood
grants: [
    Grant { via: ["bandage", "audio"], caps: [.Fs] },
]
```

## Versions

The package is in `0.x`: a minor version may break the interface and says what changed in the
changelog. A patch release only mends.

## Try it

You need Blood 0.0.19 and Clang. From this folder, without any SoundFont:

```sh
blood test .
blood run bandage.main --release -- check songs/danse.alda
blood run bandage.main --release -- wav songs/danse.alda danse.wav --mix songs/danse-plain.mix.json
blood run bandage.main --release -- listen songs/danse.alda danse.wav --mix songs/danse-plain.mix.json
blood run bandage.main --release -- roll songs/danse.alda danse.svg
```

To see the mix check catch buried parts ("before and after the bandage"):

```sh
blood run bandage.main --release -- listen songs/danse.alda --mix songs/danse-hurt.mix.json
```

Commands:

```
bandage check   FILE                        notation remarks: ranges, harmony, crowding, repetition
bandage notes   FILE                        table of bars, parts, note names and chord symbols
bandage midi    FILE [OUT]                  write Standard MIDI; `notes` and `check` also read `.mid`
bandage presets FILE.sf2                    list bank, program and name of every SoundFont preset
bandage wav     FILE [OUT] [--mix MIX] [--solo PART] [--from MARK] [--to MARK]
bandage listen  FILE [WAV] [--mix MIX]      measure a WAV against its notation; exit 1 on remarks
bandage roll    FILE [OUT.svg]              write an SVG piano roll
bandage watch   FILE [OUT]                  render again after every save; errors keep the last WAV
```

Exit codes: `0` good, `1` remarks, `2` wrong use, `3` file or parse trouble.

## The checks

`check` reads the notation and reports `wrong`, `ask` and `note` with line and bar numbers: notes
outside an instrument's range, non-passing strong/long notes outside `#! chords`, two parts a
semitone apart or three low notes within a third for more than half a beat, four identical bars in a
row in the leading part, and leaps over an octave.

`listen` measures a rendered WAV against its notation: for every pitched note it checks with a
Hann-windowed Goertzel filter whether the fundamental stands at least 6 dB above adjacent semitones
(unless those semitones are also played), and reports buried notes by part, integrated LUFS, true
peak, clicks (sample jumps over 0.5), unexplained silences over 1 s, and per-part bar levels.

On `songs/danse.alda` with GeneralUser GS, comparing the intentionally bad mix
(`songs/danse-hurt.mix.json`, reeds buried and everything centered) against `songs/danse.mix.json`:

```text
# Before the bandage (songs/danse-hurt.mix.json):
notes: 421 checked 378, buried 55
buried by part: fiddle 3 harmonium 24 accordion 23 oboe 4 bass 1
loudness: -16.01 LUFS
true peak: -1.70 dBTP
clicks: 0

# After the bandage (songs/danse.mix.json):
notes: 421 checked 378, buried 15
buried by part: tune 4 bass 5 harmonium 3 oboe 3
loudness: -16.00 LUFS
true peak: -1.70 dBTP
clicks: 0
```

## The Alda subset

Every accepted file is valid Alda 2; unsupported constructs are errors with line and column.

| Form | Example |
|---|---|
| Parts | `midi-music-box "tune":`, `accordion:`, `midi-oboe "oboe":` |
| Notes, rests | `c`–`b`, `+ - _`, `r`; lengths `4`, `2.`, `1~4`, `350ms`, `2s` |
| Octaves, chords | `o5`, `>`, `<`, `g4/b-4/>d4` |
| Voices, markers | `V1:` … `V0:`, `%theme`, `@theme` |
| Variables, repeats | `bar = [g8 b-8 g8 a8]`, `[bar]*2`, `bar*2` |
| Attributes | `(tempo! 180)`, `(vol 72)`, `(quant 92)`, `(pan 40)`, `(transpose 0)`, `(key-sig! "b- e-")` |
| Directives | `#! metre 3/4`, `#! chords theme: Gm \| Gm \| Ab` |

Defaults follow Alda: tempo 120, volume 54, quantization 90, pan 50, octave 4.

## Using it from Blood

With `bandage` installed (see [Install](#install)):

```blood
let song = bandage.parse(text)?           // Song { parts, notes, tempo, metres, marks, chords }
let remarks = bandage.check(song)         // Vec<Remark> with line, bar, kind, message
let midi = bandage.to_midi(song)          // Vec<u8>; bandage.from_midi(bytes)?
let svg = bandage.roll(song)              // SVG piano roll
let mix = bandage.parse_mix(song, json)?  // then sf2_load_mix / sf2_attach for SoundFonts
let wav = bandage.render(song, mix)?      // audio.Buffer (48 kHz stereo)
let report = bandage.listen(song, wav)    // buried notes, LUFS, true peak, clicks, levels
```

Parsing, checking, MIDI, roll generation, rendering, listening and SoundFont playback are pure and
deterministic; only `cli/main.blood` touches the filesystem.

## SoundFonts and the demo

All tests and `songs/danse-plain.mix.json` run with the five built-in voices (`celesta`,
`harmonium`, `accordion`, `bass`, `clicks`). If `songs/danse.mix.json` is rendered without a
SoundFont present, the CLI falls back to built-in voices with a notice.

To hear the sampled mixes (`songs/danse.mix.json` and `songs/danse-hurt.mix.json`), download
GeneralUser GS from [S. Christian Collins' website](https://www.schristiancollins.com/generaluser.php)
and place `GeneralUserGS.sf2` in `songs/`. GeneralUser GS v2.0.3 (License v2.0) allows free private
and commercial music creation, use in software projects, and modifying or repackaging the bank,
while noting that some contained samples came from older free SoundFont sites whose original
provenance cannot be 100% verified.

`songs/danse.alda` is a 42 s arrangement of Camille Saint-Saëns' *Danse macabre*, Op. 40 (1874;
composer died 1921, public domain), taken bar by bar from the 1890 Paris A. Durand & Fils edition
(Henri Cramer, d. 1877, Plate D. et F. 2288; digitized by the University of Toronto Faculty of
Music Library on the [Internet Archive](https://archive.org/details/31761041546243)).

## WebAssembly

The pure core (`parse`, `check`, `notes`, `roll`, `to_midi`, `render` with built-in voices, and
`listen` on what it rendered) compiles to a
standalone `wasm32-unknown-unknown` module with zero host imports:

```sh
./web/build.sh
node web/bench.mjs
```

Measured with Blood 0.0.19 (`--release`) and Node 22:

- `docs/bandage.wasm` (built by `web/build.sh`): 602 KB raw (213 KB gzipped), zero imports.
- 10 s stereo 48 kHz render (4 built-in parts, room, tape wobble, LUFS mastering): 1.27 s.
- `web/index.html` is a bare page (Alda textarea, mix JSON, Check, Roll, Play) using Web Audio.

For sampled playback in a browser, a five-notes-per-instrument SoundFont subset of the six band
instruments (`Music Box`, `Reed Organ`, `Italian Accordion`, `Pizzicato Strings`, `Violin`, `Oboe`)
measures ~810 KB raw (~660 KB gzipped) when deduplicating shared reed samples, or ~303 KB raw
(~196 KB gzipped) for four core voices. GeneralUser GS License v2.0 permits repackaging the bank,
but because some of its samples have unverified third-party provenance, any shipped web bank should
either be supplied by the user or recorded from cleanly licensed (e.g. CC0) sources.

## Limits

- Alda subset omits cram, alternate endings, instrument groups, named dynamics and general Lisp.
- SoundFont 2 player implements key/velocity ranges, tuning, loops (modes 0, 1, 3), dB-linear
  volume decay/release, two-pole low-pass filter, velocity-to-attenuation, velocity/key-to-filter
  modulators, pan and stereo pairs; it omits modulation envelopes, LFOs, chorus/reverb sends,
  exclusive class, SoundFont 3 / Ogg samples and ROM samples (details in `NOTES.md`).
- `wav` writes 32-bit float stereo WAV at 48 kHz so silent rests stay exact zero without dither.
- `listen` flags short low-register plucked notes more readily because a short Goertzel window
  cannot separate adjacent semitones below ~110 Hz by more than 6 dB.

## License

[MIT](LICENSE).
