/** Lê arquivos do computador (Word, Excel, CSV, texto, HTML e imagens) e textos colados, para virarem slides ou conteúdos. */
import type { DraftSlide } from '../../engine/components/workspace/Presentations/deckContent';

export const TEXT_FILES = '.docx,.md,.txt,.html,.htm', SHEET_FILES = '.xlsx,.csv,.tsv', DECK_FILES = '.pptx,.pdf', IMAGE_FILES = '.png,.jpg,.jpeg,.webp,.gif,.svg';
export const extension = (name: string) => name.split('.').pop()!.toLowerCase();
export const baseName = (name: string) => name.replace(/\.\w+$/, '');
export interface Sheet { name: string; rows: string[][] }

export const readCsv = (text: string) => { const sep = [';', '\t', ','].map(s => [s, text.split('\n', 1)[0].split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0], rows: string[][] = [[]]; let cell = '', quoted = false; for (let i = 0; i < text.length; i++) { const ch = text[i]; if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch; } else if (ch === '"' && !cell) quoted = true; else if (ch === sep) { rows.at(-1)!.push(cell); cell = ''; } else if (ch === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]); } else if (ch !== '\r') cell += ch; } rows.at(-1)!.push(cell); return rows.filter(r => r.some(v => v.trim())); };

