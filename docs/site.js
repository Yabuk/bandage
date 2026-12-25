"use strict";
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const still = matchMedia("(prefers-reduced-motion: reduce)");
const clockText = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/// Fade a sound out and stop it.
function hush(ctx, src, fade) {
  const t = ctx.currentTime;
  fade.gain.cancelScheduledValues(t);
  fade.gain.setValueAtTime(fade.gain.value, t);
  fade.gain.linearRampToValueAtTime(0, t + 0.03);
  src.stop(t + 0.035);
}

// ---- one player for the page: both mixes run together, a switch only moves two gains ----
const LENGTH = 42;
const player = {
  ctx: null, buffers: null, loading: null, nodes: [], gains: {}, mix: "before",
  playing: false, offset: 0, started: 0,
  time() {
    if (!this.playing) return this.offset;
    return Math.min(LENGTH, this.offset + Math.max(0, this.ctx.currentTime - this.started));
  },
  async load() {
    this.ctx ||= new AudioContext();
    await this.ctx.resume();
    this.loading ||= Promise.all(["hurt", "good"].map(async name => {
      const res = await fetch(`media/${name}.mp3`);
      if (!res.ok) throw new Error(`${res.status}`);
      return this.ctx.decodeAudioData(await res.arrayBuffer());
    })).then(([before, after]) => { this.buffers = { before, after }; })
      .catch(err => { this.loading = null; throw err; });
    await this.loading;
  },
  start(at) {
    this.halt();
    this.offset = at >= LENGTH - 0.05 ? 0 : at;
    this.started = this.ctx.currentTime + 0.03;
    for (const name of ["before", "after"]) {
      const src = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      src.buffer = this.buffers[name];
      // In and out over a few milliseconds, so that a jump or a pause never clicks.
      const fade = this.ctx.createGain();
      fade.gain.setValueAtTime(0, this.started);
      fade.gain.linearRampToValueAtTime(1, this.started + 0.015);
      gain.gain.value = name === this.mix ? 1 : 0;
      src.connect(gain).connect(fade).connect(this.ctx.destination);
      src.start(this.started, this.offset);
      this.gains[name] = gain;
      this.nodes.push([src, fade]);
    }
    this.playing = true;
  },
  halt() {
    for (const [src, fade] of this.nodes) hush(this.ctx, src, fade);
    this.nodes = [];
  },
  pause() {
    if (!this.playing) return;
    this.offset = this.time();
    this.playing = false;
    this.halt();
  },
  hear(name) {
    this.mix = name;
    if (!this.playing) return;
    const t = this.ctx.currentTime;
    for (const [key, gain] of Object.entries(this.gains)) {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(key === name ? 1 : 0, t + 0.03);
    }
  },
  seek(at) {
    if (this.playing) this.start(at);
    else this.offset = at;
  },
};

const playButtons = $$(".play");
const seekers = $$(".seek");
const clocks = $$(".clock");
let song = null;

// ---- the hero video follows the player's position ----
const video = $("#box");
const stage = $(".stage");
function wakeVideo() {
  if (still.matches || video.dataset.awake) return;
  video.dataset.awake = "1";
  for (const s of $$("source", video)) s.src = s.dataset.src;
  video.addEventListener("loadeddata", () => stage.classList.add("moving"), { once: true });
  video.load();
}
function followVideo() {
  if (still.matches || !video.dataset.awake || video.readyState < 1) return;
  const t = Math.min(player.time(), (video.duration || LENGTH) - 0.04);
  if (player.playing) {
    if (video.paused) video.play().catch(() => {});
    if (Math.abs(video.currentTime - t) > 0.12 && !video.seeking) video.currentTime = t;
  } else {
    if (!video.paused) video.pause();
    if (Math.abs(video.currentTime - t) > 0.04 && !video.seeking) video.currentTime = t;
  }
}

