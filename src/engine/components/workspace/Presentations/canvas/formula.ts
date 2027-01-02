/** Colunas calculadas das tabelas: leitura da fórmula escrita em português, cálculo e receitas prontas. */
export type FormulaFormat = 'brl' | 'number' | 'percent';
/** `expr` guarda as colunas pelo número entre chaves, para continuar certa quando a tabela muda: {1}*{2}. */
export interface ColumnFormula { c: number; expr: string; format?: FormulaFormat }

const FUNCTIONS: Record<string, string> = { soma: 'SOMA', sum: 'SOMA', media: 'MEDIA', average: 'MEDIA', min: 'MIN', minimo: 'MIN', max: 'MAX', maximo: 'MAX', total: 'TOTAL', acumulado: 'ACUMULADO', abs: 'ABS', arred: 'ARRED', round: 'ARRED' };
const plain = (text: string) => [...text].map(ch => { const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); return base.length === 1 ? base : ch; }).join('');
export const letterOf = (c: number) => String.fromCharCode(65 + c);
export const refsOf = (expr: string) => [...new Set([...expr.matchAll(/\{(\d+)\}/g)].map(m => Number(m[1])))];

/** Texto digitado → expressão guardada. Aceita nomes das colunas, letras (B, B2), × ÷, %, vírgula decimal e funções. */
export const parseFormula = (source: string, columns: string[]): { expr: string; error?: string } => {
    const text = source.normalize('NFC').trim().replace(/^=/, ''), low = plain(text), names = columns.map((name, c) => ({ c, name: plain(name.normalize('NFC').trim()) })).filter(item => /\p{L}/u.test(item.name)).sort((a, b) => b.name.length - a.name.length), fail = (error: string) => ({ expr: '', error }), word = /[\p{L}\p{N}_]/u;
    let out = '', i = 0;
    while (i < text.length) {
        const ch = text[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (ch === '[') { const end = text.indexOf(']', i), name = low.slice(i + 1, end).trim(), c = columns.findIndex(item => plain(item.normalize('NFC').trim()) === name); if (end < 0 || c < 0) return fail(`Não há uma coluna chamada “${text.slice(i + 1, end < 0 ? undefined : end)}”.`); out += `{${c}}`; i = end + 1; continue; }
        const digits = text.slice(i).match(/^\d[\d.]*(,\d+)?/);
        if (digits) { let value = digits[0]; if (value.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(value)) value = value.replace(/\./g, '').replace(',', '.'); if (!Number.isFinite(Number(value))) return fail(`“${digits[0]}” não é um número.`); out += value; i += digits[0].length; continue; }
        const sign = ({ '×': '*', '÷': '/', '−': '-', ':': ':' } as Record<string, string>)[ch] || ch;
        if ('+-*/^();:%'.includes(sign)) { out += sign; i++; continue; }
        const call = low.slice(i).match(/^([a-z]+)\s*\(/);
        if (call && FUNCTIONS[call[1]]) { out += `${FUNCTIONS[call[1]]}(`; i += call[0].length; continue; }
        const named = names.find(item => low.startsWith(item.name, i) && !(word.test(item.name[item.name.length - 1]) && word.test(low[i + item.name.length] || '')));
        if (named) { out += `{${named.c}}`; i += named.name.length; continue; }
        const ref = low.slice(i).match(/^\$?([a-z])\$?\d*(?![\p{L}\p{N}_])/u), c = ref ? ref[1].charCodeAt(0) - 97 : -1;
        if (ref && c < columns.length) { out += `{${c}}`; i += ref[0].length; continue; }
        return fail(`Não entendi “${text.slice(i).split(/[\s+\-*/×÷();]/)[0] || ch}”. Use os nomes das colunas ou as letras de A a ${letterOf(columns.length - 1)}.`);
    }
    out = out.replace(/\{(\d+)\}:\{(\d+)\}/g, (_, a, b) => { const from = Math.min(+a, +b), to = Math.max(+a, +b); return Array.from({ length: to - from + 1 }, (_, k) => `{${from + k}}`).join(';'); });
    if (!out) return fail('Escreva a fórmula.');
    try { compute(out, { ref: () => 1, total: () => 1, running: () => 1 }); } catch (e) { return fail(e instanceof Error ? e.message : 'A fórmula está incompleta.'); }
    return { expr: out };
};
/** Expressão guardada → texto para a pessoa ler e mudar. */
export const formulaText = (expr: string, columns: string[]) => expr
    .replace(/(\d)\.(\d)/g, '$1,$2').replace(/\*/g, ' × ').replace(/\//g, ' ÷ ').replace(/\+/g, ' + ').replace(/(?<=[}\d)%])-/g, ' − ').replace(/;/g, '; ').replace(/MEDIA\(/g, 'MÉDIA(')
    .replace(/\{(\d+)\}/g, (_, c) => { const name = columns[+c]?.trim(), twin = name && columns.filter(item => plain(item.trim()) === plain(name)).length > 1; return !name || twin ? letterOf(+c) : /^[\p{L}][\p{L}\p{N} ]*$/u.test(name) && !FUNCTIONS[plain(name)] ? name : /[[\]]/.test(name) ? letterOf(+c) : `[${name}]`; });

export interface Cells { ref: (c: number) => number | null; total: (c: number) => number; running: (c: number) => number }
/** Calcula a expressão de uma linha. Erros de escrita viram exceção; divisão por zero devolve NaN. */
export const compute = (expr: string, cells: Cells): number => {
    const tokens = expr.match(/\{\d+\}|\d+(?:\.\d+)?|[A-Z]+|[-+*/^();:%]/g) || []; let at = 0;
    const bad = () => new Error('A fórmula está incompleta. Confira os sinais e os parênteses.'), take = (token: string) => { if (tokens[at] !== token) throw bad(); at++; };
    const call = (name: string): number => {
        take('(');
        if (name === 'TOTAL' || name === 'ACUMULADO') { const ref = tokens[at]?.match(/^\{(\d+)\}$/); if (!ref) throw new Error(`${name} pede uma coluna. Exemplo: ${name}(B).`); at++; take(')'); return name === 'TOTAL' ? cells.total(+ref[1]) : cells.running(+ref[1]); }
        const args: (number | null)[] = [];
        for (;;) { const ref = tokens[at]?.match(/^\{(\d+)\}$/), alone = ref && (tokens[at + 1] === ';' || tokens[at + 1] === ')'); if (alone) { args.push(cells.ref(+ref![1])); at++; } else args.push(sum()); if (tokens[at] === ';') { at++; continue; } take(')'); break; }
        const list = args.filter((v): v is number => v !== null);
        if (name === 'ABS') return Math.abs(args[0] || 0);
        if (name === 'ARRED') { const k = 10 ** Math.max(0, Math.min(6, args[1] || 0)); return Math.round((args[0] || 0) * k) / k; }
        if (name === 'SOMA') return list.reduce((a, b) => a + b, 0);
        if (name === 'MEDIA') return list.length ? list.reduce((a, b) => a + b, 0) / list.length : NaN;
        if (name === 'MIN' || name === 'MAX') return list.length ? Math[name === 'MIN' ? 'min' : 'max'](...list) : NaN;
        throw new Error(`A função ${name} não existe aqui.`);
    };
    const unit = (): number => {
        const token = tokens[at]; if (token === undefined) throw bad(); at++; let v: number;
        if (token === '-') return -unit(); if (token === '+') return unit();
        if (token === '(') { v = sum(); take(')'); } else if (token[0] === '{') v = cells.ref(+token.slice(1, -1)) ?? 0; else if (/^\d/.test(token)) v = Number(token); else if (/^[A-Z]/.test(token)) v = call(token); else throw bad();
        while (tokens[at] === '%') { v /= 100; at++; }
        return v;
    };
    const power = (): number => { const v = unit(); if (tokens[at] !== '^') return v; at++; return v ** power(); };
    const product = (): number => { let v = power(); while (tokens[at] === '*' || tokens[at] === '/') { const by = tokens[at++], next = power(); v = by === '*' ? v * next : next ? v / next : NaN; } return v; };
    function sum(): number { let v = product(); while (tokens[at] === '+' || tokens[at] === '-') { const by = tokens[at++], next = product(); v = by === '+' ? v + next : v - next; } return v; }
    const value = sum(); if (at < tokens.length) throw bad();
    return value;
};
export const formatCell = (value: number, format: FormulaFormat = 'number') => {
    if (!Number.isFinite(value)) return '';
    if (format === 'brl') return `${value < -0.004 ? '-' : ''}R$ ${Math.abs(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (format === 'percent') return `${(Math.round(value * 1000) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
    return (Math.round(value * 100) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: Math.abs(value) >= 10000 });
};
/** Refaz as colunas depois de inserir, mover ou excluir. Devolve vazio se uma coluna usada deixou de existir. */
export const moveRefs = (expr: string, to: (c: number) => number) => refsOf(expr).some(c => to(c) < 0) ? '' : expr.replace(/\{(\d+)\}/g, (_, c) => `{${to(+c)}}`);
/** Uma coluna não pode depender dela mesma, nem por meio de outra. */
export const loops = (list: ColumnFormula[], c: number, expr: string) => { const seen = new Set<number>(), visit = (e: string): boolean => refsOf(e).some(ref => { if (ref === c) return true; if (seen.has(ref)) return false; seen.add(ref); const next = list.find(f => f.c === ref); return Boolean(next && visit(next.expr)); }); return visit(expr); };

export interface Recipe { id: string; label: string; hint: string; pick: 'two' | 'many' | 'one' | 'rate' | 'free'; name: string; format?: FormulaFormat; make: (cols: number[], rate: number) => string }
const num = (v: number) => String(Math.round(Math.abs(v) * 1e4) / 1e4);
export const RECIPES: Recipe[] = [
    { id: 'times', label: 'Multiplicar', hint: 'Quantidade × valor', pick: 'two', name: 'Total', make: ([a, b]) => `{${a}}*{${b}}` },
    { id: 'sum', label: 'Somar', hint: 'Junta várias colunas', pick: 'many', name: 'Soma', make: cols => `SOMA(${cols.map(c => `{${c}}`).join(';')})` },
    { id: 'minus', label: 'Diferença', hint: 'Previsto − realizado', pick: 'two', name: 'Diferença', make: ([a, b]) => `{${a}}-{${b}}` },
    { id: 'ratio', label: 'Porcentagem', hint: 'Realizado ÷ previsto', pick: 'two', name: '%', format: 'percent', make: ([a, b]) => `{${a}}/{${b}}` },
    { id: 'share', label: 'Parte do total', hint: 'Quanto cada linha pesa', pick: 'one', name: '% do total', format: 'percent', make: ([a]) => `{${a}}/TOTAL({${a}})` },
    { id: 'mean', label: 'Média', hint: 'Média entre colunas', pick: 'many', name: 'Média', make: cols => `MEDIA(${cols.map(c => `{${c}}`).join(';')})` },
    { id: 'running', label: 'Acumulado', hint: 'Soma linha a linha', pick: 'one', name: 'Acumulado', make: ([a]) => `ACUMULADO({${a}})` },
    { id: 'rate', label: 'Acréscimo ou desconto', hint: 'Aplica uma porcentagem', pick: 'rate', name: 'Reajustado', make: ([a], rate) => `{${a}}*(1${rate < 0 ? '-' : '+'}${num(rate)}%)` },
    { id: 'free', label: 'Escrever fórmula', hint: '(A + B) × 10%', pick: 'free', name: 'Resultado', make: () => '' },
];
