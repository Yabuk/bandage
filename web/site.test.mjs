// The tunes written on the page, played by the package the page ships.
// Run: node --test web/*.test.mjs (after web/build.sh, which copies the wasm to docs/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { engine } from './engine.mjs';

const read = name => fs.readFileSync(new URL(`../docs/${name}`, import.meta.url));
const b = await engine();
const html = read('index.html').toString();
const step = id => html.match(new RegExp(`<textarea[^>]*id="step-${id}"[^>]*>([\\s\\S]*?)</textarea>`))[1];
/// Where the holes go.
const holes = alda => b.notes(alda).map(n => `${n.part} ${n.at} ${n.length} ${n.midi}`);
const clean = alda => {
  assert.deepEqual(b.remarks(alda), []);
  assert.ok(b.notes(alda).length > 0);
  const pcm = b.render(alda);
  assert.ok(pcm.every(v => Math.abs(v) < 1), 'clips');
  assert.deepEqual(b.lost(alda, pcm), []);
};

// What each step asks the reader to do, in the page's own words.
const turns = {
  a: ['the last g to c', t => t.replace(/g$/, 'c')],
  b: ['g2 to g1', t => t.replace('g2', 'g1')],
  c: ['e1 to c1', t => t.replace('e1', 'c1')],
  d: ['accordion to reed-organ', t => t.replace('accordion:', 'reed-organ:')],
};
for (const [id, [asked, change]] of Object.entries(turns)) {
  test(`step ${id} plays without remarks, and so does the change it asks for (${asked})`, () => {
    const before = step(id), after = change(before);
    assert.notEqual(after, before);
    clean(before);
    clean(after);
    // Another instrument punches the same holes under another name.
    assert.notDeepEqual(holes(after), holes(before));
  });
}

test('the pieces of the large editor play without remarks', () => {
  const script = read('site.js').toString();
  const pieces = new Function(`return ${script.match(/const PIECES = (\{[\s\S]*?\n\});/)[1]}`)();
  for (const name of ['lullaby', 'waltz', 'danse']) clean(pieces[name]);
});

test('a mistake says where it is', () => {
  assert.throws(() => b.notes('music-box: c c h'), /1\t16\tunknown word "h"/);
});

test('the files for readers without JavaScript are the tune of step four', () => {
  assert.equal(read('img/step-d-roll.svg').toString(), b.roll(step('d')));
  assert.deepEqual(new Uint8Array(read('media/step-d.mid')), new Uint8Array(b.midi(step('d'))));
});
