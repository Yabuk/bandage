"use strict";
// bandage itself, as WebAssembly, off the page's thread.
const enc = new TextEncoder(), dec = new TextDecoder();
let wasm = null;
const ready = (async () => {
  const res = await fetch("bandage.wasm");
  if (!res.ok) throw new Error("bandage.wasm is missing");
  const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), {});
  wasm = instance.exports;
  wasm.__wasm_call_ctors?.();
})();

const ERR = 512;
function withText(text, fn) {
  const bytes = enc.encode(text);
  const p = bytes.length ? wasm.blood_alloc(bytes.length, 16) >>> 0 : 0;
  if (bytes.length) new Uint8Array(wasm.memory.buffer, p, bytes.length).set(bytes);
  try { return fn(p, bytes.length); } finally { if (bytes.length) wasm.blood_free(p, bytes.length); }
}
function withErr(fn) {
  const p = wasm.blood_alloc(ERR, 16) >>> 0;
  new Uint8Array(wasm.memory.buffer, p, ERR).fill(0);
  const read = () => {
    const bytes = new Uint8Array(wasm.memory.buffer, p, ERR);
    const end = bytes.indexOf(0);
    return dec.decode(bytes.slice(0, end < 0 ? ERR : end));
  };
  try { return fn(p, read); } finally { wasm.blood_free(p, ERR); }
}
function textOf(fn, alda) {
  return withText(alda, (ap, al) => withErr((ep, readError) => {
    let cap = 1 << 16;
    for (;;) {
      const op = wasm.blood_alloc(cap, 16) >>> 0;
      try {
        const r = fn(ap, al, op, cap, ep, ERR);
        if (r === -1) throw new Error(readError());
        if (r >= 0) return dec.decode(new Uint8Array(wasm.memory.buffer, op, r).slice());
      } finally { wasm.blood_free(op, cap); }
      cap *= 4;
    }
  }));
}
/// The built-in voice for each part, by its name.
function mixFor(alda) {
  const parts = {};
  for (const m of alda.matchAll(/^\s*([A-Za-z][\w-]*)(?:\s+"([^"\n]+)")?\s*:/gm)) {
    const [, instrument, alias] = m;
    if (/^V\d+$/.test(instrument)) continue;
    const name = alias ?? instrument;
    const kind = `${instrument} ${name}`.toLowerCase();
    parts[name] =
      /perc|click/.test(kind) ? { voice: "clicks" } :
      /bass|pizz/.test(kind) ? { voice: "bass", gain_db: -4 } :
      /accordion/.test(kind) ? { voice: "accordion", gain_db: -12 } :
      /organ|harmonium|violin|oboe/.test(kind) ? { voice: "harmonium", gain_db: -14 } :
      { voice: "celesta" };
  }
  return JSON.stringify({ lufs: -16, parts });
}
function render(alda) {
  const attempt = mix => withText(alda, (ap, al) => withText(mix, (mp, ml) => withErr((ep, readError) => {
    const need = wasm.bandage_render_len(ap, al, mp, ml, ep);
    if (need < 0) throw new Error(readError());
    if (need > 48000 * 2 * 60) throw new Error("this page plays up to one minute");
    const pp = wasm.blood_alloc(need * 4, 16) >>> 0;
    try {
      const got = wasm.bandage_render(ap, al, mp, ml, pp, need, ep);
      if (got < 0) throw new Error(readError());
      return new Float32Array(wasm.memory.buffer.slice(pp, pp + got * 4));
    } finally { wasm.blood_free(pp, need * 4); }
  })));
  // If a part name escapes the guess above, the default voices still play.
  try { return attempt(mixFor(alda)); } catch { return attempt(""); }
}

onmessage = async ({ data: { kind, job, alda } }) => {
  try { await ready; } catch (err) { return postMessage({ kind: "failed", why: err.message }); }
  try {
    if (kind === "look") {
      const remarks = textOf(wasm.bandage_check, alda);
      const notes = textOf(wasm.bandage_notes, alda).split("\n").filter(Boolean).length;
      postMessage({ kind, job, remarks, notes, svg: textOf(wasm.bandage_roll, alda) });
    } else {
      const t0 = performance.now();
      const pcm = render(alda);
      postMessage({ kind, job, pcm, ms: performance.now() - t0 }, [pcm.buffer]);
    }
  } catch (err) {
    postMessage({ kind, job, error: err.message });
  }
};
