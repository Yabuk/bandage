"use strict";
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const still = matchMedia("(prefers-reduced-motion: reduce)");
const clockText = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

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
      gain.gain.value = name === this.mix ? 1 : 0;
      src.connect(gain).connect(this.ctx.destination);
      src.start(this.started, this.offset);
      this.gains[name] = gain;
      this.nodes.push(src);
    }
    this.playing = true;
  },
  halt() {
    for (const n of this.nodes) n.stop();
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
    b.textContent = player.playing ? "pause" : "play";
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
    stopEditor();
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

// ---- the editor: the package in a worker, loaded when the reader gets near ----
const alda = $("#alda");
const status = $("#ed-status");
const edPlay = $("#ed-play");
let worker = null, job = 0, watchdog = 0, edSource = null, edCtx = null, rollUrl = "";

function fallback(why) {
  $("#editor").hidden = true;
  const note = $("#wasm-note");
  note.hidden = false;
  note.firstChild.textContent = `The editor cannot run here (${why}). Clone the repository and run `;
}
function stopEditor() {
  if (edSource) {
    edSource.onended = null;
    edSource.stop();
    edSource = null;
  }
  edPlay.textContent = "play";
}
function startWorker() {
  worker = new Worker("worker.js");
  worker.onmessage = onReply;
  worker.onerror = () => fallback("the worker did not start");
}
function send(kind) {
  if (!worker) startWorker();
  job += 1;
  clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    worker.terminate();
    worker = null;
    status.textContent = "that took more than 10 seconds and was stopped";
    edPlay.disabled = false;
  }, 10000);
  worker.postMessage({ kind, job, alda: alda.value });
}
function onReply({ data }) {
  if (data.kind === "failed") return fallback(data.why);
  if (data.job !== job) return;
  clearTimeout(watchdog);
  edPlay.disabled = false;
  const box = $("#ed-error");
  // Remarks and roll of the last good text stay, faded, while there is an error.
  $("#editor").classList.toggle("stale", Boolean(data.error));
  if (data.error) {
    const [line, column, ...rest] = data.error.split("\t");
    const known = rest.length > 0;
    box.hidden = false;
    $("p", box).textContent = known ? `line ${line}, column ${column}: ${rest.join(" ")}` : data.error;
    const source = alda.value.split("\n")[Number(line) - 1] ?? "";
    $("pre", box).textContent = known ? `${source}\n${" ".repeat(Math.max(0, Number(column) - 1))}^` : "";
    status.textContent = "not playable yet";
    edPlay.disabled = true;
    return;
  }
  box.hidden = true;
  if (data.kind === "look") {
    const rows = data.remarks.split("\n").filter(Boolean).map(r => r.split("\t"));
    $("#ed-remarks").replaceChildren(...rows.map(([line, bar, kind, message]) => {
      const li = document.createElement("li");
      const where = document.createElement("b");
      where.textContent = `${kind}, line ${line}`;
      const what = document.createElement("span");
      what.textContent = `bar ${bar}: ${message}`;
      li.append(where, what);
      return li;
    }));
    status.textContent = `${data.notes} notes, ${rows.length ? `${rows.length} remark${rows.length > 1 ? "s" : ""}` : "no remarks"}`;
    URL.revokeObjectURL(rollUrl);
    rollUrl = URL.createObjectURL(new Blob([data.svg], { type: "image/svg+xml" }));
    const img = $("#ed-roll");
    img.src = rollUrl;
    img.hidden = false;
  } else {
    const frames = data.pcm.length / 2;
    const buffer = edCtx.createBuffer(2, frames, 48000);
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
    for (let i = 0; i < frames; i++) {
      left[i] = data.pcm[2 * i];
      right[i] = data.pcm[2 * i + 1];
    }
    stopEditor();
    edSource = edCtx.createBufferSource();
    edSource.buffer = buffer;
    edSource.connect(edCtx.destination);
    edSource.onended = stopEditor;
    edSource.start();
    edPlay.textContent = "stop";
    status.textContent = `rendered ${(frames / 48000).toFixed(1)} s in ${(data.ms / 1000).toFixed(1)} s`;
  }
}

let typing = 0;
alda.addEventListener("input", () => {
  clearTimeout(typing);
  stopEditor();
  typing = setTimeout(() => send("look"), 350);
});
edPlay.addEventListener("click", () => {
  if (edSource) return stopEditor();
  edCtx ||= new AudioContext();
  edCtx.resume();
  player.pause();
  buttons();
  settle();
  edPlay.disabled = true;
  status.textContent = "rendering…";
  send("play");
});

function openEditor() {
  if (!window.WebAssembly || !window.Worker) return fallback("this browser has no WebAssembly");
  send("look");
}
if (window.WebAssembly && window.Worker) {
  $("#editor").hidden = false;
  $("#wasm-note").hidden = true;
}
const near = new IntersectionObserver(entries => {
  if (!entries.some(e => e.isIntersecting)) return;
  near.disconnect();
  openEditor();
}, { rootMargin: "300px" });
near.observe($("#write"));
