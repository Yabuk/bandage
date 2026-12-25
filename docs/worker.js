"use strict";
// bandage itself, as WebAssembly, off the page's thread.
importScripts("bandage-glue.js");

const ready = (async () => {
  const res = await fetch("bandage.wasm");
  if (!res.ok) throw new Error("bandage.wasm is missing");
  const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), {});
  return bandageGlue(instance.exports);
})();

onmessage = async ({ data: { id, kind, alda } }) => {
  let bandage;
  try { bandage = await ready; } catch (err) { return postMessage({ id, failed: err.message }); }
  try {
    if (kind === "look") {
      postMessage({ id, notes: bandage.notes(alda), remarks: bandage.remarks(alda), roll: bandage.roll(alda) });
    } else if (kind === "midi") {
      const midi = bandage.midi(alda);
      postMessage({ id, midi }, [midi.buffer]);
    } else {
      const notes = bandage.notes(alda);
      const pcm = bandage.render(alda);
      const lost = bandage.lost(alda, pcm);
      postMessage({ id, notes, pcm, lost }, [pcm.buffer]);
    }
  } catch (err) {
    postMessage({ id, error: err.message });
  }
};
