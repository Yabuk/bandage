// Run with: node web/bench.mjs (after ./web/build.sh)
import fs from "node:fs";

const wasmBytes = fs.readFileSync(new URL("./bandage.wasm", import.meta.url));
const mod = new WebAssembly.Module(wasmBytes);
const inst = new WebAssembly.Instance(mod, {});
const e = inst.exports;
if (typeof e.__wasm_call_ctors === "function") e.__wasm_call_ctors();

const enc = new TextEncoder();
const dec = new TextDecoder();

function withBytes(str, fn) {
  const b = enc.encode(str);
  const p = b.length ? (e.blood_alloc(b.length, 16) >>> 0) : 0;
  if (b.length) new Uint8Array(e.memory.buffer, p, b.length).set(b);
  try { return fn(p, b.length); }
  finally { if (b.length) e.blood_free(p, b.length); }
}

function readErr(ep, cap) {
  const eb = new Uint8Array(e.memory.buffer, ep, cap);
  const z = eb.indexOf(0);
  return dec.decode(eb.subarray(0, z >= 0 ? z : cap));
}

function callStr(fn, alda, cap = 65536) {
  return withBytes(alda, (ap, al) => {
    let outCap = cap;
    const errCap = 512;
    const ep = e.blood_alloc(errCap, 16) >>> 0;
    try {
      for (let i = 0; i < 2; i++) {
        const op = e.blood_alloc(outCap, 16) >>> 0;
        try {
          new Uint8Array(e.memory.buffer, ep, errCap).fill(0);
          const r = fn(ap, al, op, outCap, ep, errCap);
          if (r === -1) throw new Error(readErr(ep, errCap));
          if (r < -1) { outCap = -r; continue; }
          return dec.decode(new Uint8Array(e.memory.buffer, op, r));
        } finally { e.blood_free(op, outCap); }
      }
    } finally { e.blood_free(ep, errCap); }
  });
}

function renderPcm(alda, mixJson) {
  return withBytes(alda, (ap, al) =>
    withBytes(mixJson, (mp, ml) => {
      const errCap = 512;
      const ep = e.blood_alloc(errCap, 16) >>> 0;
      try {
        new Uint8Array(e.memory.buffer, ep, errCap).fill(0);
        const need = e.bandage_render_len(ap, al, mp, ml, ep, errCap);
        if (need < 0) throw new Error(readErr(ep, errCap));
        const pp = e.blood_alloc(need * 4, 16) >>> 0;
        try {
          const got = e.bandage_render(ap, al, mp, ml, pp, need, ep, errCap);
          if (got < 0) throw new Error(readErr(ep, errCap));
          return new Float32Array(e.memory.buffer.slice(pp, pp + got * 4));
        } finally { e.blood_free(pp, need * 4); }
      } finally { e.blood_free(ep, errCap); }
    })
  );
}

const excerpt = `#! metre 3/4
#! chords theme: Gm | Gm | Gm | Gm | Ab | Ab | Ab | Ab | Gm | D
(tempo! 180)
midi-reed-organ "harmonium":
%theme (vol 58)
[o3 b-2./>d2./g2.]*4
[o3 a-2./>c2./e-2.]*4
o3 b-2./>d2./g2. | o3 a2./>d2./f+2. |
midi-celesta "tune":
@theme (vol 78)
o5 g4 g8 b-8 g8 a8 | b-4 a8 b-8 g8 a8 | a8 g8 g8 b-8 g8 a8 | b-4 a8 b-8 g8 a8 |
a-8 r8 a-8 >c8 <a-8 b-8 | >c4 <b-8 >c8 <a-8 >c8 | <b-8 a-8 a-8 >c8 <a-8 b-8 | >c4 <a-8 >c8 <b-8 a-8 |
g2. | f+2. |
midi-accordion "accordion":
@theme (quant 42) (vol 66)
[r4 o4 g4/b-4/>d4 o4 g4/b-4/>d4 |]*4
[r4 o4 a-4/>c4/e-4 o4 a-4/>c4/e-4 |]*4
r4 o4 g4/b-4/>d4 o4 g4/b-4/>d4 | r4 o4 d4/f+4/a4 o4 d4/f+4/a4 |
midi-acoustic-bass "bass":
@theme (vol 72)
o2 g2 r4 | o3 d2 r4 | o2 g2 r4 | o3 d2 r4 |
o3 c2 r4 | o2 a-2 r4 | o3 c2 r4 | o2 a-2 r4 |
o2 g2 r4 | o2 d2 r4 |
`;

const mix = JSON.stringify({
  length_s: 10.0, lufs: -16.0, peak_db: -1.6,
  parts: {
    harmonium: { voice: "harmonium", gain_db: -14 },
    tune: { voice: "celesta", gain_db: 0 },
    accordion: { voice: "accordion", gain_db: -15 },
    bass: { voice: "bass", gain_db: -4 }
  }
});

// Verify parse error reports line and column
try {
  callStr(e.bandage_check, 'midi-celesta "t":\n(vol 150) c4');
  process.exit(1);
} catch (err) {
  if (!err.message.startsWith("2\t6\t")) throw err;
}

const remarks = callStr(e.bandage_check, excerpt);
const notes = callStr(e.bandage_notes, excerpt);
const svg = callStr(e.bandage_roll, excerpt);

const runs = [];
let pcm;
for (let i = 0; i < 4; i++) {
  const t0 = performance.now();
  pcm = renderPcm(excerpt, mix);
  runs.push(performance.now() - t0);
}
console.log(`wasm: ${wasmBytes.length} bytes, imports: ${WebAssembly.Module.imports(mod).length}`);
console.log(`notes: ${notes.trim().split("\n").length}, remarks: ${remarks.trim().split("\n").length}, roll: ${svg.length} bytes`);
console.log(`10 s stereo 48 kHz render (ms): ${runs.map(x => x.toFixed(1)).join(", ")} (samples=${pcm.length})`);
