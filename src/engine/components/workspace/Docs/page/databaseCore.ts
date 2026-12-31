/**
 * Bases de dados das páginas (estilo Notion). Sem React: reaproveitável na API.
 *
 * Dados no Firestore (isolados por `institutionId`):
 * - `workspace_databases/{databaseId}`: título e campos (tipo, opções).
 * - `workspace_database_rows/{rowId}`: `databaseId`, `values` ({ [fieldId]: valor }), `position`.
 * O bloco na página guarda só o `databaseId` e a visualização (tabela, quadro, lista, galeria,
 * calendário, cronograma, gráfico ou formulário), então a mesma base pode aparecer em várias páginas.
 */
import { evaluate as evaluateFormula, inspectFormula, toNumber, type FValue } from '../../../../packages/neuro-motor/src/formula';
import { calcColumn, calcOptions } from '../../../../packages/neuro-motor/src/logic';
import type { CalcKind, Property } from '../../../../packages/neuro-motor/src/types';

export type DbFieldType = 'title' | 'text' | 'number' | 'currency' | 'select' | 'multiselect' | 'status' | 'date' | 'checkbox' | 'person' | 'url' | 'email' | 'phone' | 'cpf' | 'cnpj' | 'cep' | 'formula' | 'conditional';
export type DbFormulaOp = '+' | '-' | '*' | '/';

export interface DbOption { id: string; label: string; color: string; archived?: boolean }
export const CONDITIONAL_OP_LABEL = { eq: 'É igual a', ne: 'É diferente de', gt: 'É maior que', gte: 'É maior ou igual a', lt: 'É menor que', lte: 'É menor ou igual a' };
export type DbConditionalResult = { kind: 'text'; text: string } | { kind: 'field'; fieldId: string };
export type DbConditional = { left: string; op: keyof typeof CONDITIONAL_OP_LABEL; right: string; whenTrue: DbConditionalResult; whenFalse: DbConditionalResult };
export const EMPTY_CONDITIONAL: DbConditional = {
    left: '', op: 'eq', right: '', whenTrue: { kind: 'text', text: '' }, whenFalse: { kind: 'text', text: '' },
};
export interface DbField { id: string; name: string; type: DbFieldType; options?: DbOption[]; /** Fórmula: campo A (operação) campo B — ex.: Previsto − Realizado. */ formula?: { a: string; op: DbFormulaOp; b: string; currency?: boolean;
    /** Média dos campos preenchidos (ex.: três cotações), no lugar de A (operação) B. */ average?: string[];
    /** Campo de percentual: a linha que o preenche vale esse % da soma das demais linhas (ex.: Administração). */ percent?: string;
    /** Fórmula escrita, com os campos citados pelo identificador: `{f_1} * {f_2}`. Substitui A (operação) B. */ expr?: string;
    /** Como mostrar o resultado da fórmula escrita; sem isto, número (ou R$, com `currency`). */ format?: 'percent' | 'text' | 'date' }; conditional?: DbConditional; /** Não soma na linha de total (ex.: valor unitário). */ noTotal?: boolean; /** Mostra uma linha de subtotal para cada opção deste campo. */ subtotal?: boolean }
export interface DbSchema { id: string; institutionId: string; title: string; fields: DbField[]; sourceDocId?: string; createdAt?: string; createdBy?: string; updatedAt?: string }
export interface DbRow { id: string; databaseId: string; institutionId: string; values: Record<string, unknown>; position: number; createdAt?: string; createdBy?: string; updatedAt?: string }

export type DbViewType = 'table' | 'board' | 'list' | 'gallery' | 'calendar' | 'timeline' | 'chart' | 'form';
export type DbChartKind = 'bar' | 'barH' | 'line' | 'donut' | 'number';
export type DbFilterOp = 'contains' | 'equals' | 'not_equals' | 'empty' | 'not_empty' | 'gt' | 'lt' | 'checked' | 'unchecked' | 'in'
    /** Guardam o que foi digitado em `values`: versões antigas ignoram o filtro em vez de esconder tudo. */ | 'between' | 'not_contains' | 'starts_with';

export interface DbFilter { fieldId: string; op: DbFilterOp; value?: string; values?: string[] }
export interface DbSort { fieldId: string; dir: 'asc' | 'desc' }
export interface DbViewConfig {
    type: DbViewType;
    groupBy?: string;
    dateField?: string;
    endDateField?: string;
    filters?: DbFilter[];
    sorts?: DbSort[];
    hidden?: string[];
    columnOrder?: string[];
    columnWidths?: Record<string, number>;
    /** Cálculo do rodapé escolhido em cada coluna. Sem escolha, os campos numéricos somam. */
    calcs?: Record<string, CalcKind>;
    chart?: { kind: DbChartKind; groupBy?: string; valueField?: string; agg?: 'count' | 'sum' | 'avg' };
}

