/** Arquivos de fora (PowerPoint e PDF) → slides, com os textos ajustados às fontes instaladas. */
import { layoutText, prepareText, textHeight } from './draw';
import { matchFont, fontStack } from './fonts';
import type { ImportedCanvas } from './importPptx';
import { uid, type CanvasNode, type Para, type Run } from './types';

const n2 = (v: number) => Math.round(v * 100) / 100;
const scaled = (n: CanvasNode, k: number): CanvasNode => ({ ...n, fontSize: n2((n.fontSize || 22) * k), rich: n.rich?.map(p => ({ ...p, before: p.before && n2(p.before * k), runs: p.runs.map(r => (r.z ? { ...r, z: n2(r.z * k) } : r)) })) });
/** Acerta altura e posição de cada texto com a fonte já carregada. */
const settle = async (nodes: CanvasNode[]) => {
    await prepareText(nodes);
    return nodes.map(source => {
        if (source.kind === 'shape' && source.text && source.shape === 'rect') { let n = source; for (let i = 0; i < 8 && layoutText(n).height > n.h * 1.02 && n.h > 12; i++) n = scaled(n, 0.95); return n; }
        if (source.kind !== 'text') return source;
        let n: CanvasNode = { ...source, hold: undefined }; const loose = source.hold === -1, box = { y: n.y, h: n.h };
        // Caixa sem quebra de linha: cresce para o lado do alinhamento.
        if (loose) { const wide = Math.ceil(Math.max(...layoutText({ ...n, w: 20000 }).lines.map(line => line.width), 8)) + 4; if (wide > n.w) n = { ...n, x: n.x - (n.align === 'center' ? (wide - n.w) / 2 : n.align === 'right' ? wide - n.w : 0), w: wide }; }
        const exact = matchFont(n.font).exact;
        for (let i = 0; i < 6 && !loose && !exact && textHeight(n) > box.h * 1.04 && box.h > (n.fontSize || 20); i++) n = scaled(n, 0.96);
        const h = textHeight(n);
        return JSON.parse(JSON.stringify({ ...n, y: n2(n.valign === 'middle' ? box.y + (box.h - h) / 2 : n.valign === 'bottom' ? box.y + box.h - h : box.y), h, valign: undefined })) as CanvasNode;
    });
};

// ---------------------------------------------------------------- PDF

