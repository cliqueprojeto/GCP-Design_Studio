import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { sep, join } from 'node:path';
import { after, test } from 'node:test';
import { readBackup, writeBackup } from '../src/main/backup';
import { mergeData, Store, updateData } from '../src/main/db';
import { packDeck, unpackDeck } from '../src/main/deckfile';
import { inside, mediaFile, saveMedia } from '../src/main/media';
import { DELETE_MARK, type Change } from '../src/shared/bridge';

const root = mkdtempSync(join(tmpdir(), 'gcpds-teste-')); after(() => rmSync(root, { recursive: true, force: true }));
const DOCS = 'workspace_docs';

test('merge soma objetos, troca listas e apaga campos marcados', () => {
    assert.deepEqual(mergeData({ a: { x: 1, y: 2 }, l: [1, 2], z: 1 }, { a: { y: 3 }, l: [9], z: DELETE_MARK }), { a: { x: 1, y: 3 }, l: [9] });
    assert.deepEqual(updateData({ a: { x: 1, y: 2 } }, { 'a.x': 5, b: 1 }), { a: { x: 5, y: 2 }, b: 1 });
});
test('gravação é tudo ou nada e avisa as janelas', () => {
    const seen: Change[][] = [], store = new Store(join(root, 'a'), list => seen.push(list));
    store.write([{ type: 'set', col: DOCS, id: 'um', data: { title: 'Um', isDeck: true } }]);
    assert.equal(seen.length, 1);
    assert.throws(() => store.write([{ type: 'set', col: DOCS, id: 'dois', data: { title: 'Dois' } }, { type: 'update', col: DOCS, id: 'nao-existe', data: { title: 'x' } }]));
    assert.equal(store.get(DOCS, 'dois'), null); assert.equal(seen.length, 1);
    assert.throws(() => store.write([{ type: 'set', col: DOCS, id: '../fora', data: {} } as any]).toString());
    assert.throws(() => store.list({ col: DOCS, where: [["a') OR 1=1 --", '==', 1]] } as any));
    assert.equal(store.list({ col: DOCS, where: [['isDeck', '==', true]] }).length, 1); store.close();
});
test('versões automáticas: ficam 60 por apresentação e todas as guardadas pela pessoa', () => {
    const store = new Store(join(root, 'v')), col = 'workspace_doc_versions';
    store.write(Array.from({ length: 70 }, (_, i) => ({ type: 'set' as const, col, id: `v${i}`, data: { docId: 'd', reason: i < 3 ? 'manual' : 'auto', createdAt: new Date(2026, 0, 1, 0, i).toISOString() } })));
    store.trimVersions(); const left = store.list({ col });
    assert.equal(left.filter(v => v.data.reason === 'auto').length, 60); assert.equal(left.filter(v => v.data.reason === 'manual').length, 3); store.close();
});
test('cópia diária guarda só as sete últimas', () => {
    const store = new Store(join(root, 'c')); store.write([{ type: 'set', col: DOCS, id: 'a', data: {} }]);
    for (let d = 1; d <= 9; d++) store.dailyBackup(new Date(Date.UTC(2026, 0, d)));
    assert.deepEqual(readdirSync(join(root, 'c/copias')).length, 7); store.close();
});
test('mídia não sai da pasta', async () => {
    const media = join(root, 'midias');
    for (const bad of ['../fora.png', '%2e%2e/fora.png', '/etc/passwd', 'a/../../b']) { const path = inside(media, bad); assert.ok(path === null || path.startsWith(media + sep), bad); }
    const url = await saveMedia(media, 'fotos/uma foto.png', new Uint8Array([1, 2, 3])); assert.deepEqual([...await readFile(mediaFile(media, url)!)], [1, 2, 3]);
    assert.equal(mediaFile(media, 'https://exemplo.com/a.png'), null);
});
test('.gcpdesign leva as imagens e abre em outro computador', async () => {
    const a = new Store(join(root, 'pc1')), b = new Store(join(root, 'pc2')), m1 = join(root, 'pc1m'), m2 = join(root, 'pc2m'), url = await saveMedia(m1, 'x/foto.png', new Uint8Array([7, 7]));
    a.write([{ type: 'set', col: DOCS, id: 'd1', data: { title: 'Mostra', isDeck: true, canvas: JSON.stringify({ nodes: [{ src: url }] }), createdBy: 'pessoa', segredo: 'x' } }]);
    const { title, bytes } = await packDeck(a, m1, 'd1', '1.0.0'), id = await unpackDeck(b, m2, bytes), deck = b.get(DOCS, id)!;
    assert.equal(title, 'Mostra'); assert.equal(deck.title, 'Mostra'); assert.equal(deck.segredo, undefined); assert.equal(deck.createdBy, 'local');
    const inner = JSON.parse(deck.canvas).nodes[0].src; assert.notEqual(inner, url); assert.deepEqual([...await readFile(mediaFile(m2, inner)!)], [7, 7]);
    await assert.rejects(unpackDeck(b, m2, new Uint8Array([1, 2])), /não é uma apresentação/); a.close(); b.close();
});
test('cópia de segurança volta por inteiro, e arquivo estranho não muda nada', async () => {
    const folder = join(root, 'bk'), media = join(root, 'bkm'), store = new Store(folder), file = join(root, 'copia.zip');
    await saveMedia(media, 'a.png', new Uint8Array([5])); store.write([{ type: 'set', col: DOCS, id: 'x', data: { title: 'Antes' } }]); await writeBackup(store, media, file);
    store.write([{ type: 'set', col: DOCS, id: 'x', data: { title: 'Depois' } }]); rmSync(join(media, 'a.png'));
    writeFileSync(join(root, 'ruim.zip'), 'nada'); await assert.rejects(readBackup(join(root, 'ruim.zip'), folder, media, r => store.swap(r))); assert.equal(store.get(DOCS, 'x')!.title, 'Depois');
    await readBackup(file, folder, media, r => store.swap(r)); assert.equal(store.get(DOCS, 'x')!.title, 'Antes'); assert.deepEqual([...await readFile(join(media, 'a.png'))], [5]);
    assert.equal(readdirSync(join(folder, 'copias')).filter(n => n.startsWith('antes-de-restaurar')).length, 1); store.close();
});
