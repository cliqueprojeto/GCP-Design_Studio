/** Operações sobre tabelas: linhas, colunas, mesclagem, preenchimento, totais e gráfico vinculado. A linha 0 é a primeira da grade. */
import { isMany } from './chart';
import { compute, formatCell, loops, moveRefs, refsOf, type ColumnFormula, type FormulaFormat } from './formula';
import type { CanvasNode, CellLook, ChartLink, ChartType, NodeChart, NodeTable } from './types';

export interface CellRange { r1: number; c1: number; r2: number; c2: number }
/** `cols` diz para onde foi cada coluna (-1: excluída), para o gráfico vinculado acompanhar. */
export interface TableChange { table: NodeTable; cols?: (c: number) => number; range?: CellRange | null }
export const MAX_COLS = 14, MAX_ROWS = 60;
export type TableLook = NonNullable<NodeTable['look']>;
export const TABLE_LOOKS: [TableLook, string][] = [['lines', 'Linhas'], ['bands', 'Faixas'], ['grid', 'Grade'], ['clean', 'Limpa']];

export const gridOf = (t: NodeTable) => [t.columns, ...t.rows, ...(t.footer ? [t.footer] : [])];
export const norm = (a: CellRange): CellRange => ({ r1: Math.min(a.r1, a.r2), c1: Math.min(a.c1, a.c2), r2: Math.max(a.r1, a.r2), c2: Math.max(a.c1, a.c2) });
export const whole = (t: NodeTable): CellRange => ({ r1: 0, c1: 0, r2: gridOf(t).length - 1, c2: t.columns.length - 1 });
export const single = (r: number, c: number): CellRange => ({ r1: r, c1: c, r2: r, c2: c });

