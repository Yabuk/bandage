// The browser build of bandage from Node: what the page's worker does, for tests and tools.
import fs from 'node:fs';
const dir = new URL('../docs/', import.meta.url);
const code = fs.readFileSync(new URL('bandage.wasm', dir));
export async function engine() {
  const { instance } = await WebAssembly.instantiate(code, {});
  globalThis.self = globalThis;
  const src = fs.readFileSync(new URL('bandage-glue.js', dir), 'utf8');
  return new Function(`${src}\nreturn bandageGlue;`)()(instance.exports);
}