// ---- drawing: the punched reel and the piano roll ----
const reel = $("#reel");
const roll = $("#roll");
function fit(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight, k = devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) {
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
  }
  const g = canvas.getContext("2d");
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, w, h);
  return [g, w, h];
}
let pitchLo = 0, pitchHi = 1;
function drawReel(t) {
  const [g, w, h] = fit(reel);
  g.fillStyle = "#e4c7a8";
  g.beginPath();
  g.roundRect(0, 0, w, h, h / 2);
  g.fill();
  if (!song) return;
  const x = s => 22 + (s / LENGTH) * (w - 44);
  g.fillStyle = "#f3e6d3";
  g.fillRect(x(0), 2, x(t) - x(0), h - 4);
  g.fillStyle = "#4a3127";
  for (const n of song.notes) {
    g.beginPath();
    g.arc(x(n[1]), h - 9 - ((n[3] - pitchLo) / (pitchHi - pitchLo)) * (h - 18), w < 500 ? 1.3 : 2, 0, 7);
    g.fill();
  }
  g.fillStyle = "#a90f2b";
  g.fillRect(x(t) - 1.5, 0, 3, h);
}
function drawRoll(t) {
  const [g, w, h] = fit(roll);
  if (!song) return;
  const pad = 14;
  const x = s => pad + (s / LENGTH) * (w - 2 * pad);
  const row = (h - 2 * pad) / (pitchHi - pitchLo + 1);
  const y = m => pad + (pitchHi - m) * row;
  g.fillStyle = "#efe6da";
  for (let m = pitchLo; m <= pitchHi; m++) if (m % 12 === 0) g.fillRect(pad, y(m), w - 2 * pad, row);
  const which = player.mix === "before" ? 5 : 4;
  for (const marked of [0, 1]) {
    for (const n of song.notes) {
      if (n[which] !== marked) continue;
      const left = x(n[1]), wide = Math.max(3, x(n[1] + n[2]) - left - 1.5);
      const sounding = player.playing && t >= n[1] && t < n[1] + n[2];
      g.fillStyle = marked ? "#a90f2b" : sounding ? "#2a1c17" : "#9d7a63";
      g.fillRect(left, y(n[3]) + 1, wide, row - 2);
      if (marked) {
        g.strokeStyle = "#a90f2b";
        g.lineWidth = 1.5;
        g.strokeRect(left - 2, y(n[3]) - 1.5, wide + 4, row + 3);
      }
    }
  }
  g.fillStyle = "#2a1c17";
  g.fillRect(x(t) - 1, 0, 2, h);
  const box = $("#rollbox");
  if (player.playing && box.scrollWidth > box.clientWidth) box.scrollLeft = x(t) - box.clientWidth * 0.4;
}

function paint() {
  const t = player.time();
  drawReel(t);
  drawRoll(t);
  for (const c of clocks) c.textContent = clockText(t);
  for (const s of seekers) {
    s.value = t.toFixed(1);
    s.setAttribute("aria-valuetext", `${Math.round(t)} seconds`);
  }
}
let frame = 0;
function tick() {
  if (player.playing && player.time() >= LENGTH) {
    player.pause();
    player.offset = LENGTH;
    buttons();
  }
  paint();
  followVideo();
  cancelAnimationFrame(frame);
  if (player.playing) frame = requestAnimationFrame(tick);
}
/// One picture of everything after the player stopped or jumped.
function settle() {
  paint();
  followVideo();
}
function buttons() {
  for (const b of playButtons) {
    b.textContent = player.playing ? "pause" : b.dataset.play === "after" && b.closest(".actions") ? "play the box" : "play";
    b.setAttribute("aria-label", player.playing ? "Pause" : b.dataset.play === "after" ? "Play the piece" : "Play the mix that is selected");
  }
}

for (const b of playButtons) {
  b.addEventListener("click", async () => {
    if (player.playing) {
      player.pause();
      buttons();
      return tick();
    }
    // The box plays the piece as it should sound, and the switch below shows it.
    if (b.dataset.play === "after") setMix("after");
    wakeVideo();
    b.textContent = "loading";
    try {
      await player.load();
    } catch {
      buttons();
      b.textContent = "no sound";
      return;
    }
    quiet();
    player.start(player.offset);
    buttons();
    tick();
  });
}
for (const s of seekers) {
  s.addEventListener("input", () => {
    wakeVideo();
    player.seek(Number(s.value));
    settle();
  });
  // Arrows move two seconds, not a tenth.
  s.addEventListener("keydown", e => {
    const step = { ArrowLeft: -2, ArrowDown: -2, ArrowRight: 2, ArrowUp: 2 }[e.key];
    if (!step) return;
    e.preventDefault();
    wakeVideo();
    player.seek(Math.max(0, Math.min(LENGTH, player.time() + step)));
    settle();
  });
}
roll.addEventListener("click", e => {
  const box = roll.getBoundingClientRect();
  player.seek(Math.max(0, Math.min(LENGTH, ((e.clientX - box.left - 14) / (box.width - 28)) * LENGTH)));
  settle();
});

