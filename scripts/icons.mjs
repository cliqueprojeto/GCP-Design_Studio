/** Ícones de todos os sistemas a partir de assets/icon.svg. Uso: npm run icons */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
process.chdir(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replace(/%[0-9A-F]{2}(%[0-9A-F]{2})*/gi, m => decodeURIComponent(m)));
const svg = await loadImage(await readFile('assets/icon.svg'));
const png = (size, margin = 0) => { const c = createCanvas(size, size), g = c.getContext('2d'), m = size * margin; g.imageSmoothingQuality = 'high'; g.drawImage(svg, m, m, size - 2 * m, size - 2 * m); return c.toBuffer('image/png'); };
await mkdir('assets/icons', { recursive: true });
await writeFile('assets/icon-mac.png', png(1024, 0.0977)); // grade do macOS: 824 de 1024
await writeFile('assets/icon.png', png(1024)); await writeFile('assets/icon-256.png', png(256));
for (const s of [16, 32, 48, 64, 128, 256, 512]) await writeFile(`assets/icons/${s}x${s}.png`, png(s));
const sizes = [16, 24, 32, 48, 64, 128, 256], images = sizes.map(s => png(s)), head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let at = head.length; sizes.forEach((s, i) => { const o = 6 + 16 * i; head[o] = s % 256; head[o + 1] = s % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(images[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += images[i].length; });
await writeFile('assets/icon.ico', Buffer.concat([head, ...images]));
await writeFile('public/icone.svg', await readFile('assets/icon.svg')); await writeFile('public/icone-256.png', png(256));
// Fundo do DMG (1x e 2x).
for (const k of [1, 2]) { const c = createCanvas(600 * k, 400 * k), g = c.getContext('2d'); g.scale(k, k); const f = g.createLinearGradient(0, 0, 600, 400); f.addColorStop(0, '#f7f6fa'); f.addColorStop(1, '#e6dcfb'); g.fillStyle = f; g.fillRect(0, 0, 600, 400); g.strokeStyle = '#7446e8'; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(262, 200); g.bezierCurveTo(284, 168, 312, 168, 334, 194); g.stroke(); g.beginPath(); g.moveTo(337, 172); g.lineTo(337, 198); g.lineTo(311, 198); g.stroke(); await writeFile(`assets/dmg${k === 2 ? '@2x' : ''}.png`, c.toBuffer('image/png')); }
console.log('Ícones prontos.');
