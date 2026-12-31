/** Conteúdo do GCP (páginas, modelos, bases e orçamentos) transformado em slides, com a referência da origem. */
import type { JSONContent } from '@tiptap/core';
import type { Project } from '../../../types';
import { budgetLines, lineTotal } from '../Docs/page/budgetReadjustment';
import { databaseTable, type LoadedDatabase } from '../Docs/page/docExport';
import { paginate, type SlideSpec, type SlideTable } from './deckModel';

type People = { id: string; name: string }[];
export type SlideSource = NonNullable<SlideSpec['source']>;
/** Imagem ainda pelo endereço: quem chama envia ou reaproveita o arquivo. */
export type DraftSlide = SlideSpec & { imageUrl?: string };

const brl = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const plain = (el: Element) => {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
    return (copy.textContent || '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
};
const numeric = (value: string) => /^-?\s*(R\$\s*)?-?[\d.]+(,\d+)?\s*%?$/.test(value.trim());
const rightColumns = (rows: string[][], width: number) => Array.from({ length: width }, (_, c) => c).filter(c => { const filled = rows.map(row => row[c] || '').filter(Boolean); return filled.length > 0 && filled.every(numeric); });

const jsonText = (node?: JSONContent): string => (node?.type === 'text' ? node.text || '' : (node?.content || []).map(jsonText).join(''));
/** Base de dados com os filtros, a ordem e as colunas da visualização escolhida. */
export const databaseSlides = (data: NonNullable<LoadedDatabase>, view: unknown, people: People, source?: SlideSource): SlideSpec[] => {
    const rows = (databaseTable(data, view, people).content || []).map(row => (row.content || []).map(jsonText));
    const [columns = [], ...body] = rows;
    const shown = body.length;
    return columns.length ? paginate({ layout: 'table', title: data.schema.title || 'Base de dados', table: { columns, rows: body, right: rightColumns(body, columns.length) }, source, notes: `${shown} linha(s) no momento em que o conteúdo foi trazido.` }) : [];
};

/** Página (HTML do editor) → slides: cada título abre um slide; tabelas, bases e imagens ganham o próprio. */
export const htmlSlides = (html: string, options: { title: string; subtitle?: string; source?: SlideSource; people?: People; databases?: Map<string, LoadedDatabase>; cover?: boolean }): DraftSlide[] => {
    const root = new DOMParser().parseFromString(html, 'text/html').body;
    const { source, people = [], databases = new Map() } = options;
    const out: DraftSlide[] = options.cover === false ? [] : [{ layout: 'cover', title: options.title, subtitle: options.subtitle, source }];
    let heading = options.title, items: string[] = [], pending = false;
    const flush = () => {
        if (items.length) out.push(...paginate({ layout: 'bullets', title: heading, items, source }));
        else if (pending) out.push({ layout: 'section', title: heading, source });
        items = []; pending = false;
    };
    const push = (value: string) => { if (value) items.push(value); };
    const readTable = (el: Element): SlideTable | null => {
        const rows = [...el.querySelectorAll('tr')].map(row => [...row.children].map(cell => plain(cell).replace(/\n/g, ' ')));
        const [columns, ...body] = rows;
        const width = Math.max(0, ...rows.map(row => row.length));
        return columns && width ? { columns: Array.from({ length: width }, (_, i) => columns[i] || ''), rows: body, right: rightColumns(body, width) } : null;
    };
    const own = (spec: DraftSlide) => { if (items.length) flush(); pending = false; out.push(...paginate(spec)); };
    const walk = (el: Element) => {
        const tag = el.tagName.toLowerCase(), type = el.getAttribute('data-type');
        if (/^h[1-6]$/.test(tag)) { const value = plain(el); if (!value) return; if (Number(tag[1]) <= 3) { flush(); heading = value; pending = true; } else push(value); return; }
        if (tag === 'table') { const table = readTable(el); if (table) own({ layout: 'table', title: heading, table, source }); return; }
        if (tag === 'img') { const src = el.getAttribute('src') || ''; if (src) { if (items.length) flush(); pending = false; out.push({ layout: 'image', title: heading, imageUrl: src, source }); } return; }
        if (type === 'database-block') { const data = databases.get(el.getAttribute('data-database-id') || ''); if (data) { if (items.length) flush(); pending = false; out.push(...databaseSlides(data, el.getAttribute('data-view'), people, source)); } return; }
        if (tag === 'ul' || tag === 'ol') { [...el.children].forEach(li => { const nested = [...li.querySelectorAll('ul,ol')]; const copy = li.cloneNode(true) as Element; copy.querySelectorAll('ul,ol,label').forEach(node => node.remove()); push(plain(copy)); nested.filter(n => n.parentElement?.closest('li') === li).forEach(walk); }); return; }
        if (tag === 'blockquote') { const value = plain(el); if (value) own({ layout: 'quote', title: value, source }); return; }
        if (tag === 'p' && !el.querySelector('img')) { push(plain(el)); return; }
        if (tag === 'pre') { push(plain(el)); return; }
        if (el.children.length) { [...el.children].forEach(walk); return; }
        push(plain(el) || (type ? el.getAttribute('data-title') || '' : ''));
    };
    [...root.children].forEach(walk);
    flush();
    return out;
};

/** Orçamento do projeto: resumo, divisão por fase e rubricas. O orçamento é apenas lido. */
export const budgetSlides = (project: Project): SlideSpec[] => {
    const lines = budgetLines(project), source = { label: `Orçamento do projeto ${project.name}` };
    const sum = (list: typeof lines) => list.reduce((total, line) => total + lineTotal(line), 0);
    const total = sum(lines), phases = [...new Set(lines.map(line => line.phase || 'Sem fase'))];
    if (!lines.length) return [];
    return [
        { layout: 'cards', title: `Orçamento · ${project.name}`, cards: [{ value: brl(total), label: 'valor total' }, { value: String(lines.length), label: lines.length === 1 ? 'rubrica' : 'rubricas' }, { value: String(phases.length), label: phases.length === 1 ? 'fase' : 'fases' }], source },
        { layout: 'bars', title: 'Divisão por fase', source, bars: phases.map(label => ({ label, value: sum(lines.filter(line => (line.phase || 'Sem fase') === label)) })).sort((a, b) => b.value - a.value).slice(0, 8).map(bar => ({ ...bar, text: brl(bar.value) })) },
        ...paginate({ layout: 'table', title: 'Rubricas', source, table: {
            columns: ['Rubrica', 'Fase', 'Unid.', 'Qtd.', 'Ocorr.', 'Valor un.', 'Total'], right: [3, 4, 5, 6],
            rows: lines.map(line => [line.name, line.phase, line.unit, line.percent === undefined ? line.quantity.toLocaleString('pt-BR') : `${line.percent.toLocaleString('pt-BR')}%`, line.percent === undefined ? line.occurrence.toLocaleString('pt-BR') : '', brl(line.unitValue), brl(lineTotal(line))]),
            footer: ['Total', '', '', '', '', '', brl(total)],
        } }),
    ];
};