export const FIELD_TYPE_LABEL: Record<DbFieldType, string> = {
    title: 'Título', text: 'Texto', number: 'Número', currency: 'Moeda (R$)', select: 'Seleção', multiselect: 'Seleção múltipla',
    status: 'Status', date: 'Data', checkbox: 'Caixa de seleção', person: 'Pessoa', url: 'Link', email: 'E-mail', phone: 'Telefone',
    cpf: 'CPF', cnpj: 'CNPJ', cep: 'CEP', formula: 'Fórmula (diferença, soma…)', conditional: 'Fórmula condicional',
};

export const FORMULA_OP_LABEL: Record<DbFormulaOp, string> = { '+': '+', '-': '−', '*': '×', '/': '÷' };
export const isNumericField = (field?: DbField) => !!field && (field.type === 'number' || field.type === 'currency' || (field.type === 'formula' && field.formula?.format !== 'text' && field.formula?.format !== 'date'));

const localDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Resultado da fórmula escrita. Campo excluído, erro ou divisão por zero deixam a célula vazia. */
export const expressionValue = (field: DbField, values: Record<string, unknown>, sources: Map<string, DbField>, people: { id: string; name: string }[] = []): number | string | null => {
    const { expr = '', format } = field.formula || {};
    try {
        const { refs } = inspectFormula(expr);
        if (refs.some(id => !sources.has(id))) return null;
        // Linha ainda sem nenhum dos campos preenchidos não mostra zero.
        if (isNumericField(field) && refs.length && refs.every(id => sources.get(id)!.type !== 'checkbox' && isEmptyValue(values[id]))) return null;
        const result = evaluateFormula(expr, (id): FValue => {
            const source = sources.get(id)!, value = values[id];
            if (source.type === 'checkbox') return Boolean(value);
            if (isNumericField(source)) return isEmptyValue(value) ? null : Number(value) || 0;
            if (source.type === 'date' || source.type === 'formula') return isEmptyValue(value) ? '' : String(value);
            return valueText(source, value, people);
        });
        if (result === null || result === '') return null;
        if (format === 'text') return typeof result === 'boolean' ? (result ? 'Sim' : 'Não') : typeof result === 'number' ? result.toLocaleString('pt-BR', { maximumFractionDigits: 10 }) : result;
        if (format === 'date') return typeof result === 'number' ? localDay(new Date(result * 86400000)) : /^\d{4}-\d{2}-\d{2}/.test(String(result)) ? String(result).slice(0, 10) : null;
        if (typeof result === 'string' && !/^-?[\d.,\s]+$/.test(result)) return null;
        const number = toNumber(result);
        return !Number.isFinite(number) ? null : field.formula?.currency && Math.abs(number) < 0.005 ? 0 : number;
    } catch { return null; }
};