function setMix(name) {
  player.hear(name);
  for (const b of $$("[data-mix]")) b.setAttribute("aria-pressed", String(b.dataset.mix === name));
  for (const p of $$("[data-print]")) p.classList.toggle("on", p.dataset.print === name);
  paint();
}
for (const b of $$("[data-mix]")) b.addEventListener("click", () => setMix(b.dataset.mix));

$("#transport").hidden = false;
$$(".play, .seek, .switch, .switchrow .clock, #roll, .key").forEach(el => (el.hidden = false));
setMix("before");
addEventListener("resize", paint);
fetch("data/danse.json").then(r => r.json()).then(data => {
  song = data;
  const all = data.notes.map(n => n[3]);
  pitchLo = Math.min(...all);
  pitchHi = Math.max(...all);
  paint();
});

// ---- the editors: the package in a worker, loaded when the reader gets near ----
let worker = null, asked = 0;
const waiting = new Map();
/// Ask the package one thing. A question that takes over 10 seconds is given up.
function ask(kind, alda) {
  if (!worker) {
    worker = new Worker("worker.js");
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id);
      if (!w) return;
      waiting.delete(data.id);
      clearTimeout(w.timer);
      if (data.failed) w.reject(Object.assign(new Error(data.failed), { gone: true }));
      else if (data.error !== undefined) w.reject(new Error(data.error));
      else w.resolve(data);
    };
    worker.onerror = () => drop("the package did not start", true);
  }
  return new Promise((resolve, reject) => {
    const id = ++asked;
    // Every question queued before this one gets its time too.
    const timer = setTimeout(() => drop("that took more than 10 seconds and was stopped"), 10000 + 3000 * waiting.size);
    waiting.set(id, { resolve, reject, timer });
    worker.postMessage({ id, kind, alda });
  });
}
function drop(why, gone = false) {
  worker?.terminate();
  worker = null;
  for (const w of waiting.values()) {
    clearTimeout(w.timer);
    w.reject(Object.assign(new Error(why), { gone, slow: true }));
  }
  waiting.clear();
}

/// What the parser says, in plain words.
function plain(message) {
  const quoted = message.match(/"([^"]*)"/)?.[1] ?? "";
  if (/unknown instrument/.test(message)) return `There is no instrument called “${quoted}”. Try music-box, accordion, reed-organ or upright-bass.`;
  if (/needs a part|expected a part|expected : after/.test(message)) return "Say who plays first: an instrument and a colon, like music-box:";
  if (/unknown word|not a note or rest|empty note/.test(message)) return `“${quoted}” means nothing here. Notes are the letters a to g, and r is a rest.`;
  if (/not a note length|unknown length|length must/.test(message)) return `“${quoted}” has a length I cannot read. After a note write 1, 2, 4 or 8.`;
  if (/missing \)/.test(message)) return "A bracket was opened with ( and never closed.";
  if (/missing \]/.test(message)) return "A bracket was opened with [ and never closed.";
  if (/note -?\d+ is outside/.test(message)) return "That note is too high or too low for any instrument.";
  return message;
}

let now = null; // the editor's sound that is playing: { editor, src, fade, from }
let edCtx = null;
function quiet() {
  if (!now) return;
  const { editor, src, fade } = now;
  now = null;
  src.onended = null;
  hush(edCtx, src, fade);
  editor.button.textContent = "play";
  editor.draw();
}

