/** Cópia de segurança completa: um .zip com o banco e as mídias. As chaves de IA e a senha do conector ficam de fora. */
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { DatabaseSync } from 'node:sqlite';
import JSZip from 'jszip';
import { inside } from './media';
import type { Store } from './db';

const DB = 'estudio.db', MEDIA = 'midias/';
export async function writeBackup(store: Store, media: string, target: string) {
    const temp = join(store.folder, 'copia-temporaria.db'), part = `${target}.parte`; store.copyTo(temp);
    try {
        const zip = new JSZip(); zip.file(DB, createReadStream(temp));
        for (const entry of await readdir(media, { recursive: true, withFileTypes: true }).catch(() => [])) if (entry.isFile()) { const file = join(entry.parentPath, entry.name); zip.file(MEDIA + relative(media, file).split(sep).join('/'), createReadStream(file), { compression: 'STORE' }); }
        await pipeline(zip.generateNodeStream({ streamFiles: true, compression: 'DEFLATE' }), createWriteStream(part)); await rename(part, target);
    } finally { await rm(temp, { force: true }); await rm(part, { force: true }); }
}
/** Confere o arquivo inteiro antes de trocar qualquer coisa; o banco atual fica guardado em "copias". */
export async function readBackup(file: string, folder: string, media: string, swap: (replace: () => Promise<void>) => Promise<void>) {
    if ((await stat(file)).size > 2 ** 31 - 1) throw new Error('Esta cópia passa de 2 GB. Extraia o arquivo e siga as instruções da documentação.');
    const zip = await JSZip.loadAsync(await readFile(file)).catch(() => null), db = zip?.file(DB); if (!zip || !db) throw new Error('Este arquivo não é uma cópia de segurança do GCP Design Studio.');
    const fresh = join(folder, 'restaurar.db'); await writeFile(fresh, await db.async('nodebuffer'));
    try {
        const test = new DatabaseSync(fresh, { readOnly: true }); try { if ((test.prepare('PRAGMA integrity_check').get() as any).integrity_check !== 'ok') throw new Error(); test.prepare('SELECT col, id, json FROM docs LIMIT 1').get(); } finally { test.close(); }
    } catch { await rm(fresh, { force: true }); throw new Error('O banco desta cópia está danificado. Nada foi alterado.'); }
    for (const entry of Object.values<any>(zip.files)) { if (entry.dir || !entry.name.startsWith(MEDIA)) continue; const to = inside(media, encodeURI(entry.name.slice(MEDIA.length))); if (!to) continue; await mkdir(dirname(to), { recursive: true }); await writeFile(to, await entry.async('nodebuffer')); }
    await swap(async () => {
        const current = join(folder, DB), copies = join(folder, 'copias'); await mkdir(copies, { recursive: true });
        if (existsSync(current)) await copyFile(current, join(copies, `antes-de-restaurar-${Date.now()}.db`));
        await Promise.all(['-wal', '-shm'].map(end => rm(current + end, { force: true }))); await rename(fresh, current);
    });
}
