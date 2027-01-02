/** Arquivos de fora (PowerPoint e PDF) → slides, com os textos ajustados às fontes instaladas. */
import { layoutText, prepareText, textHeight } from './draw';
import { matchFont } from './fonts';
import type { ImportedCanvas } from './importPptx';
import type { CanvasNode } from './types';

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

/** Lê o arquivo escolhido. Devolve os slides com as imagens ainda embutidas. */
export const readDeckFile = async (file: File, onProgress?: (done: number, total: number, note?: string) => void): Promise<ImportedCanvas> => {
    if (file.size > 100 * 1024 * 1024) throw new Error('ARQUIVO_GRANDE');
    const data = await file.arrayBuffer(), pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf', result = pdf ? await (await import('./importPdf')).readPdf(data, onProgress) : await (await import('./importPptx')).readPptx(data, onProgress);
    return { ...result, title: result.title || file.name.replace(/\.(pptx|pdf)$/i, ''), nodes: pdf ? result.nodes : await settle(result.nodes) };
};
export const importNote = (result: ImportedCanvas) => [result.skipped ? `${result.skipped} ${result.skipped === 1 ? 'item sem equivalente ficou' : 'itens sem equivalente ficaram'} de fora.` : '', (result.fonts || []).some(f => f.whole) ? `Fontes instaladas: ${result.fonts!.filter(f => f.whole).map(f => f.family).join(', ')}.` : '', (result.fonts || []).some(f => !f.whole) ? `Vieram do próprio arquivo, só com as letras que ele usa: ${result.fonts!.filter(f => !f.whole).map(f => f.family).join(', ')}. Para escrever com outras letras, instale o arquivo completo no painel Texto.` : '', result.replaced.length ? `Fontes trocadas por parecidas: ${result.replaced.slice(0, 6).map(f => `${f.from} → ${f.to}`).join(', ')}${result.replaced.length > 6 ? '…' : ''}. Para usar as originais, instale os arquivos delas no painel Texto.` : ''].filter(Boolean).join(' ') || undefined;
export const readableError: Record<string, string> = { ARQUIVO_INVALIDO: 'Este arquivo não é uma apresentação .pptx válida. Arquivos .ppt antigos precisam ser salvos como .pptx.', ARQUIVO_GRANDE: 'O arquivo tem mais de 100 MB.', SEM_SLIDES: 'O arquivo não tem slides.', PDF_INVALIDO: 'Este PDF não pôde ser lido.', PDF_COM_SENHA: 'Este PDF tem senha. Salve uma cópia sem senha e tente de novo.', APRESENTACAO_GRANDE: 'O conteúdo é grande demais para uma apresentação. Divida em partes.', LOUSA_VAZIA: 'Esta Lousa está vazia.' };
