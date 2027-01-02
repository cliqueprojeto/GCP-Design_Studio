import assert from 'node:assert/strict';
import { test } from 'node:test';
import { motionsOf } from '../src/engine/components/workspace/Presentations/canvas/film';
import { captionAt, cuesOf, stayOf } from '../src/engine/components/workspace/Presentations/canvas/sound';
import { pageWords, sameSpot, speechesOf, wordsOf } from '../src/engine/components/workspace/Presentations/canvas/speech';
import type { CanvasNode, Clip } from '../src/engine/components/workspace/Presentations/canvas/types';

const clip = (text: string, seconds: number, more: Partial<Clip> = {}): Clip => ({ src: text, name: text, seconds, text, ...more });
const node = (id: string, y: number, more: Partial<CanvasNode> = {}): CanvasNode => ({ id, kind: 'text', x: 0, y, w: 10, h: 10, color: '#fff', text: id, ...more }) as CanvasNode;
const slide = (frame: CanvasNode, items: CanvasNode[]) => { const motions = motionsOf(frame, items); return { frame, items, motions, edges: [], intro: 0, loops: false, missing: 0 }; };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test('com as animações: a fala espera a entrada e nunca atropela a anterior', () => {
    const s = slide(node('f', 0, { kind: 'frame', voice: clip('slide', 2) }), [node('b', 200, { anim: 'fade', animDelay: 10, voice: clip('b', 1) }), node('a', 100, { voice: clip('a', 3) })]), list = cuesOf(s).filter(c => c.kind === 'voice');
    assert.deepEqual(list.map(c => c.clip.text), ['slide', 'a', 'b']); near(list[0].at, 0.4); near(list[1].at, 2.85); near(list[2].at, 10); near(stayOf(s), 11.7); assert.equal(captionAt(s, 1), 'slide'); assert.equal(captionAt(s, 7), ''); assert.equal(captionAt(s, 10.5), 'b');
});
test('na ordem da lista: segue a vez de cada uma, e o elemento aparece com a sua fala', () => {
    const frame = node('f', 0, { kind: 'frame', voice: clip('slide', 2, { turn: 1 }), talk: { list: true, show: true } }), items = [node('a', 100, { anim: 'zoom', animDelay: 9, voice: clip('a', 3, { turn: 2 }) }), node('b', 200, { voice: clip('b', 1, { turn: 0, delay: 1 }) }), node('c', 300, { voice: clip('c', 1) })], s = slide(frame, items);
    assert.deepEqual(speechesOf(frame, items, () => 0).map(x => x.id), ['b', 'f', 'a', 'c']); near(s.motions.get('b')!.delay, 1.4); assert.equal(s.motions.get('b')!.type, 'fade'); assert.equal(s.motions.get('a')!.type, 'zoom'); near(s.motions.get('a')!.delay, 5.3);
});
test('apresentações antigas continuam iguais', () => { const s = slide(node('f', 0, { kind: 'frame', voice: clip('x', 8, { delay: 1 }) }), [node('a', 1, { anim: 'pop' })]); near(cuesOf(s)[0].at, 1.4); near(stayOf(s), 10.1); near(s.motions.get('a')!.delay, 0.25); });
test('texto dos elementos, na ordem de leitura', () => {
    assert.equal(wordsOf(node('t', 0, { kind: 'table', text: undefined, table: { columns: ['Mês', 'Valor'], rows: [['Maio', '10'], ['Junho', '']] } })), 'Mês, Valor.\nMaio, 10.\nJunho'); assert.equal(pageWords([node('dois', 50), node('um', 10), node('i', 20, { kind: 'image', text: undefined })]), 'um\ndois');
});
test('trocar a voz mantém volume, espera e vez', () => assert.deepEqual(sameSpot(clip('n', 2, { by: 'Kore' }), clip('v', 1, { volume: 0.5, delay: 2, turn: 0 })), { ...clip('n', 2), by: 'Kore', volume: 0.5, delay: 2, turn: 0 }));
