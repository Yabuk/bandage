# bandage: written music for Blood

A standalone Blood library built on `audio` and `std` (the command line also uses `watch`): write music in a strict subset of
Alda 2, check harmony and ranges, export/import Standard MIDI, draw an SVG piano roll, render to
stereo 48 kHz WAV with built-in or SoundFont 2 voices, and measure the rendered audio against the
notation.

## 1. Notation (Alda 2 subset)

Every file `bandage` accepts is valid Alda 2; unsupported syntax is an error with line and column.

| Feature | Form |
|---|---|
| Parts | `midi-celesta "tune":`, `accordion:`, `midi-oboe "oboe":`; repeating a name continues it |
| Notes, rests | `c`-`b`, `+ - _`, `r`; lengths `4`, `2.`, `1~4`, `350ms`, `2s` |
| Octaves | `o5`, `>`, `<`; default 4 (`c4` = MIDI 60) |
| Chords | `g/b-/>d`; cursor advances by the shortest note |
| Voices | `V1:` ... `V0:` |
| Markers | `%name`, `@name`; markers must be defined before use |
| Variables, repeats | `motif = [ ... ]`, `[ ... ]*4`, `motif*2` |
| Attributes | `(tempo n)`, `(tempo! n)`, `(vol n)`, `(quant n)`, `(pan n)`, `(transpose n)`, `(key-sig "b-")`, `(key-sig! "b-")` |
| Comments, bars | `#` comments, `\|` bar lines checked within 1 ms against `#! metre` |

Directives in `#!` comments (ignored by Alda): `#! metre 3/4` and `#! chords MARK: Gm | Gm | Ab`.
Defaults: tempo 120, volume 54, quantization 90, pan 50.

## 2. Public API

    pub struct Song { parts: Vec<Part>, notes: Vec<Note>, tempo: Vec<Tempo>, metres: Vec<Metre>, marks: Vec<Mark>, chords: Vec<Symbol> }
    pub struct Note { part: u32, at: f64, length: f64, sounds: f64, midi: i32, volume: f32, pan: f32, line: u32 }

    pub fn parse(text: str) -> Song fails { Trouble }
    pub fn to_midi(song: Song) -> Vec<u8>
    pub fn from_midi(bytes: [u8]) -> Song fails { Trouble }
    pub fn check(song: Song) -> Vec<Remark>
    pub fn parse_mix(song: Song, text: str) -> Mix fails { Trouble }
    pub fn render(song: Song, mix: Mix) -> audio.Buffer fails { Trouble }
    pub fn listen(song: Song, wav: audio.Buffer) -> ListenReport
    pub fn roll(song: Song) -> str

All library functions are pure and deterministic; only `cli/main.blood` performs file I/O.

## 3. MIDI

Format 1, 480 ticks per quarter, conductor track for tempo, metre, markers and chord text, one
track per part (percussion on channel 10, at most 15 parts). `from_midi` reads formats 0 and 1,
running status, tempo maps, and velocity-0 note-offs; malformed input returns `Trouble`.

## 4. Mix (`NAME.mix.json`)

Optional per-song JSON controlling `length_s`, `lufs`, `peak_db`, `room` (`small_wood`, `wet_db`),
`tape` (`depth`), `cuts`, `hush`, and per-part `voice`, `gain_db`, `pan`, `cents`, `offset_ms`,
`accent_db`, `ring_last`. Voices are `celesta`, `harmonium`, `accordion`, `bass`, `clicks`, or
`sf2:PATH#PROGRAM` / `sf2:PATH#BANK:PROGRAM`.

## 5. Checks

`check` reports `wrong` (out-of-range notes), `ask` (strong/long non-passing chord tones, semitone
clashes > 0.5 beat, three notes within a third below C3 > 0.5 beat), and `note` (four identical
bars in a row in the leading part, leaps over an octave).

`listen` checks every pitched note with a Hann-windowed Goertzel filter against ±1 semitone (6 dB
margin unless played), integrated LUFS, true peak, sample jumps > 0.5, unexplained silences > 1 s,
and per-part bar levels.