class Editor {
  constructor(root) {
    this.root = root;
    this.text = $("textarea", root);
    this.canvas = $("canvas.punch", root);
    this.button = $(".go", root);
    this.status = $(".say-status", root);
    this.error = $(".error", root);
    this.notes = [];
    this.lost = new Set();
    this.version = 0;
    this.seen = false;
    this.canvas.hidden = false;
    this.button.hidden = false;
    this.text.addEventListener("input", () => this.changed());
    this.text.addEventListener("keydown", e => {
      if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      this.button.click();
    });
    this.button.addEventListener("click", () => (now?.editor === this ? quiet() : this.play()));
    this.grow();
    this.draw();
  }
  grow() {
    this.text.style.height = "auto";
    this.text.style.height = `${this.text.scrollHeight + 2}px`;
  }
  changed() {
    this.version += 1;
    this.lost = new Set();
    this.grow();
    clearTimeout(this.typing);
    this.typing = setTimeout(() => this.look(), 160);
  }
  fail(err) {
    if (err.gone) return noEditor(err.message);
    if (err.slow) {
      this.status.textContent = err.message;
      return;
    }
    const [line, column, ...rest] = err.message.split("\t");
    const known = rest.length > 0;
    this.error.hidden = false;
    this.root.classList.add("stale");
    $("p", this.error).textContent = known ? `Line ${line}: ${plain(rest.join(" "))}` : err.message;
    const source = this.text.value.split("\n")[Number(line) - 1] ?? "";
    // A window round the spot, so the caret stays under it on a narrow screen.
    const at = Math.max(0, Number(column) - 1), start = Math.max(0, at - 22);
    $("pre", this.error).textContent = known ? `${source.slice(start, start + 30)}\n${" ".repeat(at - start)}^` : "";
    this.status.textContent = "";
  }
  async look() {
    const version = this.version;
    try {
      const data = await ask("look", this.text.value);
      if (version !== this.version) return;
      this.error.hidden = true;
      this.root.classList.remove("stale");
      this.notes = data.notes;
      this.status.textContent = data.notes.length ? "" : "Nothing to play yet.";
      this.draw();
      this.looked(data);
    } catch (err) {
      if (version === this.version) this.fail(err);
    }
  }
  looked() {}
  async play() {
    const version = this.version;
    edCtx ||= new AudioContext();
    edCtx.resume();
    player.pause();
    buttons();
    settle();
    this.button.textContent = "wait";
    try {
      const data = await ask("play", this.text.value);
      this.button.textContent = "play";
      // The text moved on while it rendered: play what is there now.
      if (version !== this.version) return this.play();
      this.error.hidden = true;
      this.notes = data.notes;
      this.lost = new Set(data.lost.map(l => l.index));
      const frames = data.pcm.length / 2;
      if (!frames || !data.notes.length) {
        this.status.textContent = "Nothing to play yet.";
        return;
      }
      const buffer = edCtx.createBuffer(2, frames, 48000);
      const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
      for (let i = 0; i < frames; i++) {
        left[i] = data.pcm[2 * i];
        right[i] = data.pcm[2 * i + 1];
      }
      quiet();
      player.pause();
      const src = edCtx.createBufferSource(), fade = edCtx.createGain();
      src.buffer = buffer;
      src.connect(fade).connect(edCtx.destination);
      src.onended = quiet;
      src.start();
      now = { editor: this, src, fade, from: edCtx.currentTime };
      this.button.textContent = "stop";
      const names = data.lost.slice(0, 3).map(l => `${l.part} ${l.name.toLowerCase()}`).join(", ");
      this.status.textContent = !data.lost.length ? "Every note can be heard."
        : `${data.lost.length} ${data.lost.length > 1 ? "notes get" : "note gets"} lost: ${names}${data.lost.length > 3 ? " and more" : ""}. Marked red.`;
      this.follow();
    } catch (err) {
      this.button.textContent = "play";
      this.fail(err);
    }
  }
  follow() {
    if (now?.editor !== this) return;
    this.draw();
    requestAnimationFrame(() => this.follow());
  }
  /// The strip: as far along as a note's time, as high as its pitch.
  draw() {
    const [g, w, h] = fit(this.canvas);
    if (!w) return;
    g.fillStyle = "#e4c7a8";
    g.beginPath();
    g.roundRect(0, 0, w, h, 14);
    g.fill();
    g.strokeStyle = "#c9a582";
    g.lineWidth = 1.4;
    g.setLineDash([7, 5]);
    g.beginPath();
    g.moveTo(12, 7); g.lineTo(w - 12, 7);
    g.moveTo(12, h - 7); g.lineTo(w - 12, h - 7);
    g.stroke();
    g.setLineDash([]);
    const notes = this.notes.filter(n => n.midi > 1 || !/perc/.test(n.part));
    const end = Math.max(1, ...notes.map(n => n.at + n.length));
    const low = Math.min(...notes.map(n => n.midi));
    const high = Math.max(low + 12, ...notes.map(n => n.midi));
    const pace = Math.min(90, (w - 40) / end);
    const radius = Math.max(1.6, Math.min(4.5, pace / 9));
    this.notes.forEach((n, i) => {
      const x = 20 + radius + n.at * pace, y = h - 15 - ((n.midi - low) / (high - low)) * (h - 30);
      const lost = this.lost.has(i);
      g.fillStyle = lost ? "#a90f2b" : "#4a3127";
      g.beginPath();
      g.arc(x, y, radius, 0, 7);
      g.fill();
      if (lost) {
        g.strokeStyle = "#a90f2b";
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(x, y, radius + 3, 0, 7);
        g.stroke();
      }
    });
    if (now?.editor === this) {
      const x = 20 + (edCtx.currentTime - now.from) * pace;
      g.fillStyle = "#a90f2b";
      g.fillRect(x, 0, 2, h);
    }
    this.canvas.setAttribute("aria-label", `The plaster strip, punched with ${this.notes.length} holes`);
  }
}