/** Nome de cada campo dentro da fórmula; nomes repetidos ganham um número. */
export const formulaNames = (fields: DbField[]) => {
    const used = new Map<string, number>();
    return new Map(fields.map(field => {
        const name = field.name.replace(/[{}]/g, '').trim() || 'Campo', key = name.toLocaleLowerCase('pt-BR');
        const count = (used.get(key) || 0) + 1;
        used.set(key, count);
        return [field.id, count > 1 ? `${name} #${count}` : name];
    }));
};
/** Aplica a troca só fora dos textos entre aspas e dos nomes entre chaves. */
const outsideNames = (source: string, change: (part: string) => string) => source.split(/("[^"]*"|'[^']*'|\{[^}]*\})/).map((part, i) => i % 2 ? part : change(part)).join('');
const formulaRefs = (source: string, change: (ref: string) => string) => source.split(/("[^"]*"|'[^']*'|\{[^}]*\})/).map((part, i) => i % 2 && part[0] === '{' ? `{${change(part.slice(1, -1).trim())}}` : part).join('');

/** Fórmula guardada (por identificador) → texto com os nomes atuais e vírgula decimal. */
export const formulaToText = (expr: string, fields: DbField[]) => {
    const names = formulaNames(fields);
    return outsideNames(formulaRefs(expr, id => names.get(id) || 'Coluna excluída'), part => part.replace(/(\d)\.(\d)/g, '$1,$2'));
};

/** Texto digitado → fórmula guardada, ou o motivo de não poder salvar. */
export const textToFormula = (text: string, fields: DbField[]): { expr: string; error?: string } => {
    const ids = new Map([...formulaNames(fields)].map(([id, name]) => [name.toLocaleLowerCase('pt-BR'), id]));
    const missing: string[] = [];
    const named = formulaRefs(text.trim(), name => { const id = ids.get(name.toLocaleLowerCase('pt-BR')); if (!id) missing.push(name); return id || name; });
    // Números em português: 1.234,56 e 1.000. O separador entre argumentos é o ponto e vírgula.
    const expr = outsideNames(named, part => part.replace(/\d[\d.]*(?:,\d+)?/g, number => number.includes(',') ? number.replace(/\./g, '').replace(',', '.') : /^[1-9]\d{0,2}(\.\d{3})+$/.test(number) ? number.replace(/\./g, '') : number));
    if (!expr) return { expr, error: 'Escreva a fórmula.' };
    if (missing.length) return { expr, error: `Campo não encontrado: ${missing.join(', ')}.` };
    try {
        const { refs, unknown } = inspectFormula(expr);
        const loose = refs.filter(ref => !fields.some(field => field.id === ref));
        if (loose.length) return { expr, error: `Coloque o nome do campo entre chaves: {${loose[0]}}.` };
        if (unknown.length) return { expr, error: `Função desconhecida: ${unknown.join(', ')}.` };
    } catch (error) { return { expr, error: `Fórmula incompleta: ${(error as Error).message}.` }; }
    return { expr };
};

/** Campos dos quais uma fórmula depende. */
const formulaSources = (field: DbField): string[] => {
    const f = field.formula;
    if (!f?.expr) return [f?.a, f?.b, ...(f?.average || [])].filter((id): id is string => Boolean(id));
    try { return inspectFormula(f.expr).refs; } catch { return []; }
};

/** A fórmula leva, direta ou indiretamente, de volta ao próprio campo? */
export const formulaIsCircular = (field: DbField, fields: DbField[]) => {
    const seen = new Set<string>();
    const reaches = (current: DbField): boolean => formulaSources(current).some(id => {
        if (id === field.id) return true;
        if (seen.has(id)) return false;
        seen.add(id);
        const next = fields.find(f => f.id === id);
        return next?.type === 'formula' && reaches(next);
    });
    return reaches(field);
};

/** Valor calculado de uma fórmula para uma linha. */
export const formulaValue = (field: DbField, values: Record<string, unknown>): number | null => {
    const f = field.formula;
    if (f?.average) {
        const filled = f.average.map(id => Number(values[id]) || 0).filter(value => value > 0);
        return filled.length ? filled.reduce((sum, value) => sum + value, 0) / filled.length : null;
    }
    if (!f?.a || !f?.b) return null;
    const a = Number(values[f.a]) || 0, b = Number(values[f.b]) || 0;
    if (values[f.a] == null && values[f.b] == null) return null;
    switch (f.op) {
        case '+': return a + b;
        case '*': return a * b;
        case '/': return b ? a / b : null;
        // Sobra de arredondamento em dinheiro não aparece como "-R$ 0,00".
        default: return f.currency && Math.abs(a - b) < 0.005 ? 0 : a - b;
    }
};

/** A fórmula mostra em R$ quando algum dos campos é moeda. */
export const formulaIsCurrency = (field: DbField, fields: DbField[]) => [field.formula?.a, field.formula?.b, ...(field.formula?.average || [])].some(id => fields.some(f => f.id === id && (f.type === 'currency' || (f.type === 'formula' && f.formula?.currency))));

/** Linha calculada em percentual sobre o subtotal das demais. */
export const isPercentRow = (row: Pick<DbRow, 'values'>, fields: DbField[]) => fields.some(f => { const id = f.formula?.percent, value = id ? row.values[id] : null; return value != null && value !== ''; });

/** Linhas de rodapé: subtotal por opção (quando o campo pede), itens, custos em percentual e o total. */
export const footerLines = (rows: DbRow[], fields: DbField[]): { label: string; sums: Map<string, number> }[] => {
    const numeric = fields.filter(field => isNumericField(field) && !field.noTotal && field.formula?.format !== 'percent');
    if (!numeric.length || !rows.length) return [];
    const line = (label: string, list: DbRow[]) => ({ label, sums: new Map(numeric.map(field => [field.id, list.reduce((sum, row) => sum + (Number(row.values[field.id]) || 0), 0)])) });
    const linked = rows.filter(row => isPercentRow(row, fields)), items = rows.filter(row => !linked.includes(row));
    const lines: ReturnType<typeof line>[] = [];
    for (const field of fields.filter(f => f.subtotal)) for (const option of field.options || []) {
        const list = items.filter(row => row.values[field.id] === option.id);
        if (list.length) lines.push(line(`Subtotal · ${option.label}`, list));
    }
    if (linked.length) lines.push(line('Subtotal (itens)', items), line('Custos em percentual', linked));
    return [...lines, line(linked.length ? 'Custo total' : 'Total', rows)];
};

/** Linhas com os valores das fórmulas já preenchidos (para exibir, filtrar, ordenar e fazer gráficos). */
export const withFormulas = (rows: DbRow[], fields: DbField[], people: { id: string; name: string }[] = []): DbRow[] => {
    const formulas = fields.filter(f => f.type === 'formula');
    const conditions = fields.filter(f => f.type === 'conditional');
    if (!formulas.length && !conditions.length) return rows;
    const sources = new Map(fields.filter(f => f.type !== 'conditional').map(f => [f.id, f]));
    const percentages = formulas.filter(f => f.formula?.percent && sources.has(f.formula.percent));
    const evaluate = (row: DbRow, subtotals?: Map<string, number>) => {
        const values = { ...row.values };
        // Uma fórmula pode usar outra (ex.: quantidade × ocorrência × valor unitário). Referência circular conta como vazia.
        const pending = new Set(formulas.map(f => f.id));
        for (const id of pending) values[id] = null;
        const resolve = (field: DbField) => {
            if (!pending.delete(field.id)) return;
            for (const id of formulaSources(field)) { const source = pending.has(id) ? sources.get(id) : undefined; if (source) resolve(source); }
            if (field.formula?.expr) { values[field.id] = expressionValue(field, values, sources, people); return; }
            const percent = percentages.includes(field) ? row.values[field.formula!.percent!] : null;
            values[field.id] = percent == null || percent === '' ? formulaValue(field, values)
                : Math.round((subtotals?.get(field.id) || 0) * (Number(percent) || 0)) / 100;
        };
        formulas.forEach(resolve);
        for (const field of conditions) values[field.id] = conditionalValue(field.conditional, values, sources, people);
        return { ...row, values };
    };
    if (!percentages.length) return rows.map(row => evaluate(row));
    const first = rows.map(row => evaluate(row));
    const subtotals = new Map(percentages.map(f => [f.id, first.reduce((sum, row) => sum + (isPercentRow(row, [f]) ? 0 : Number(row.values[f.id]) || 0), 0)]));
    return rows.map((row, i) => isPercentRow(row, percentages) ? evaluate(row, subtotals) : first[i]);
};

export const VIEW_LABEL: Record<DbViewType, string> = {
    table: 'Tabela', board: 'Quadro', list: 'Lista', gallery: 'Galeria', calendar: 'Calendário', timeline: 'Cronograma', chart: 'Gráfico', form: 'Formulário',
};

export const CHART_LABEL: Record<DbChartKind, string> = { bar: 'Barras verticais', barH: 'Barras horizontais', line: 'Linhas', donut: 'Rosca', number: 'Número' };

export const OPTION_COLORS = ['#e2e8f0', '#fde68a', '#bbf7d0', '#bfdbfe', '#fecaca', '#ddd6fe', '#fed7aa', '#a5f3fc', '#fbcfe8'];

/** Identificador desta aba (muda a cada carregamento da página). */
export const EDITOR_SESSION_ID = (() => {
    const c = (globalThis as any).crypto;
    return 's_' + (c?.randomUUID ? c.randomUUID().replace(/-/g, '').slice(0, 12) : Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
})();

export const newId = (prefix: string) => {
    const c = (globalThis as any).crypto;
    const raw = c?.randomUUID ? c.randomUUID().replace(/-/g, '') : Date.now().toString(36) + Math.random().toString(36).slice(2);
    return `${prefix}_${raw.slice(0, 12)}`;
};

const opts = (...labels: string[]) => labels.map((label, i) => ({ id: newId('o'), label, color: OPTION_COLORS[(i + 1) % OPTION_COLORS.length] }));

/** Modelos prontos de base de dados. */
export const DATABASE_TEMPLATES: { id: string; title: string; description: string; emoji: string; view: DbViewConfig['type']; build: () => { fields: DbField[]; rows: Record<string, unknown>[] } }[] = [
    {
        id: 'tasks', title: 'Controle de tarefas', description: 'Tarefas com status, responsável e prazo', emoji: '✅', view: 'board',
        build: () => {
            const status: DbField = { id: newId('f'), name: 'Status', type: 'status', options: opts('A fazer', 'Em andamento', 'Concluído') };
            const fields: DbField[] = [{ id: newId('f'), name: 'Tarefa', type: 'title' }, status, { id: newId('f'), name: 'Responsável', type: 'person' }, { id: newId('f'), name: 'Prazo', type: 'date' }, { id: newId('f'), name: 'Prioridade', type: 'select', options: opts('Baixa', 'Média', 'Alta') }];
            return { fields, rows: [{ [fields[0].id]: 'Primeira tarefa', [status.id]: status.options![0].id }] };
        },
    },
    {
        id: 'projects', title: 'Projetos', description: 'Projetos culturais com fase, valor e período', emoji: '🎭', view: 'table',
        build: () => {
            const fields: DbField[] = [{ id: newId('f'), name: 'Projeto', type: 'title' }, { id: newId('f'), name: 'Fase', type: 'status', options: opts('Ideia', 'Inscrição', 'Aprovado', 'Execução', 'Prestação de contas') }, { id: newId('f'), name: 'Lei / edital', type: 'select', options: opts('Lei Rouanet', 'ProAC', 'PNAB', 'Edital municipal') }, { id: newId('f'), name: 'Valor', type: 'currency' }, { id: newId('f'), name: 'Início', type: 'date' }, { id: newId('f'), name: 'Fim', type: 'date' }];
            return { fields, rows: [] };
        },
    },
    {
        id: 'documents', title: 'Central de documentos', description: 'Certidões e documentos com validade', emoji: '📁', view: 'table',
        build: () => {
            const fields: DbField[] = [{ id: newId('f'), name: 'Documento', type: 'title' }, { id: newId('f'), name: 'Tipo', type: 'select', options: opts('Certidão', 'Contrato', 'Declaração', 'Comprovante') }, { id: newId('f'), name: 'Validade', type: 'date' }, { id: newId('f'), name: 'Link', type: 'url' }, { id: newId('f'), name: 'Conferido', type: 'checkbox' }];
            return { fields, rows: [] };
        },
    },
    {
        id: 'meetings', title: 'Anotações de reunião', description: 'Reuniões com data, participantes e tipo', emoji: '📝', view: 'list',
        build: () => {
            const fields: DbField[] = [{ id: newId('f'), name: 'Reunião', type: 'title' }, { id: newId('f'), name: 'Data', type: 'date' }, { id: newId('f'), name: 'Participantes', type: 'person' }, { id: newId('f'), name: 'Tipo', type: 'select', options: opts('Equipe', 'Patrocinador', 'Órgão público', 'Fornecedor') }, { id: newId('f'), name: 'Resumo', type: 'text' }];
            return { fields, rows: [] };
        },
    },
    {
        id: 'budget', title: 'Orçamento por rubrica', description: 'Rubricas com previsto, realizado e etapa', emoji: '💰', view: 'table',
        build: () => {
            const fields: DbField[] = [{ id: newId('f'), name: 'Rubrica', type: 'title' }, { id: newId('f'), name: 'Etapa', type: 'select', options: opts('Pré-produção', 'Produção', 'Pós-produção', 'Divulgação', 'Administrativo') }, { id: newId('f'), name: 'Previsto', type: 'currency' }, { id: newId('f'), name: 'Realizado', type: 'currency' }, { id: newId('f'), name: 'Pago', type: 'checkbox' }];
            fields.push({ id: newId('f'), name: 'Diferença', type: 'formula', formula: { a: fields[2].id, op: '-', b: fields[3].id, currency: true } });
            return { fields, rows: [] };
        },
    },
    {
        id: 'contacts', title: 'Contatos e fornecedores', description: 'Nome, categoria, e-mail e telefone', emoji: '📇', view: 'gallery',
        build: () => {
            const fields: DbField[] = [{ id: newId('f'), name: 'Nome', type: 'title' }, { id: newId('f'), name: 'Categoria', type: 'select', options: opts('Fornecedor', 'Artista', 'Patrocinador', 'Imprensa') }, { id: newId('f'), name: 'E-mail', type: 'email' }, { id: newId('f'), name: 'Telefone', type: 'phone' }, { id: newId('f'), name: 'Site', type: 'url' }];
            return { fields, rows: [] };
        },
    },
    {
        id: 'schedule', title: 'Cronograma de atividades', description: 'Atividades com início, fim e etapa', emoji: '🗓️', view: 'timeline',
        build: () => {
            const fields: DbField[] = [{ id: newId('f'), name: 'Atividade', type: 'title' }, { id: newId('f'), name: 'Início', type: 'date' }, { id: newId('f'), name: 'Fim', type: 'date' }, { id: newId('f'), name: 'Etapa', type: 'select', options: opts('Pré-produção', 'Produção', 'Pós-produção') }, { id: newId('f'), name: 'Responsável', type: 'person' }];
            return { fields, rows: [] };
        },
    },
    {
        id: 'blank', title: 'Base em branco', description: 'Comece só com o campo Nome', emoji: '➕', view: 'table',
        build: () => ({ fields: [{ id: newId('f'), name: 'Nome', type: 'title' }, { id: newId('f'), name: 'Notas', type: 'text' }], rows: [] }),
    },
];

/** Tabelas simples prontas (tabela comum do editor, sem base de dados). */
export const QUICK_TABLE_TEMPLATES: { id: string; title: string; description: string; html: string }[] = [
    { id: 'presence', title: 'Lista de presença', description: 'Nome, função, contato e assinatura', html: '<table><tr><th>Nome</th><th>Função</th><th>Contato</th><th>Assinatura</th></tr><tr><td></td><td></td><td></td><td></td></tr><tr><td></td><td></td><td></td><td></td></tr></table>' },
    { id: 'budget', title: 'Orçamento simples', description: 'Item, quantidade, valor unitário e total', html: '<table><tr><th>Item</th><th>Qtd.</th><th>Valor unitário</th><th>Total</th></tr><tr><td></td><td></td><td></td><td></td></tr><tr><td><strong>Total geral</strong></td><td></td><td></td><td></td></tr></table>' },
    { id: 'schedule', title: 'Cronograma simples', description: 'Etapa, atividade, início, fim e responsável', html: '<table><tr><th>Etapa</th><th>Atividade</th><th>Início</th><th>Fim</th><th>Responsável</th></tr><tr><td>Pré-produção</td><td></td><td></td><td></td><td></td></tr><tr><td>Produção</td><td></td><td></td><td></td><td></td></tr><tr><td>Pós-produção</td><td></td><td></td><td></td><td></td></tr></table>' },
    { id: 'actions', title: 'Plano de ação', description: 'O quê, quem, quando e status', html: '<table><tr><th>O quê</th><th>Quem</th><th>Quando</th><th>Status</th></tr><tr><td></td><td></td><td></td><td></td></tr><tr><td></td><td></td><td></td><td></td></tr></table>' },
    { id: 'counterparts', title: 'Contrapartidas', description: 'Contrapartida, público, data e comprovação', html: '<table><tr><th>Contrapartida</th><th>Público</th><th>Data</th><th>Comprovação</th></tr><tr><td></td><td></td><td></td><td></td></tr></table>' },
];

export const parseViewConfig = (raw: unknown): DbViewConfig => {
    try {
        const view = (raw && typeof raw === 'object' ? raw : JSON.parse(String(raw || '{}'))) as DbViewConfig;
        if (!view || !Object.prototype.hasOwnProperty.call(VIEW_LABEL, view.type)) return { type: 'table' };
        return {
            ...view,
            filters: Array.isArray(view.filters) ? view.filters.filter(filter => filter && typeof filter.fieldId === 'string' &&
                (filter.value === undefined || typeof filter.value === 'string') &&
                (filter.op !== 'in' || (Array.isArray(filter.values) && filter.values.every(value => typeof value === 'string')))) : undefined,
            ...(Array.isArray(view.sorts) ? { sorts: view.sorts.filter(sort => sort && typeof sort.fieldId === 'string') } : { sorts: undefined }),
            hidden: Array.isArray(view.hidden) ? view.hidden : undefined,
            columnOrder: Array.isArray(view.columnOrder) ? view.columnOrder : undefined,
            calcs: view.calcs && typeof view.calcs === 'object' && !Array.isArray(view.calcs) ? view.calcs : undefined,
        };
    } catch { return { type: 'table' }; }
};

// ───────────────────────── Filtros, ordenação e agregações ─────────────────────────

export const valueText = (field: DbField, value: unknown, people: { id: string; name: string }[] = []): string => {
    if (value === null || value === undefined || value === '') return '';
    if (field.type === 'select' || field.type === 'status') return field.options?.find(o => o.id === value)?.label || '';
    if (field.type === 'multiselect') return (Array.isArray(value) ? value : []).map(id => field.options?.find(o => o.id === id)?.label).filter(Boolean).join(', ');
    if (field.type === 'person') return (Array.isArray(value) ? value : [value]).map(id => people.find(p => p.id === id)?.name).filter(Boolean).join(', ');
    if (field.type === 'checkbox') return value ? 'Sim' : 'Não';
    if (field.type === 'currency') return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    if (field.type === 'formula' && field.formula?.format === 'text') return String(value);
    if (field.type === 'formula' && field.formula?.format === 'percent') return Number(value).toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 2 });
    if (field.type === 'formula' && field.formula?.format !== 'date') return field.formula?.currency ? Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    if (field.type === 'date' || field.type === 'formula') { const [y, m, d] = String(value).slice(0, 10).split('-'); return y && m && d ? `${d}/${m}/${y}` : String(value); }
    return String(value);
};

const conditionText = new Intl.Collator('pt-BR', { sensitivity: 'accent' });
function conditionalValue(condition: DbConditional | undefined, values: DbRow['values'], sources: Map<string, DbField>, people: { id: string; name: string }[]): string | null {
    if (!condition) return null;
    const left = sources.get(condition.left);
    const right = sources.get(condition.right);
    if (!left || !right) return null;
    const a = values[left.id], b = values[right.id];
    const comparable = (field: DbField, value: unknown) => {
        if (value == null || value === '') return null;
        if (field.type === 'date' || field.formula?.format === 'date') return String(value).slice(0, 10);
        if (isNumericField(field) || field.type === 'checkbox') return value;
        if (field.type === 'person') {
            const ids = Array.isArray(value) ? value : [value];
            return ids.length ? JSON.stringify(ids.map(String).sort()) : null;
        }
        if (field.type === 'multiselect' && Array.isArray(value)) {
            const labels = value.map(id => field.options?.find(option => option.id === id)?.label).filter(Boolean).sort();
            return labels.length ? JSON.stringify(labels) : null;
        }
        return valueText(field, value, people) || null;
    };
    const first = comparable(left, a), second = comparable(right, b);
    let comparison: number | null = null;
    if (typeof first === 'number' && typeof second === 'number') comparison = first - second;
    if (typeof first === 'string' && typeof second === 'string') comparison = conditionText.compare(first, second);
    const equal = comparison === 0 || first === second;
    const matches = {
        eq: equal, ne: !equal,
        gt: comparison !== null && comparison > 0, gte: comparison !== null && comparison >= 0,
        lt: comparison !== null && comparison < 0, lte: comparison !== null && comparison <= 0,
    }[condition.op];
    const result = matches ? condition.whenTrue : condition.whenFalse;
    if (result?.kind === 'text') return result.text;
    const source = result?.kind === 'field' ? sources.get(result.fieldId) : undefined;
    return source ? valueText(source, values[source.id], people) : null;
}

export const isDateField = (field?: DbField) => field?.type === 'date' || (field?.type === 'formula' && field.formula?.format === 'date');

const isEmptyValue = (value: unknown) => value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

export const applyFilters = (rows: DbRow[], fields: DbField[], filters: DbFilter[] = [], people: { id: string; name: string }[] = []) => {
    const selected = new Map(filters.filter(filter => filter.op === 'in').map(filter =>
        [filter, new Set(Array.isArray(filter.values) ? filter.values : [])]));
    return rows.filter(row => filters.every(filter => {
        const field = fields.find(f => f.id === filter.fieldId);
        if (!field) return true;
        const value = row.values[field.id];
        if (filter.op === 'in') return selected.get(filter)?.has(valueText(field, value, people));
        const dated = isDateField(field), typed = Array.isArray(filter.values) ? filter.values : [];
        if (filter.op === 'between') {
            const [from = '', to = ''] = typed;
            if (!from && !to) return true;
            if (isEmptyValue(value)) return false;
            return dated ? (!from || String(value).slice(0, 10) >= from) && (!to || String(value).slice(0, 10) <= to)
                : (!from || Number(value) >= Number(from)) && (!to || Number(value) <= Number(to));
        }
        const text = valueText(field, value, people).toLocaleLowerCase('pt-BR');
        if (filter.op === 'not_contains' || filter.op === 'starts_with') {
            const part = String(typed[0] || '').trim().toLocaleLowerCase('pt-BR');
            return !part || (filter.op === 'starts_with' ? text.startsWith(part) : !text.includes(part));
        }
        const target = String(filter.value || '').toLocaleLowerCase('pt-BR');
        if (['contains', 'equals', 'not_equals', 'gt', 'lt'].includes(filter.op) && !target) return true;
        switch (filter.op) {
            case 'empty': return isEmptyValue(value);
            case 'not_empty': return !isEmptyValue(value);
            case 'checked': return Boolean(value);
            case 'unchecked': return !value;
            case 'equals': return Array.isArray(value) ? value.includes(filter.value) : String(value ?? '') === String(filter.value ?? '') || text === target;
            case 'not_equals': return Array.isArray(value) ? !value.includes(filter.value) : String(value ?? '') !== String(filter.value ?? '') && text !== target;
            case 'gt': return dated ? String(value || '') > String(filter.value || '') : Number(value) > Number(filter.value);
            case 'lt': return dated ? String(value || '') !== '' && String(value) < String(filter.value || '') : Number(value) < Number(filter.value);
            default: return text.includes(target) || (Array.isArray(value) ? value.includes(filter.value) : value === filter.value);
        }
    }));
};

export const applySorts = (rows: DbRow[], fields: DbField[], sorts: DbSort[] = [], people: { id: string; name: string }[] = []) => {
    if (!sorts.length) return rows.slice().sort((a, b) => a.position - b.position);
    return rows.slice().sort((a, b) => {
        for (const sort of sorts) {
            const field = fields.find(f => f.id === sort.fieldId);
            if (!field) continue;
            const va = a.values[field.id], vb = b.values[field.id];
            let c = 0;
            if (isNumericField(field)) c = (Number(va) || 0) - (Number(vb) || 0);
            else if (field.type === 'checkbox') c = Number(Boolean(va)) - Number(Boolean(vb));
            else if (field.type === 'select' || field.type === 'status') c = (field.options?.findIndex(o => o.id === va) ?? -1) - (field.options?.findIndex(o => o.id === vb) ?? -1);
            else if (isDateField(field)) c = String(va || '').localeCompare(String(vb || ''));
            else c = valueText(field, va, people).localeCompare(valueText(field, vb, people), 'pt-BR');
            if (c) return sort.dir === 'desc' ? -c : c;
        }
        return a.position - b.position;
    });
};

export const CALC_LABEL: Record<CalcKind, string> = {
    none: 'Nenhum', sum: 'Soma', avg: 'Média', median: 'Mediana', min: 'Mínimo', max: 'Máximo', range: 'Intervalo',
    count: 'Contagem', filled: 'Preenchidos', empty: 'Vazios', unique: 'Valores únicos', pctFilled: '% preenchidos', pctEmpty: '% vazios',
    checked: 'Marcados', unchecked: 'Desmarcados', pctChecked: '% marcados', earliest: 'Data mais antiga', latest: 'Data mais recente',
};
const calcProperty = (field: DbField): Property => ({ id: field.id, name: field.name, type: isNumericField(field) ? 'number' : field.type === 'checkbox' ? 'checkbox' : isDateField(field) ? 'date' : 'text' });
export const calcChoices = (field: DbField) => calcOptions(calcProperty(field));

/** Cálculo do rodapé de uma coluna. `value` só vem quando o resultado tem a unidade da própria coluna. */
export const columnCalc = (field: DbField, rows: DbRow[], kind: CalcKind, people: { id: string; name: string }[] = []): { label: string; text: string; value?: number } | null => {
    if (kind === 'none' || !calcChoices(field).includes(kind)) return null;
    const property = calcProperty(field), plain = property.type === 'text';
    const result = calcColumn(property, rows.map(row => {
        const value = row.values[field.id];
        return { id: row.id, cells: { [field.id]: plain ? valueText(field, value, people) : value }, createdAt: 0, updatedAt: 0 };
    }), kind);
    const label = CALC_LABEL[kind];
    if (!result) return { label, text: '—' };
    const number = Number(result.value);
    switch (result.kind) {
        case 'num': return { label, text: valueText(field, number), value: number };
        case 'pct': return { label, text: `${number.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` };
        case 'date': return { label, text: localDay(new Date(number)).split('-').reverse().join('/') };
        case 'days': return { label, text: `${number.toLocaleString('pt-BR')} ${number === 1 ? 'dia' : 'dias'}` };
        default: return { label, text: number.toLocaleString('pt-BR') };
    }
};

/** Rodapé pronto para mostrar ou exportar: subtotais e, na última linha, o cálculo de cada coluna. */
export const footerTable = (rows: DbRow[], fields: DbField[], visible: DbField[], calcs: DbViewConfig['calcs'], people: { id: string; name: string }[] = []) => {
    const lines = footerLines(rows, fields).map(line => ({ label: line.label, cells: visible.map(field => {
        const value = line.sums.get(field.id);
        return value === undefined ? null : { label: '', text: valueText(field, value), value };
    }) as ({ label: string; text: string; value?: number } | null)[] }));
    const chosen = visible.some(field => calcs?.[field.id]);
    if (!chosen || !rows.length) return lines;
    if (!lines.length) lines.push({ label: '', cells: visible.map(() => null) });
    const last = lines[lines.length - 1];
    last.cells = last.cells.map((cell, i) => { const kind = calcs?.[visible[i].id]; return kind ? columnCalc(visible[i], rows, kind, people) : cell; });
    return lines;
};

/** Agrupa e agrega para gráficos: contagem, soma ou média de um campo numérico. */
export const aggregate = (rows: DbRow[], fields: DbField[], groupBy: string | undefined, valueField: string | undefined, agg: 'count' | 'sum' | 'avg' = 'count', people: { id: string; name: string }[] = []) => {
    const group = fields.find(f => f.id === groupBy);
    const value = fields.find(f => f.id === valueField);
    const buckets = new Map<string, number[]>();
    const keyOf = (row: DbRow): string[] => {
        if (!group) return ['Total'];
        const raw = row.values[group.id];
        if (group.type === 'multiselect' || group.type === 'person') {
            const labels = (Array.isArray(raw) ? raw : raw ? [raw] : []).map(id => (group.type === 'person' ? people.find(p => p.id === id)?.name : group.options?.find(o => o.id === id)?.label) || '');
            return labels.filter(Boolean).length ? labels.filter(Boolean) : ['(vazio)'];
        }
        if (group.type === 'date') { const v = String(raw || ''); return [v ? `${v.slice(5, 7)}/${v.slice(0, 4)}` : '(sem data)']; }
        return [valueText(group, raw, people) || '(vazio)'];
    };
    if (group && (group.type === 'select' || group.type === 'status')) group.options?.forEach(o => buckets.set(o.label, []));
    rows.forEach(row => keyOf(row).forEach(key => {
        const list = buckets.get(key) || [];
        list.push(value ? Number(row.values[value.id]) || 0 : 1);
        buckets.set(key, list);
    }));
    const data = [...buckets.entries()].map(([name, list]) => ({
        name,
        value: agg === 'count' || !value ? list.length : agg === 'avg' ? (list.length ? list.reduce((s, n) => s + n, 0) / list.length : 0) : list.reduce((s, n) => s + n, 0),
    }));
    if (group?.type === 'date') data.sort((a, b) => a.name.split('/').reverse().join('').localeCompare(b.name.split('/').reverse().join('')));
    return data;
};