/** Número escrito à brasileira ou à americana. */
export const toNumber = (value: string) => { let v = String(value).replace(/[^\d,.-]/g, ''); if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.'); else if (/^-?\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, ''); return Number(v) || 0; };
export const isNumber = (value: string) => /^\s*-?(R\$)?\s*-?\d[\d.,]*\s*%?\s*$/.test(value);
const like = (sample: string, value: number) => { const places = Math.min(4, (sample.match(/,(\d+)\s*%?\s*$/)?.[1] || '').length), text = value.toLocaleString('pt-BR', { minimumFractionDigits: places, maximumFractionDigits: Math.max(places, Number.isInteger(value) ? 0 : 2), useGrouping: /R\$|\d\.\d{3}/.test(sample) || Math.abs(value) >= 10000 }); return `${/R\$/.test(sample) ? 'R$ ' : ''}${text}${/%/.test(sample) ? '%' : ''}`; };
export const numericColumn = (t: NodeTable, c: number) => { const list = t.rows.map(row => row[c] || '').filter(v => v.trim()); return list.length > 0 && list.filter(isNumber).length >= list.length * 0.7; };

const prune = (t: NodeTable): NodeTable => {
    const rows = gridOf(t).length, cols = t.columns.length, merges = t.merges?.filter(m => m.r + m.rs <= rows && m.c + m.cs <= cols && m.rs * m.cs > 1), cells = Object.fromEntries(Object.entries(t.cells || {}).filter(([key, look]) => { const [r, c] = key.split(':').map(Number); return r < rows && c < cols && Object.values(look).some(v => v !== undefined); }));
    const auto = t.auto?.filter(f => f.c < cols && refsOf(f.expr).every(c => c < cols));
    return { ...t, auto: auto?.length ? auto : undefined, merges: merges?.length ? merges : undefined, cells: Object.keys(cells).length ? cells : undefined, widths: t.widths?.length === cols ? t.widths : undefined, heights: t.heights?.length === rows ? t.heights : undefined, right: t.right?.filter(c => c < cols) };
};
/** Linha de total calculada: soma as colunas de números. */
const totals = (t: NodeTable): NodeTable => { if (!t.sum || !t.footer) return t; const footer = t.columns.map((_, c) => { if (t.noSum?.includes(c) || !numericColumn(t, c)) return t.footer![c] || (c ? '' : 'Total'); const list = t.rows.map(row => row[c] || '').filter(isNumber), sum = list.reduce((a, v) => a + toNumber(v), 0); return like(list.reduce((a, v) => (v.length > a.length ? v : a), ''), Math.round(sum * 100) / 100); }); return { ...t, footer }; };
/** Número de uma célula para as fórmulas; 10% vale 0,1 e texto não conta. */
const cellNumber = (value = ''): number | null => (/^\s*-?\s*(R\$)?\s*-?\d[\d.,]*\s*[^\d]{0,12}$/.test(value) ? toNumber(value) / (/%\s*$/.test(value) ? 100 : 1) : null);
/** Preenche as colunas calculadas. Uma fórmula pode usar outra coluna calculada. */
const calculate = (t: NodeTable): NodeTable => {
    if (!t.auto?.length) return t;
    const body = t.noHead ? [t.columns, ...t.rows] : t.rows, known = new Map<string, number | null>(), sums = new Map<number, number>(), busy = new Set<string>();
    const value = (r: number, c: number): number | null => {
        const f = t.auto!.find(item => item.c === c); if (!f) return cellNumber(body[r][c]);
        const key = `${r}:${c}`; if (known.has(key)) return known.get(key)!; if (busy.has(key)) return null; busy.add(key);
        let out: number | null = null;
        if (!refsOf(f.expr).length || refsOf(f.expr).some(ref => value(r, ref) !== null)) try { const v = compute(f.expr, { ref: ref => value(r, ref), total, running: ref => { let sum = 0; for (let i = 0; i <= r; i++) sum += value(i, ref) || 0; return sum; } }); out = Number.isFinite(v) ? v : null; } catch { out = null; }
        busy.delete(key); known.set(key, out); return out;
    }, total = (c: number) => { if (!sums.has(c)) sums.set(c, body.reduce((sum, _, r) => sum + (value(r, c) || 0), 0)); return sums.get(c)!; };
    const next = body.map((row, r) => row.map((cell, c) => { const f = t.auto!.find(item => item.c === c); if (!f) return cell; const v = value(r, c); return v === null ? '' : formatCell(v, f.format); }));
    return t.noHead ? { ...t, columns: next[0], rows: next.slice(1) } : { ...t, rows: next };
};
/** No total, uma razão é refeita com os totais: somar porcentagens de cada linha não faz sentido. */
const closing = (t: NodeTable): NodeTable => {
    if (!t.sum || !t.footer || !t.auto?.length) return t;
    const footer = [...t.footer];
    t.auto.forEach(f => {
        if (t.noSum?.includes(f.c)) return;
        if (/ACUMULADO|MIN\(|MAX\(|MEDIA/.test(f.expr)) { footer[f.c] = ''; return; }
        if (!f.expr.includes('/')) return;
        try { const v = compute(f.expr, { ref: c => cellNumber(footer[c]), total: c => cellNumber(footer[c]) || 0, running: () => NaN }); footer[f.c] = refsOf(f.expr).some(c => cellNumber(footer[c]) !== null) ? formatCell(v, f.format) : ''; } catch { footer[f.c] = ''; }
    });
    return { ...t, footer };
};
const settle = (t: NodeTable) => closing(totals(calculate(t)));
/** Formato que combina com as colunas usadas. */
export const guessFormat = (t: NodeTable, expr: string): FormulaFormat => { const refs = refsOf(expr), kind = (c: number): FormulaFormat => { const own = t.auto?.find(f => f.c === c)?.format, text = t.rows.map(row => row[c] || '').join(' '); return own || (/R\$/.test(text) || (!/\d/.test(text) && /valor|pre[çc]o|custo|total|or[çc]/i.test(t.columns[c] || '')) ? 'brl' : /%/.test(text) ? 'percent' : 'number'); }, kinds = refs.map(kind); if (/^\{\d+\}\/(\{\d+\}|TOTAL\(\{\d+\}\))$/.test(expr) && (refs.length < 2 || kinds[0] === kinds[1])) return 'percent'; if (kinds.includes('brl')) return 'brl'; return kinds.length && kinds.every(k => k === 'percent') ? 'percent' : 'number'; };
/** Coluna calculada: nova, quando `c` é o número de colunas, ou uma que já existe. Sem expressão, os valores ficam e a fórmula sai. */
export const setFormula = (t: NodeTable, c: number, expr: string, format?: FormulaFormat, name?: string): TableChange => {
    const base = c >= t.columns.length ? (t.columns.length >= MAX_COLS ? null : insertColumn(t, t.columns.length).table) : t; if (!base) return { table: t };
    const at = Math.min(c, base.columns.length - 1), others = (base.auto || []).filter(f => f.c !== at); if (expr && loops(others, at, expr)) return { table: t };
    const grid = gridOf(base).map(row => [...row]); if (name !== undefined && !base.noHead) grid[0][at] = name;
    return { table: withGrid({ ...base, auto: expr ? [...others, { c: at, expr, format: format || guessFormat(base, expr) }] : others }, grid), range: { r1: 0, r2: grid.length - 1, c1: at, c2: at } };
};
export const formulaAt = (t: NodeTable, r: number, c: number): ColumnFormula | undefined => (r >= (t.noHead ? 0 : 1) && !(t.footer && r === gridOf(t).length - 1) ? t.auto?.find(f => f.c === c) : undefined);
export const withGrid = (t: NodeTable, grid: string[][]): NodeTable => { const cols = Math.max(...grid.map(row => row.length)), full = grid.map(row => Array.from({ length: cols }, (_, c) => row[c] ?? '')), footer = t.footer && full.length > 1 ? full[full.length - 1] : undefined; return settle(prune({ ...t, columns: full[0], rows: full.slice(1, footer ? -1 : undefined), footer })); };

/** Refaz índices depois de inserir ou excluir linhas e colunas. */
const remap = (t: NodeTable, grid: string[][], row: (r: number) => number, col: (c: number) => number, widths?: number[], heights?: number[]): NodeTable => {
    const cells: Record<string, CellLook> = {}, merges = (t.merges || []).flatMap(m => {
        const rs = Array.from({ length: m.rs }, (_, i) => row(m.r + i)).filter(v => v >= 0), cs = Array.from({ length: m.cs }, (_, i) => col(m.c + i)).filter(v => v >= 0);
        return rs.length && cs.length ? [{ r: rs[0], c: cs[0], rs: rs[rs.length - 1] - rs[0] + 1, cs: cs[cs.length - 1] - cs[0] + 1 }] : [];
    });
    Object.entries(t.cells || {}).forEach(([key, look]) => { const [r, c] = key.split(':').map(Number), a = row(r), b = col(c); if (a >= 0 && b >= 0) cells[`${a}:${b}`] = look; });
    return withGrid({ ...t, cells, merges, widths, heights, right: t.right?.map(col).filter(c => c >= 0), noSum: t.noSum?.map(col).filter(c => c >= 0), auto: t.auto?.flatMap(f => { const c = col(f.c), expr = moveRefs(f.expr, col); return c >= 0 && expr ? [{ ...f, c, expr }] : []; }) }, grid);
};
const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
export const insertRow = (t: NodeTable, at: number): TableChange => {
    const grid = gridOf(t); if (grid.length >= MAX_ROWS) return { table: t };
    const r = Math.max(t.noHead ? 0 : 1, Math.min(at, grid.length - (t.footer ? 1 : 0))), next = [...grid]; next.splice(r, 0, t.columns.map(() => ''));
    const heights = t.heights && [...t.heights]; heights?.splice(r, 0, average(heights));
    return { table: remap(t, next, i => (i >= r ? i + 1 : i), c => c, t.widths, heights), range: { r1: r, r2: r, c1: 0, c2: t.columns.length - 1 } };
};
export const insertColumn = (t: NodeTable, at: number): TableChange => {
    if (t.columns.length >= MAX_COLS) return { table: t };
    const c = Math.max(0, Math.min(at, t.columns.length)), move = (i: number) => (i >= c ? i + 1 : i), grid = gridOf(t).map(row => { const out = [...row]; out.splice(c, 0, ''); return out; }), widths = t.widths && [...t.widths]; widths?.splice(c, 0, average(widths));
    return { table: remap(t, grid, r => r, move, widths, t.heights), cols: move, range: { r1: 0, r2: grid.length - 1, c1: c, c2: c } };
};
export const removeRows = (t: NodeTable, from: number, to: number): TableChange => {
    const grid = gridOf(t), keep = grid.filter((_, r) => r < from || r > to); if (!keep.length) return { table: t };
    const table = to === grid.length - 1 && t.footer ? { ...t, footer: undefined, sum: undefined } : t;
    return { table: remap(table, keep, r => (r < from ? r : r > to ? r - (to - from + 1) : -1), c => c, t.widths, t.heights?.filter((_, r) => r < from || r > to)), range: null };
};
export const removeColumns = (t: NodeTable, from: number, to: number): TableChange => {
    if (to - from + 1 >= t.columns.length) return { table: t };
    const out = (c: number) => c >= from && c <= to, move = (c: number) => (c < from ? c : c > to ? c - (to - from + 1) : -1);
    return { table: remap(t, gridOf(t).map(row => row.filter((_, c) => !out(c))), r => r, move, t.widths?.filter((_, c) => !out(c)), t.heights), cols: move, range: null };
};

const touches = (m: { r: number; c: number; rs: number; cs: number }, a: CellRange) => m.r <= a.r2 && m.r + m.rs - 1 >= a.r1 && m.c <= a.c2 && m.c + m.cs - 1 >= a.c1;
/** Seleção que não corta uma célula mesclada ao meio. */
export const expand = (t: NodeTable, range: CellRange): CellRange => { let a = norm(range); for (let i = 0; i < 20; i++) { const next = (t.merges || []).filter(m => touches(m, a)).reduce((s, m) => ({ r1: Math.min(s.r1, m.r), c1: Math.min(s.c1, m.c), r2: Math.max(s.r2, m.r + m.rs - 1), c2: Math.max(s.c2, m.c + m.cs - 1) }), a); if (JSON.stringify(next) === JSON.stringify(a)) break; a = next; } return a; };
export const merged = (t: NodeTable, a: CellRange) => (t.merges || []).some(m => touches(m, a));
export const mergeCells = (t: NodeTable, range: CellRange): TableChange => {
    const a = expand(t, range); if (a.r1 === a.r2 && a.c1 === a.c2) return { table: t };
    const grid = gridOf(t).map(row => [...row]), text: string[] = [];
    for (let r = a.r1; r <= a.r2; r++) for (let c = a.c1; c <= a.c2; c++) { if (grid[r][c].trim()) text.push(grid[r][c]); grid[r][c] = ''; }
    grid[a.r1][a.c1] = text.join('\n');
    return { table: withGrid({ ...t, merges: [...(t.merges || []).filter(m => !touches(m, a)), { r: a.r1, c: a.c1, rs: a.r2 - a.r1 + 1, cs: a.c2 - a.c1 + 1 }] }, grid), range: a };
};
export const splitCells = (t: NodeTable, range: CellRange): TableChange => ({ table: prune({ ...t, merges: (t.merges || []).filter(m => !touches(m, norm(range))) }), range });

export const lookCells = (t: NodeTable, range: CellRange, look: Partial<CellLook>): TableChange => { const a = norm(range), cells = { ...t.cells }; for (let r = a.r1; r <= a.r2; r++) for (let c = a.c1; c <= a.c2; c++) cells[`${r}:${c}`] = { ...cells[`${r}:${c}`], ...look }; return { table: prune({ ...t, cells }), range }; };
/** Escreve uma matriz a partir de uma célula; a tabela cresce se precisar. */
export const writeCells = (t: NodeTable, r: number, c: number, values: string[][]): TableChange => {
    const old = gridOf(t), foot = t.footer ? 1 : 0, tall = Math.min(MAX_ROWS, r + values.length), wide = Math.min(MAX_COLS, Math.max(t.columns.length, c + Math.max(...values.map(row => row.length)))), extra = Math.max(0, tall - old.length);
    let next = t; for (let i = 0; i < extra; i++) next = insertRow(next, gridOf(next).length - foot).table; for (let i = t.columns.length; i < wide; i++) next = insertColumn(next, i).table;
    const grid = gridOf(next).map(row => [...row]); values.forEach((row, i) => row.forEach((v, j) => { if (grid[r + i] && c + j < wide) grid[r + i][c + j] = v; }));
    return { table: withGrid(next, grid), range: { r1: r, c1: c, r2: Math.min(grid.length - 1, r + values.length - 1), c2: Math.min(wide - 1, c + Math.max(...values.map(row => row.length)) - 1) } };
};
export const clearCells = (t: NodeTable, range: CellRange): TableChange => { const a = norm(range); return { table: withGrid(t, gridOf(t).map((row, r) => row.map((v, c) => (r >= a.r1 && r <= a.r2 && c >= a.c1 && c <= a.c2 ? '' : v)))), range }; };
export const cellsText = (t: NodeTable, range: CellRange) => { const a = norm(range); return gridOf(t).slice(a.r1, a.r2 + 1).map(row => row.slice(a.c1, a.c2 + 1).map(v => v.replace(/[\t\n]+/g, ' ')).join('\t')).join('\n'); };
export const parseCells = (text: string) => text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(line => line.split('\t'));

const LISTS = [['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'], ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'], ['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'], ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'], ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']];
const cased = (sample: string, word: string) => (sample === sample.toUpperCase() ? word.toUpperCase() : sample[0] === sample[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word);
const day = (v: string) => { const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) / 864e5 : NaN; };
/** Continua uma sequência: números, datas, meses, dias da semana e textos numerados. O resto se repete. */
export const series = (source: string[], count: number): string[] => {
    const n = source.length, last = source[n - 1] || '', out = (make: (i: number) => string) => Array.from({ length: count }, (_, i) => make(i + 1));
    if (source.every(v => !v.trim())) return out(() => '');
    if (source.every(v => !Number.isNaN(day(v)))) { const by = n > 1 ? day(last) - day(source[n - 2]) : 1; return out(i => new Date((day(last) + by * i) * 864e5).toLocaleDateString('pt-BR', { timeZone: 'UTC' })); }
    if (source.every(isNumber)) { if (n < 2) return out(() => last); const by = toNumber(last) - toNumber(source[n - 2]); return out(i => like(last, Math.round((toNumber(last) + by * i) * 1e4) / 1e4)); }
    const list = LISTS.find(words => source.every(v => words.includes(v.trim().toLowerCase())));
    if (list) { const at = (v: string) => list.indexOf(v.trim().toLowerCase()), by = n > 1 ? at(last) - at(source[n - 2]) || 1 : 1; return out(i => cased(last.trim(), list[(((at(last) + by * i) % list.length) + list.length) % list.length])); }
    const tail = last.match(/^(.*\D)(\d{1,9})$/);
    if (tail && source.every(v => v.startsWith(tail[1]))) { const by = n > 1 ? +tail[2] - +(source[n - 2].slice(tail[1].length) || 0) || 1 : 1; return out(i => tail[1] + String(+tail[2] + by * i).padStart(tail[2].length, '0')); }
    return out(i => source[(i - 1) % n]);
};
/** Preenche de uma seleção até outra maior, para baixo ou para a direita. */
export const fillCells = (t: NodeTable, from: CellRange, to: CellRange): TableChange => {
    const a = norm(from), b = norm(to), grid = gridOf(t).map(row => [...row]), last = grid.length - 1 - (t.sum ? 1 : 0), down = Math.min(b.r2, last), cells = { ...t.cells }, look = (r: number, c: number, r0: number, c0: number) => { const own = t.cells?.[`${r0}:${c0}`]; if (own) cells[`${r}:${c}`] = own; };
    if (down > a.r2) for (let c = a.c1; c <= a.c2; c++) series(grid.slice(a.r1, a.r2 + 1).map(row => row[c]), down - a.r2).forEach((v, i) => { grid[a.r2 + 1 + i][c] = v; look(a.r2 + 1 + i, c, a.r2, c); });
    else if (b.c2 > a.c2) for (let r = a.r1; r <= a.r2; r++) series(grid[r].slice(a.c1, a.c2 + 1), b.c2 - a.c2).forEach((v, i) => { grid[r][a.c2 + 1 + i] = v; look(r, a.c2 + 1 + i, r, a.c2); });
    return { table: withGrid({ ...t, cells }, grid), range: { ...a, r2: Math.max(a.r2, down), c2: down > a.r2 ? a.c2 : Math.max(a.c2, b.c2) } };
};
export const sortRows = (t: NodeTable, c: number, up: boolean): TableChange => {
    const base = t.noHead ? [t.columns, ...t.rows] : t.rows, numeric = numericColumn(t, c), order = base.map((_, i) => i).sort((x, y) => { const a = base[x][c] || '', b = base[y][c] || ''; if (!a !== !b) return a ? -1 : 1; const v = numeric ? toNumber(a) - toNumber(b) : !Number.isNaN(day(a)) && !Number.isNaN(day(b)) ? day(a) - day(b) : a.localeCompare(b, 'pt-BR', { numeric: true }); return up ? v : -v; });
    // Mesclas entre linhas perderiam o sentido depois de ordenar.
    const first = t.noHead ? 0 : 1, to = (r: number) => (r < first || r >= first + base.length ? r : first + order.indexOf(r - first)), sorted = order.map(i => base[i]), free = { ...t, merges: t.merges?.filter(m => m.rs === 1) };
    return { table: remap(free, [...(first ? [t.columns] : []), ...sorted, ...(t.footer ? [t.footer] : [])], to, x => x, t.widths, t.heights) };
};
export const setTotal = (t: NodeTable, on: boolean): TableChange => { if (on === Boolean(t.sum && t.footer)) return { table: t }; if (!on) return { ...removeRows(t, gridOf(t).length - 1, gridOf(t).length - 1) }; return { table: settle(prune({ ...t, footer: t.footer || t.columns.map(() => ''), sum: true, heights: t.heights && !t.footer ? [...t.heights, average(t.heights)] : t.heights })) }; };

// ---------------------------------------------------------------- gráfico vinculado
/** Colunas de texto e de números que formam o gráfico. */
export const chartColumns = (t: NodeTable, range?: CellRange | null): { by: number; values: number[] } => {
    const cols = t.columns.map((_, c) => c), picked = range && range.c1 !== range.c2 ? cols.slice(norm(range).c1, norm(range).c2 + 1) : cols, numbers = picked.filter(c => numericColumn(t, c)), names = picked.filter(c => !numbers.includes(c));
    // Sem escolha, só entram números da mesma natureza: reais com reais, quantidades com quantidades.
    const kind = (c: number) => { const text = t.rows.map(row => row[c] || '').join(' '); return /R\$/.test(text) ? 'brl' : /%/.test(text) ? 'percent' : ''; }, summed = numbers.filter(c => !t.noSum?.includes(c)), main = summed.length ? summed : numbers, values = picked === cols ? main.filter(c => kind(c) === kind(main[main.length - 1])) : numbers;
    return { by: names[0] ?? cols.find(c => !numericColumn(t, c)) ?? -1, values: values.slice(0, 6) };
};
export const readTable = (t: NodeTable, link: Pick<ChartLink, 'by' | 'value'>): Pick<NodeChart, 'items' | 'series' | 'format'> => {
    const by = Number(link.by), values = (link.value || '').split(',').filter(Boolean).map(Number).filter(c => c >= 0 && c < t.columns.length), body = (t.noHead ? [t.columns, ...t.rows] : t.rows).filter(row => row.some(v => v.trim())), name = (row: string[], i: number) => (by >= 0 && row[by]?.trim()) || `Linha ${i + 1}`;
    if (!values.length) { const count = new Map<string, number>(); body.forEach((row, i) => count.set(name(row, i), (count.get(name(row, i)) || 0) + 1)); return { items: [...count].map(([label, value]) => ({ label, value })), series: undefined, format: undefined }; }
    const all = body.map(row => row[values[0]] || ''), items = body.map((row, i) => ({ label: name(row, i), value: toNumber(row[values[0]] || ''), ...(values.length > 1 ? { values: values.map(c => toNumber(row[c] || '')) } : {}) })).slice(0, 40);
    return { items, series: values.length > 1 ? values.map((c, i) => (!t.noHead && t.columns[c].trim()) || `Série ${i + 1}`) : undefined, format: all.some(v => /R\$/.test(v)) ? 'brl' : all.some(v => /%/.test(v)) ? 'percent' : undefined };
};
const ONE: Partial<Record<ChartType, ChartType>> = { columnGroup: 'column', columnStack: 'column', barStack: 'bar', lines: 'line', areaStack: 'area', dots: 'column', scatter: 'column', radar: 'column' }, MANY: Partial<Record<ChartType, ChartType>> = { column: 'columnGroup', bar: 'barStack', line: 'lines', area: 'areaStack' };
export const fitType = (type: ChartType, count: number): ChartType => (count > 1 ? MANY[type] : ONE[type]) || type;
export const chartFrom = (node: CanvasNode, type: ChartType, range?: CellRange | null): NodeChart => {
    const { by, values } = chartColumns(node.table!, range), used = MANY[type] || ONE[type] ? values : values.slice(0, 1), link: ChartLink = { kind: 'table', id: node.id, name: 'tabela do slide', by: String(by), value: used.join(','), op: used.length ? 'sum' : 'count' }, data = readTable(node.table!, link);
    return { type: fitType(type, data.series?.length || 1), title: used.length === 1 ? node.table!.columns[used[0]]?.trim() || '' : '', ...data, link };
};
/** Gráfico do tipo escolhido, sem trocar por outro: o que falta aparece em `problem`. */
export const chartOfType = (node: CanvasNode, type: ChartType, by: number, values: number[]): { chart: NodeChart; problem?: string } => {
    const many = isMany(type), used = many ? values : values.slice(0, 1), link: ChartLink = { kind: 'table', id: node.id, name: 'tabela do slide', by: String(by), value: used.join(','), op: used.length ? 'sum' : 'count' }, data = readTable(node.table!, link), top = Math.max(0, ...data.items.map(i => i.value));
    const problem = !data.items.length ? 'A tabela ainda não tem dados' : many && used.length < 2 ? 'Pede 2 colunas de números' : type === 'progress' && (top > 100 || !used.length) ? 'Pede valores de 0 a 100' : type === 'people' && (top > 100 || !used.length) ? 'Pede um número até 100' : type === 'radar' && data.items.length < 3 ? 'Pede 3 linhas ou mais' : undefined;
    return { problem, chart: { type, title: used.length === 1 && !node.table!.noHead ? node.table!.columns[used[0]]?.trim() || '' : '', ...data, link } };
};
/** Troca a tabela e atualiza na hora os gráficos ligados a ela. */
export const replaceTable = (nodes: CanvasNode[], next: CanvasNode, cols: (c: number) => number = c => c): CanvasNode[] => nodes.map(n => {
    if (n.id === next.id) return next;
    if (n.chart?.link?.kind !== 'table' || n.chart.link.id !== next.id || !next.table) return n;
    const by = cols(Number(n.chart.link.by)), had = (n.chart.link.value || '').split(',').filter(Boolean).map(Number), values = had.map(cols).filter(c => c >= 0);
    if (had.length && !values.length) return { ...n, chart: { ...n.chart, link: undefined } };
    const link = { ...n.chart.link, by: String(by), value: values.join(',') }, data = readTable(next.table, link);
    return { ...n, chart: { ...n.chart, ...data, format: data.format || n.chart.format, type: fitType(n.chart.type, data.series?.length || 1), link } };
});

export const TABLE_MODELS: { id: string; label: string; table: NodeTable }[] = [
    { id: 'blank', label: 'Em branco', table: { columns: ['', '', ''], rows: [['', '', ''], ['', '', ''], ['', '', '']] } },
    { id: 'budget', label: 'Orçamento', table: { columns: ['Item', 'Quantidade', 'Valor unitário', 'Total'], rows: [['', '', '', ''], ['', '', '', ''], ['', '', '', '']], footer: ['Total', '', '', ''], sum: true, noSum: [1, 2], auto: [{ c: 3, expr: '{1}*{2}', format: 'brl' }] } },
    { id: 'schedule', label: 'Cronograma', table: { columns: ['Etapa', 'Início', 'Fim', 'Responsável'], rows: [['', '', '', ''], ['', '', '', ''], ['', '', '', '']] } },
    { id: 'goals', label: 'Metas', table: { columns: ['Meta', 'Previsto', 'Realizado', 'Alcançado'], rows: [['', '', '', ''], ['', '', '', ''], ['', '', '', '']], auto: [{ c: 3, expr: '{2}/{1}', format: 'percent' }] } },
    { id: 'compare', label: 'Comparativo', table: { columns: ['', 'Opção A', 'Opção B'], rows: [['', '', ''], ['', '', ''], ['', '', '']] } },
];