// ---- step four also feeds "one page, many things" ----
let tilesSeen = false;
let tune = $("#step-d").value, rollUrl = "", pictured = "";
function picture(img, svg, old) {
  URL.revokeObjectURL(old);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  img.src = url;
  img.hidden = false;
  return url;
}
let sound = null;
async function paintTiles() {
  const text = tune;
  if (text === pictured) return;
  pictured = text;
  try {
    const look = await ask("look", text);
    const play = await ask("play", text);
    if (text !== tune) return;
    rollUrl = picture($("#tune-roll"), look.roll, rollUrl);
    sound = play.pcm;
    drawWave();
    for (const b of $$("#get-wav, #get-midi")) b.hidden = b.disabled = false;
  } catch {
    pictured = "";
  }
}
function drawWave() {
  if (!sound) return;
  const canvas = $("#tune-wave");
  canvas.hidden = false;
  const [g, w, h] = fit(canvas);
  g.fillStyle = "#8a5d47";
  const per = Math.floor(sound.length / Math.max(1, Math.floor(w / 3)));
  for (let x = 0, i = 0; x < w - 2 && i < sound.length; x += 3, i += per) {
    let top = 0;
    for (let j = i; j < i + per && j < sound.length; j += 2) top = Math.max(top, Math.abs(sound[j]));
    const tall = Math.max(1, top * h * 0.95);
    g.fillRect(x, (h - tall) / 2, 2, tall);
  }
}
function save(name, type, bytes) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/// 16-bit stereo WAV.
function wav(pcm) {
  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const tag = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  tag(0, "RIFF"); view.setUint32(4, 36 + pcm.length * 2, true); tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, 48000, true); view.setUint32(28, 192000, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true);
  tag(36, "data"); view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return view.buffer;
}
$("#get-wav").addEventListener("click", () => save("tune.wav", "audio/wav", wav(sound)));
$("#get-midi").addEventListener("click", async () => {
  const { midi } = await ask("midi", tune);
  save("tune.mid", "audio/midi", midi);
});