interface Piece { text: string; x: number; y: number; w: number; size: number; font: string; bold: boolean; italic: boolean; color: string; angle: number }
interface Row { pieces: Piece[]; x: number; y: number; right: number; size: number }
const hexOf = (style: unknown) => { const v = String(style); if (/^#[0-9a-f]{6}$/i.test(v)) return v; const m = v.match(/[\d.]+/g); return m && m.length >= 3 ? `#${m.slice(0, 3).map(c => Math.round(Number(c)).toString(16).padStart(2, '0')).join('')}` : '#111827'; };
const blocksOf = (pieces: Piece[]) => {
    const rows: Row[] = [];
    [...pieces].sort((a, b) => a.y - b.y || a.x - b.x).forEach(p => { const row = rows.find(r => Math.abs(r.y - p.y) < Math.min(r.size, p.size) * 0.35 && p.x >= r.right - p.size * 0.3 && p.x - r.right < Math.max(r.size, p.size) * 0.95); if (row) { row.pieces.push(p); row.right = Math.max(row.right, p.x + p.w); row.size = Math.max(row.size, p.size); } else rows.push({ pieces: [p], x: p.x, y: p.y, right: p.x + p.w, size: p.size }); });
    const blocks: { rows: Row[]; align: 'left' | 'center' | 'right' }[] = [];
    rows.sort((a, b) => a.y - b.y || a.x - b.x).forEach(row => {
        const near = (a: number, b: number) => Math.abs(a - b) < row.size * 0.3;
        const block = blocks.find(b => { const last = b.rows[b.rows.length - 1], gap = row.y - last.y; if (Math.abs(last.size - row.size) > row.size * 0.12 || gap <= row.size * 0.7 || gap > row.size * 2.1 || (b.rows.length > 1 && Math.abs(gap - (last.y - b.rows[b.rows.length - 2].y)) > row.size * 0.35)) return false; const L = near(last.x, row.x), M = near((last.x + last.right) / 2, (row.x + row.right) / 2), K = near(last.right, row.right); if (b.rows.length === 1) { if (L || M || K) { b.align = L ? 'left' : M ? 'center' : 'right'; return true; } return false; } return b.align === 'left' ? L : b.align === 'center' ? M : K; });
        if (block) block.rows.push(row); else blocks.push({ rows: [row], align: 'left' });
    });
    return blocks;
};
export const readPdf = async (data: ArrayBuffer, onProgress?: (done: number, total: number) => void): Promise<ImportedCanvas> => {
    if (data.byteLength > 100 * 1024 * 1024) throw new Error('ARQUIVO_GRANDE');
    const pdfjs = await import('pdfjs-dist'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise.catch(error => { throw new Error((error as { name?: string }).name === 'PasswordException' ? 'PDF_COM_SENHA' : 'PDF_INVALIDO'); });
    const meta = await pdf.getMetadata().catch(() => null), total = Math.min(pdf.numPages, 200), out: ImportedCanvas = { title: String((meta?.info as { Title?: string } | undefined)?.Title || '').trim(), nodes: [], skipped: 0, replaced: [] }, swaps = new Map<string, string>(); let first: { w: number; h: number } | null = null;
    for (let i = 1; i <= total; i++) {
        onProgress?.(i - 1, total);
        const page = await pdf.getPage(i), plain = page.getViewport({ scale: 1 }), W = 1280, k = W / plain.width, H = Math.round(plain.height * k), scale = Math.min(1.75, 4000 / Math.max(W, H)), view = page.getViewport({ scale: k * scale }), canvas = document.createElement('canvas'); first ||= { w: W, h: H };
        canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
        const g = canvas.getContext('2d', { willReadFrequently: true })!, drawn: { x: number; y: number; color: string }[] = [];
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, canvas.width, canvas.height);
        // O texto não é pintado: só a posição e a cor são anotadas. Ele volta como elemento editável.
        const note = (style: () => unknown) => (_: string, x: number, y: number) => { const p = g.getTransform().transformPoint({ x, y }); drawn.push({ x: p.x / scale, y: p.y / scale, color: hexOf(style()) }); };
        g.fillText = note(() => g.fillStyle) as typeof g.fillText; g.strokeText = note(() => g.strokeStyle) as typeof g.strokeText;
        await page.render({ canvas, canvasContext: g, viewport: view } as any).promise;
        const content = await page.getTextContent(), at = { x: ((i - 1) % 5) * (first.w + 260), y: Math.floor((i - 1) / 5) * (first.h + 260) }, pieces: Piece[] = [], base = page.getViewport({ scale: k });
        for (const item of content.items) {
            if (!('str' in item) || !item.str.trim()) continue;
            const t = pdfjs.Util.transform(base.transform, item.transform), size = Math.hypot(t[2], t[3]), font = page.commonObjs.has(item.fontName) ? page.commonObjs.get(item.fontName) as { name?: string; bold?: boolean; italic?: boolean; black?: boolean; isType3Font?: boolean } : {};
            if (font.isType3Font || size < 2) continue;
            const name = font.name || content.styles[item.fontName]?.fontFamily || 'Arial', match = matchFont(name), near = drawn.reduce<{ d: number; color: string } | null>((best, p) => { const d = Math.hypot(p.x - t[4], p.y - t[5]); return !best || d < best.d ? { d, color: p.color } : best; }, null);
            if (!near || near.d > size * 2.5) continue; // Texto invisível (camada de busca de páginas digitalizadas).
            const own = name.replace(/^[A-Z]{6}\+/, '').replace(/[-_,](Regular|Bold|Italic|BoldItalic|Light|Medium|SemiBold|Black|Oblique|Roman|Book|ExtraBold|Thin).*$/i, '');
            if (!match.exact) swaps.set(own, match.family);
            pieces.push({ text: item.str, x: t[4], y: t[5], w: item.width * k, size, font: match.exact ? match.family : own, bold: Boolean(font.bold || font.black) || /bold|black|heavy|semibold/i.test(name), italic: Boolean(font.italic) || /italic|oblique/i.test(name), color: near.color, angle: Math.round((Math.atan2(t[1], t[0]) * 180) / Math.PI) });
        }
        const frame: CanvasNode = { id: uid('n'), kind: 'frame', x: at.x, y: at.y, w: W, h: H, color: '#ffffff', text: '' }, small = document.createElement('canvas'); small.width = 64; small.height = 36; small.getContext('2d')!.drawImage(canvas, 0, 0, 64, 36);
        const px = small.getContext('2d')!.getImageData(0, 0, 64, 36).data, flat = px.every((v, p) => Math.abs(v - px[p % 4]) < 3), full = flat && (() => { const all = g.getImageData(0, 0, canvas.width, canvas.height).data; for (let p = 0; p < all.length; p += 4) if (Math.abs(all[p] - all[0]) > 6 || Math.abs(all[p + 1] - all[1]) > 6 || Math.abs(all[p + 2] - all[2]) > 6) return false; return true; })();
        const nodes: CanvasNode[] = [];
        if (full) frame.color = `#${[px[0], px[1], px[2]].map(v => v.toString(16).padStart(2, '0')).join('')}`; else frame.bgImage = canvas.toDataURL('image/jpeg', 0.92);
        await prepareText(pieces.map(p => ({ id: '', kind: 'text', x: 0, y: 0, w: 1, h: 1, color: p.color, font: p.font })));
        const pen = document.createElement('canvas').getContext('2d')!, measure = (p: Piece) => { pen.font = `${p.italic ? 'italic ' : ''}${p.bold ? 700 : 400} ${p.size}px ${fontStack(p.font)}`; return pen.measureText(p.text).width; };
        const turned = pieces.filter(p => p.angle), straight = blocksOf(pieces.filter(p => !p.angle));
        const build = (rows: Row[], align: 'left' | 'center' | 'right', angle = 0) => {
            const all = rows.flatMap(r => r.pieces), main = [...all].sort((a, b) => b.text.length - a.text.length)[0], size = n2(main.size), gap = rows.length > 1 ? (rows[rows.length - 1].y - rows[0].y) / (rows.length - 1) : size * 1.25, lh = gap / size, real = all.reduce((sum, p) => sum + p.w, 0), here = all.reduce((sum, p) => sum + measure(p), 0), letters = all.reduce((sum, p) => sum + p.text.length, 0), letter = Math.max(-0.08, Math.min(0.12, (real - here) / letters / size));
            const paras: Para[] = rows.map(row => ({ runs: row.pieces.reduce<Run[]>((list, p, j) => { const prev = row.pieces[j - 1], space = prev && p.x - (prev.x + prev.w) > p.size * 0.12 && !/\s$/.test(prev.text) && !/^\s/.test(p.text) ? ' ' : '', run: Run = { t: space + p.text, ...(p.bold !== main.bold ? { b: p.bold } : {}), ...(p.italic !== main.italic ? { i: p.italic } : {}), ...(p.color !== main.color ? { c: p.color } : {}), ...(Math.abs(p.size - main.size) > 0.6 ? { z: n2(p.size) } : {}), ...(p.font !== main.font ? { f: p.font } : {}) }, last = list[list.length - 1]; if (last && JSON.stringify({ ...last, t: '' }) === JSON.stringify({ ...run, t: '' })) last.t += run.t; else list.push(run); return list; }, []) }));
            const x = Math.min(...rows.map(r => r.x)), right = Math.max(...rows.map(r => r.right)), slack = Math.max(4, (right - x) * 0.03), top = rows[0].y - (size * lh) / 2 - size * 0.35, w = right - x + slack * (align === 'center' ? 2 : 1), rich = paras.some(p => p.runs.length > 1 || Object.keys(p.runs[0]).length > 1);
            const node: CanvasNode = { id: uid('n'), kind: 'text', x: n2(at.x + x - (align === 'left' ? 0 : slack)), y: n2(at.y + top), w: n2(w), h: n2(rows.length * size * lh), color: main.color, text: paras.map(p => p.runs.map(r => r.t).join('')).join('\n'), rich: rich ? paras : undefined, fontSize: size, font: main.font, bold: main.bold || undefined, italic: main.italic || undefined, align, lh: Math.round(lh * 1000) / 1000, letter: Math.abs(letter) > 0.004 ? Math.round(letter * 10000) / 10000 : undefined };
            if (angle) { const cx = main.x + (Math.cos((angle * Math.PI) / 180) * main.w) / 2 + Math.sin((angle * Math.PI) / 180) * size * 0.35, cy = main.y + (Math.sin((angle * Math.PI) / 180) * main.w) / 2 - Math.cos((angle * Math.PI) / 180) * size * 0.35; node.w = n2(main.w + slack); node.h = n2(size * 1.25); node.lh = 1.25; node.x = n2(at.x + cx - node.w / 2); node.y = n2(at.y + cy - node.h / 2); node.rot = angle; }
            nodes.push(JSON.parse(JSON.stringify(node)));
        };
        straight.forEach(block => build(block.rows, block.align)); turned.forEach(p => build([{ pieces: [p], x: p.x, y: p.y, right: p.x + p.w, size: p.size }], 'left', p.angle));
        frame.text = [...nodes].sort((a, b) => (b.fontSize || 0) - (a.fontSize || 0))[0]?.text?.replace(/\s+/g, ' ').slice(0, 60) || `Página ${i}`;
        // Ligações da página viram áreas clicáveis no texto correspondente.
        for (const mark of await page.getAnnotations().catch(() => [])) { if (mark.subtype !== 'Link' || !mark.url) continue; const [x1, y1, x2, y2] = base.convertToViewportRectangle(mark.rect), cx = at.x + (x1 + x2) / 2, cy = at.y + (y1 + y2) / 2, node = nodes.find(n => cx >= n.x && cx <= n.x + n.w && cy >= n.y && cy <= n.y + n.h); if (node && !node.link) node.link = { type: 'url', target: mark.url }; }
        out.nodes.push(frame, ...nodes); page.cleanup(); canvas.width = canvas.height = 0;
    }
    await pdf.destroy(); out.replaced = [...swaps].map(([from, to]) => ({ from, to }));
    return out;
};

/** Lê o arquivo escolhido. Devolve os slides com as imagens ainda embutidas. */
export const readDeckFile = async (file: File, onProgress?: (done: number, total: number) => void): Promise<ImportedCanvas> => {
    if (file.size > 100 * 1024 * 1024) throw new Error('ARQUIVO_GRANDE');
    const data = await file.arrayBuffer(), pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf', result = pdf ? await readPdf(data, onProgress) : await (await import('./importPptx')).readPptx(data, onProgress);
    return { ...result, title: result.title || file.name.replace(/\.(pptx|pdf)$/i, ''), nodes: pdf ? result.nodes : await settle(result.nodes) };
};
export const importNote = (result: ImportedCanvas) => [result.skipped ? `${result.skipped} ${result.skipped === 1 ? 'item sem equivalente ficou' : 'itens sem equivalente ficaram'} de fora.` : '', result.replaced.length ? `Fontes trocadas por parecidas: ${result.replaced.slice(0, 6).map(f => `${f.from} → ${f.to}`).join(', ')}${result.replaced.length > 6 ? '…' : ''}. Para usar as originais, instale os arquivos delas no painel Texto.` : ''].filter(Boolean).join(' ') || undefined;
export const readableError: Record<string, string> = { ARQUIVO_INVALIDO: 'Este arquivo não é uma apresentação .pptx válida. Arquivos .ppt antigos precisam ser salvos como .pptx.', ARQUIVO_GRANDE: 'O arquivo tem mais de 100 MB.', SEM_SLIDES: 'O arquivo não tem slides.', PDF_INVALIDO: 'Este PDF não pôde ser lido.', PDF_COM_SENHA: 'Este PDF tem senha. Salve uma cópia sem senha e tente de novo.', APRESENTACAO_GRANDE: 'O conteúdo é grande demais para uma apresentação. Divida em partes.', LOUSA_VAZIA: 'Esta Lousa está vazia.' };