const DATES = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
const column = (ref: string) => [...ref.replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
/** Número como o Excel mostraria: moeda, porcentagem, data ou número simples, no formato brasileiro. */
const shown = (raw: string, id: number, code: string, old: boolean) => {
    const n = Number(raw); if (!raw || !Number.isFinite(n)) return raw;
    const bare = code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
    if (DATES.has(id) || (id >= 164 && /[ymd]/i.test(bare))) { const d = new Date(Date.UTC(old ? 1904 : 1899, old ? 0 : 11, old ? 1 : 30) + Math.floor(n) * 86_400_000); return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' }); }
    const decimals = (/[.]([0#]+)/.exec(bare)?.[1] || '').length;
    if (id === 9 || id === 10 || bare.includes('%')) return `${(n * 100).toLocaleString('pt-BR', { maximumFractionDigits: id === 10 ? 2 : decimals })}%`;
    if ((id >= 5 && id <= 8) || [42, 44].includes(id) || /R\$|\[\$/.test(code)) return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ');
    return n.toLocaleString('pt-BR', { maximumFractionDigits: 6 });
};
/** Planilhas visíveis do Excel, com os valores já calculados. */
export const readXlsx = async (data: ArrayBuffer): Promise<Sheet[]> => {
    const { default: JSZip } = await import('jszip'); let zip; try { zip = await JSZip.loadAsync(data); } catch { throw new Error('Este arquivo não é uma planilha .xlsx válida. Planilhas .xls antigas precisam ser salvas como .xlsx.'); }
    const xml = async (path: string) => { const f = zip.file(path.replace(/^\//, '')); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };
    const all = (root: Document | Element | null, tag: string) => (root ? [...root.getElementsByTagNameNS('*', tag)] : []), words = (el: Element) => all(el, 't').filter(t => t.parentElement?.localName !== 'rPh').map(t => t.textContent).join('');
    const book = await xml('xl/workbook.xml'), links = await xml('xl/_rels/workbook.xml.rels'), styles = await xml('xl/styles.xml'); if (!book) throw new Error('Este arquivo não é uma planilha .xlsx válida. Planilhas .xls antigas precisam ser salvas como .xlsx.');
    const texts = all(await xml('xl/sharedStrings.xml'), 'si').map(words), codes = new Map(all(styles, 'numFmt').map(f => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') || ''])), looks = all(all(styles, 'cellXfs')[0] || null, 'xf').map(x => Number(x.getAttribute('numFmtId') || 0)), old = /^(1|true)$/.test(all(book, 'workbookPr')[0]?.getAttribute('date1904') || '');
    const target = new Map(all(links, 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target') || ''])), out: Sheet[] = [];
    for (const s of all(book, 'sheet')) {
        if (/hidden/i.test(s.getAttribute('state') || '')) continue;
        const to = target.get([...s.attributes].find(a => a.localName === 'id')?.value || '') || '', page = await xml(to.startsWith('/') ? to : `xl/${to}`), rows: string[][] = [];
        for (const row of all(page, 'row')) { const line: string[] = []; for (const c of all(row, 'c')) { const type = c.getAttribute('t'), raw = all(c, 'v')[0]?.textContent || '', look = looks[Number(c.getAttribute('s') || 0)] || 0, at = c.getAttribute('r') ? column(c.getAttribute('r')!) : line.length; if (at > 200) continue; while (line.length < at) line.push(''); line[at] = (type === 's' ? texts[Number(raw)] || '' : type === 'inlineStr' ? words(c) : type === 'b' ? (raw === '1' ? 'Sim' : 'Não') : type === 'str' || type === 'e' ? raw : shown(raw, look, codes.get(look) || '', old)).replace(/\s+/g, ' ').trim(); } if (line.some(Boolean)) rows.push(line); }
        // Colunas vazias à esquerda e no meio não viram colunas do slide.
        const width = Math.max(0, ...rows.map(r => r.length)), used = Array.from({ length: width }, (_, i) => i).filter(i => rows.some(r => r[i])); if (rows.length) out.push({ name: s.getAttribute('name') || '', rows: rows.map(r => used.map(i => r[i] || '')) });
    }
    if (!out.length) throw new Error('O arquivo está vazio.'); return out;
};

/** Texto de um documento como HTML. */
export const readHtml = async (file: File) => { const kind = extension(file.name); if (kind === 'docx') return (await (await import('mammoth')).convertToHtml({ arrayBuffer: await file.arrayBuffer() })).value; const text = (await file.text()).replace(/^\ufeff/, ''); return kind.startsWith('htm') ? text : (await import('../../main/mcp/markdown')).markdown(text); };
export const readSheets = async (file: File): Promise<Sheet[]> => { if (extension(file.name) === 'xlsx') return readXlsx(await file.arrayBuffer()); const rows = readCsv((await file.text()).replace(/^\ufeff/, '')); if (!rows.length) throw new Error('O arquivo está vazio.'); return [{ name: baseName(file.name), rows }]; };

const NUMBER = /^-?\s*(R\$\s*)?-?[\d.]+(,\d+)?\s*%?$/, MAX_ROWS = 300;
/** Tabela em slides: a primeira linha com mais de uma coluna preenchida é o cabeçalho; o que vem antes é título. */
export const tableSlides = async (title: string, rows: string[][]): Promise<{ slides: DraftSlide[]; cut: number }> => {
    const { paginate } = await import('../../engine/components/workspace/Presentations/deckModel');
    const at = Math.max(0, rows.findIndex(r => r.filter(v => v.trim()).length > 1)), head = rows[at] || [], body = rows.slice(at + 1), width = Math.max(head.length, ...body.map(r => r.length), 0), columns = Array.from({ length: width }, (_, i) => head[i] || '');
    const right = columns.map((_, i) => i).filter(i => { const filled = body.map(r => r[i]?.trim()).filter(Boolean) as string[]; return i > 0 && filled.length > 0 && filled.every(v => NUMBER.test(v)); });
    return { slides: paginate({ layout: 'table', title, table: { columns, rows: body.slice(0, MAX_ROWS).map(r => columns.map((_, i) => r[i] || '')), right } }), cut: Math.max(0, body.length - MAX_ROWS) };
};
/** Texto colado: do Excel ou do Google Planilhas vira tabela; o resto segue a marcação simples (#, -, 1.). */
export const pastedSlides = async (text: string, title: string): Promise<DraftSlide[]> => {
    const lines = text.replace(/\r/g, '').trim().split('\n'), cells = lines.map(l => l.split('\t'));
    if (lines.length > 1 && cells.filter(c => c.length > 1).length >= lines.length * 0.8) return (await tableSlides(title || 'Tabela', cells)).slides;
    const [{ htmlSlides }, { markdown }] = await Promise.all([import('../../engine/components/workspace/Presentations/deckContent'), import('../../main/mcp/markdown')]);
    // Sem títulos marcados, uma linha curta depois de um espaço em branco abre um slide.
    const marked = lines.some(l => /^#{1,3}\s/.test(l.trim())), body = marked ? lines : lines.map((l, i) => { const v = l.trim(), alone = (!i || !lines[i - 1].trim()) && Boolean(lines[i + 1]?.trim()); return v && v.length <= 70 && alone && !/[.;:,]$/.test(v) && !/^([-*•]|\d+[.)])\s/.test(v) ? `## ${v}` : l; });
    return htmlSlides(markdown(body.join('\n')), { title: title || body[0]?.replace(/^#+\s*/, '') || 'Texto', cover: Boolean(title) });
};
