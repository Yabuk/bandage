"use strict";
// Calling bandage.wasm: used by the page's worker and by the tests.
function bandageGlue(wasm) {
  wasm.__wasm_call_ctors?.();
  const enc = new TextEncoder(), dec = new TextDecoder();
  const ERR = 512;
  const alloc = n => wasm.blood_alloc(n, 16) >>> 0;
  function withBytes(bytes, fn) {
    const p = bytes.length ? alloc(bytes.length) : 0;
    if (bytes.length) new Uint8Array(wasm.memory.buffer, p, bytes.length).set(bytes);
    try { return fn(p, bytes.length); } finally { if (bytes.length) wasm.blood_free(p, bytes.length); }
  }
  const withText = (text, fn) => withBytes(enc.encode(text), fn);
  function withErr(fn) {
    const p = alloc(ERR);
    new Uint8Array(wasm.memory.buffer, p, ERR).fill(0);
    const fail = () => {
      const bytes = new Uint8Array(wasm.memory.buffer, p, ERR);
      const end = bytes.indexOf(0);
      throw new Error(dec.decode(bytes.slice(0, end < 0 ? ERR : end)));
    };
    try { return fn(p, fail); } finally { wasm.blood_free(p, ERR); }
  }
  /// The exports that fill a byte buffer and say how much room they need.
  function filled(call) {
    let cap = 1 << 16;
    for (;;) {
      const op = alloc(cap);
      try {
        const r = withErr((ep, fail) => {
          const n = call(op, cap, ep);
          return n === -1 ? fail() : n;
        });
        if (r >= 0) return new Uint8Array(wasm.memory.buffer, op, r).slice();
      } finally { wasm.blood_free(op, cap); }
      cap *= 4;
    }
  }
  const out = (fn, alda) => withText(alda, (ap, al) => filled((op, cap, ep) => fn(ap, al, op, cap, ep, ERR)));
  const lines = bytes => dec.decode(bytes).split("\n").filter(Boolean).map(l => l.split("\t"));

  /// The built-in voice for each part, by its instrument.
  function mixFor(alda) {
    const parts = {};
    for (const m of alda.matchAll(/^\s*([A-Za-z][\w-]*)(?:\s+"([^"\n]+)")?\s*:/gm)) {
      const [, instrument, alias] = m;
      if (/^V\d+$/.test(instrument)) continue;
      const name = alias ?? instrument;
      const kind = instrument.toLowerCase();
      parts[name] =
        /perc/.test(kind) ? { voice: "clicks" } :
        /bass|pizz/.test(kind) ? { voice: "bass", gain_db: -2 } :
        /accordion/.test(kind) ? { voice: "accordion", gain_db: -12 } :
        /organ|violin|oboe|clarinet/.test(kind) ? { voice: "harmonium", gain_db: -12 } :
        { voice: "celesta" };
    }
    return JSON.stringify({ lufs: -16, parts });
  }

  const api = {
    remarks: alda => lines(out(wasm.bandage_check, alda)).map(([line, bar, kind, message]) => ({ line, bar, kind, message })),
    notes: alda => lines(out(wasm.bandage_notes, alda)).map(([part, bar, at, length, midi, name]) => ({ part, at: +at, length: +length, midi: +midi, name })),
    roll: alda => dec.decode(out(wasm.bandage_roll, alda)),
    midi: alda => out(wasm.bandage_midi, alda),
    /// Stereo 48 kHz samples, at most `seconds` long.
    render(alda, seconds = 60) {
      const attempt = mix => withText(alda, (ap, al) => withText(mix, (mp, ml) => withErr((ep, fail) => {
        const need = wasm.bandage_render_len(ap, al, mp, ml, ep);
        if (need < 0) fail();
        if (need > 48000 * 2 * seconds) throw new Error(`this page plays up to ${seconds} seconds`);
        const pp = alloc(need * 4);
        try {
          const got = wasm.bandage_render(ap, al, mp, ml, pp, need, ep);
          if (got < 0) fail();
          return new Float32Array(wasm.memory.buffer.slice(pp, pp + got * 4));
        } finally { wasm.blood_free(pp, need * 4); }
      })));
      // If a part name escapes the guess above, the default voices still play.
      try { return attempt(mixFor(alda)); } catch { return attempt(""); }
    },
    /// The notes that drown in `pcm`, as indices into `notes`.
    lost(alda, pcm) {
      const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
      const found = withText(alda, (ap, al) => withBytes(bytes, pp => filled((op, cap, ep) =>
        wasm.bandage_listen(ap, al, pp, pcm.length, op, cap, ep, ERR))));
      return lines(found).map(([index, part, name]) => ({ index: +index, part, name }));
    },
  };
  return api;
}
