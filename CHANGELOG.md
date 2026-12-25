# Changelog

All notable changes to this project are documented in this file. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
[0.x versions](README.md#versions).

## [Unreleased]

## [0.1.0] - 2026-12-25

### Added

- A strict subset of Alda 2 as plain text, reporting unsupported syntax with line and column:
  parts, notes and rests, octaves, chords, voices, markers, variables and repeats, tempo,
  volume, quantization, pan, transpose and key-signature attributes, and `#! metre` and
  `#! chords` directives.
- Notation checks with `wrong`, `ask` and `note` remarks for instrument ranges, strong or long
  non-chord tones, semitone clashes, crowded low notes, four identical bars in a row and leaps
  over an octave.
- Standard MIDI file writing and reading (formats 0 and 1, running status, tempo maps and
  velocity-zero note-offs), and a notes table with bars, parts, note names and chord symbols.
- An SVG piano roll, and stereo 48 kHz float WAV rendering with five built-in voices
  (`celesta`, `harmonium`, `accordion`, `bass`, `clicks`), a JSON mix format with levels, room,
  tape depth, cuts and per-part settings, and a SoundFont 2 player covering key and velocity
  ranges, tuning, loops, envelopes, a low-pass filter, velocity attenuation, pan and stereo
  pairs.
- Audio measurement and `listen` checks: buried notes below the notation, integrated LUFS,
  true peak, clicks, unexplained silences and per-part bar levels.
- A command line with `check`, `notes`, `midi`, `presets`, `wav`, `listen`, `roll` and `watch`,
  and a WebAssembly build exposing the pure core through C-ABI exports, including MIDI output and
  buried-note reporting.
- A public Blood API: `parse`, `check`, `to_midi`, `from_midi`, `roll`, `parse_mix`, `render`,
  `listen`, and SoundFont loading and attachment.
- A demo arrangement with plain, mixed and intentionally hurt mix files, a rendered piano roll
  in `docs/`, and tests for notation, MIDI, checks, roll, mix, SoundFont, listening and the
  WebAssembly exports.