// ---- the large editor, its pieces and the link to share ----
const PIECES = {
  tune: null,
  lullaby: `#! metre 3/4
(tempo! 90)
music-box:
o5 r4 r e8 e | g2 e8 e | g2 e8 g | >c4 <b4. a8 |
a4 g d8 e | f4 d d8 e | f2 d8 f | b8 a g4 b | >c2.
reed-organ:
r2. | o4 c2. | c | c | f | d | d | d | e
upright-bass:
r2. | o3 c4 r r | c r r | c r r | f r r |
d r r | g r r | g r r | c r r`,
  waltz: `#! metre 3/4
(tempo! 160)
music-box:
o5 e4 g >c | <b2 g4 | a4 f a | g2. |
f4 a >d | c2 <a4 | g4 b d | c2.
upright-bass:
o3 c4 r r | g r r | f r r | c r r |
d r r | f r r | g r r | c r r
accordion:
r4 e/g e/g | r d/g d/g | r f/a f/a | r e/g e/g |
r f/a f/a | r f/a f/a | r d/g d/g | r e/g e/g`,
  danse: `#! metre 3/4
(tempo! 108)
# midnight: the clock strikes twelve
reed-organ:
r2. | (vol 56) o3 f+2./a2./>d2. |
<f+2./a2./>d2. | <f+2./a2./>d2. |
%tritone (tempo! 168)
r2. | r | r | r2 o3 f+4/a4/>d4 |
music-box:
o5 d4 d d | d d d | d d d | d d d |
# then the fiddle tunes up
violin:
@tritone
o4 a2./>e-2. | <g2./>d2. |
<a8/>e-8 <a8/>e-8 <a4/>e-4 r4 |
<a4/>e-4 r <d4/f+4/a4 |`,
};

function pack(text) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function unpack(hash) {
  if (!hash.startsWith("#t=") || hash.length > 12000) return null;
  try {
    const raw = atob(hash.slice(3).replaceAll("-", "+").replaceAll("_", "/"));
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(raw, c => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

let big = null;
const editors = [];
function noEditor(why) {
  quiet();
  for (const el of $$(".go, .punch:is(canvas), #editor")) el.hidden = true;
  for (const note of [$("#wasm-note"), $("#write-note")]) {
    note.hidden = false;
    note.textContent = `The editors cannot run here (${why}).`;
  }
}

if (window.WebAssembly && window.Worker) {
  $("#wasm-note").hidden = true;
  $("#write-note").hidden = true;
  $("#editor").hidden = false;
  for (const el of $$(".step")) editors.push(new Editor(el));
  editors[3].looked = function () {
    tune = this.text.value;
    clearTimeout(this.later);
    if (tilesSeen) this.later = setTimeout(paintTiles, 600);
  };

  const shared = unpack(location.hash);
  $("#alda").value = shared ?? tune;
  big = new Editor($("#big"));
  editors.push(big);
  let bigRoll = "";
  big.looked = data => {
    bigRoll = picture($("#ed-roll"), data.roll, bigRoll);
    $("#ed-remarks").replaceChildren(...data.remarks.slice(0, 8).map(r => {
      const li = document.createElement("li");
      const where = document.createElement("b");
      where.textContent = `line ${r.line}`;
      const what = document.createElement("span");
      what.textContent = `bar ${r.bar}: ${r.message}`;
      li.append(where, what);
      return li;
    }));
  };
  const pick = name => {
    quiet();
    for (const b of $$("[data-piece]")) b.setAttribute("aria-pressed", String(b.dataset.piece === name));
    $("#alda").value = PIECES[name] ?? tune;
    $("#link").hidden = true;
    big.changed();
  };
  for (const b of $$("[data-piece]")) b.addEventListener("click", () => pick(b.dataset.piece));
  if (shared !== null) for (const b of $$("[data-piece]")) b.setAttribute("aria-pressed", "false");

  $("#share").addEventListener("click", async () => {
    history.replaceState(null, "", `#t=${pack($("#alda").value)}`);
    const field = $("#link");
    field.value = location.href;
    field.hidden = false;
    try {
      await navigator.clipboard.writeText(location.href);
      big.status.textContent = "Link copied.";
    } catch {
      field.select();
      big.status.textContent = "Copy the link below.";
    }
  });
  addEventListener("hashchange", () => {
    const text = unpack(location.hash);
    if (text === null) return;
    $("#alda").value = text;
    big.changed();
    $("#write").scrollIntoView();
  });

  // Each part of the page wakes the package only when it comes into view.
  const wake = (el, fn) => {
    const seen = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      seen.disconnect();
      fn();
    }, { rootMargin: "200px" });
    seen.observe(el);
  };
  for (const editor of editors) wake(editor.root, () => editor.look());
  wake($("#page"), () => {
    tilesSeen = true;
    paintTiles();
  });
  if (shared !== null) $("#write").scrollIntoView();
}
addEventListener("resize", () => {
  for (const e of editors) {
    e.grow();
    e.draw();
  }
  drawWave();
});
