import { collection, doc } from 'firebase/firestore';
import { db, getDocument } from '../../../../firebase/config';
import type { BudgetItem, Project } from '../../../../types';
import { getProjectBudgetWithLinkedCosts } from '../../../../utils/projectLinkedCosts';
import { newId, OPTION_COLORS, type DbField, type DbRow, type DbViewConfig } from './databaseSchema';
import { createDatabaseWithRows } from './databaseStore';

/**
 * Modelo "Readequação Orçamentária": copia o orçamento do projeto para duas bases de dados da página.
 * O orçamento cadastrado no Módulo de Projetos é apenas lido; nada é gravado nele.
 */
export const READJUSTMENT_TEMPLATE = { id: 'budget-readjustment', label: 'Readequação Orçamentária', description: 'Orçamento atual e readequado, lado a lado, a partir do projeto' };

export interface BudgetLine { name: string; product: string; location: string; phase: string; ord: string; description: string; unit: string; quantity: number; occurrence: number; unitValue: number; /** Custo vinculado: % sobre o subtotal dos itens. */ percent?: number; /** Cotações das emendas. */ quotes?: [number?, number?, number?] }
type BudgetSource = Pick<Project, 'budget'> & Partial<Pick<Project, 'goals' | 'amendmentData'>> & Pick<Project, 'captacaoPercentage' | 'divulgacaoPercentage' | 'adminPercentage'>;

const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export const lineTotal = (line: Pick<BudgetLine, 'quantity' | 'occurrence' | 'unitValue'>) => cents(line.quantity * line.occurrence * line.unitValue);

/** Rubricas na ordem do projeto, com o produto e o local a que pertencem, e os custos vinculados em percentual no fim. */
export const budgetLines = (project: BudgetSource): BudgetLine[] => {
    const items = getProjectBudgetWithLinkedCosts(project as Project);
    const byId = new Map(items.map(item => [item.id, item]));
    // Orçamentos antigos guardam no produto o id da meta, e não o nome.
    const goals = new Map((project.goals || []).map(goal => [goal.id, goal.culturalProduct]));
    const label = (id?: string) => (id && goals.get(id)) || id || '';
    const productName = (item?: BudgetItem) => label(item?.culturalProductId) || item?.description || item?.name || '';
    const withQuotes = Boolean(project.amendmentData) || items.some(item => item.quote1 || item.quote2 || item.quote3);
    let product = '', location = '';
    const lines: BudgetLine[] = [];
    for (const item of items) {
        if (item.type === 'product') { product = productName(item); location = ''; continue; }
        if (item.type === 'location') { location = item.description || item.name || ''; continue; }
        if (item.type !== 'expense' && item.type !== 'subitem') continue;
        // O vínculo explícito (quando existe) vale mais que a posição na lista.
        const parents: BudgetItem[] = [];
        for (let parent = byId.get(item.parentId || ''); parent && !parents.includes(parent); parent = byId.get(parent.parentId || '')) parents.push(parent);
        const parentLocation = parents.find(parent => parent.type === 'location');
        const parentProduct = parents.find(parent => parent.type === 'product');
        const linked = 'linkedCostKind' in item;
        lines.push({
            // O percentual tem coluna própria: "Administração (10%)" vira "Administração".
            name: (linked ? item.itemCode?.replace(/\s*\([\d.,]+%\)$/, '') : item.itemCode || item.name || item.description) || 'Rubrica sem nome',
            product: (parentProduct && productName(parentProduct)) || product || label(item.culturalProductId),
            location: parentLocation?.description || location,
            phase: item.phase || '', ord: item.ord || '', description: linked ? '' : item.description || '', unit: item.unit || '',
            quantity: Number(item.quantity) || 0, occurrence: Number(item.occurrence) || 0,
            unitValue: linked ? cents(Number(item.unitValue) || 0) : Number(item.unitValue) || 0,
            ...(linked ? { percent: Number((item as { percentage?: number }).percentage) || 0 } : {}),
            ...(withQuotes ? { quotes: [item.quote1, item.quote2, item.quote3] as BudgetLine['quotes'] } : {}),
        });
    }
    return lines;
};

const options = (labels: string[]) => [...new Set(labels.filter(Boolean))].map((label, i) => ({ id: newId('o'), label, color: OPTION_COLORS[(i + 1) % OPTION_COLORS.length] }));

/** Campos, linhas e visualização de uma das bases. A readequada ganha a comparação com o valor original. */
export const buildBudgetBase = (lines: BudgetLine[], readjusted: boolean): { fields: DbField[]; rows: Pick<DbRow, 'position' | 'values'>[]; view: DbViewConfig } => {
    const field = (name: string, type: DbField['type'], extra: Partial<DbField> = {}): DbField => ({ id: newId('f'), name, type, ...extra });
    const f = {
        name: field('Rubrica / Item', 'title'),
        ord: field('Ordem', 'text'),
        product: field('Produto cultural', 'select', { subtotal: true, options: options(lines.map(line => line.product)) }),
        location: field('Local', 'select', { options: options(lines.map(line => line.location)) }),
        phase: field('Fase', 'select', { options: options(lines.map(line => line.phase)) }),
        description: field('Descrição / Justificativa', 'text'),
        unit: field('Unid.', 'text'),
        quantity: field('Qtd.', 'number', { noTotal: true }),
        occurrence: field('Ocorr.', 'number', { noTotal: true }),
        unitValue: field('Valor un.', 'currency', { noTotal: true }),
    };
    const percent = field('Percentual (%)', 'number', { noTotal: true });
    // Cada fórmula opera dois campos: o total usa a multiplicação auxiliar, que fica oculta na tabela.
    const times = field('Quantidade × Ocorrência', 'formula', { noTotal: true, formula: { a: f.quantity.id, op: '*', b: f.occurrence.id } });
    const total = field(readjusted ? 'Total readequado' : 'Total', 'formula', { formula: { a: times.id, op: '*', b: f.unitValue.id, currency: true, percent: percent.id } });
    const quotes = lines.some(line => line.quotes) ? [1, 2, 3].map(n => field(`Orçamento ${n}`, 'currency', { noTotal: true })) : [];
    const average = quotes.length ? [field('Média dos orçamentos', 'formula', { noTotal: true, formula: { a: quotes[0].id, op: '+', b: quotes[1].id, currency: true, average: quotes.map(q => q.id) } })] : [];
    const original = field('Total original', 'currency');
    const difference = field('Diferença', 'formula', { formula: { a: total.id, op: '-', b: original.id, currency: true } });
    const status = field('Situação', 'status', { options: options(['Mantida', 'Alterada', 'Nova', 'Excluída']) });
    const reason = field('Justificativa da alteração', 'text');
    const fields = [...Object.values(f), percent, times, total, ...quotes, ...average, ...(readjusted ? [original, difference, status, reason] : [])];
    const option = (source: DbField, label: string) => source.options?.find(item => item.label === label)?.id ?? null;
    return {
        fields,
        rows: lines.map((line, position) => ({
            position,
            values: {
                [f.name.id]: line.name, [f.ord.id]: line.ord, [f.product.id]: option(f.product, line.product), [f.location.id]: option(f.location, line.location),
                [f.phase.id]: option(f.phase, line.phase), [f.description.id]: line.description, [f.unit.id]: line.unit,
                ...(line.percent === undefined ? { [f.quantity.id]: line.quantity, [f.occurrence.id]: line.occurrence, [f.unitValue.id]: line.unitValue } : { [percent.id]: line.percent }),
                ...Object.fromEntries(quotes.map((quote, i) => [quote.id, Number(line.quotes?.[i]) || null])),
                ...(readjusted ? { [original.id]: lineTotal(line), [status.id]: option(status, 'Mantida') } : {}),
            },
        })),
        view: {
            type: 'table', hidden: [times.id],
            // Colunas da aba Orçamento do projeto, com valores e fórmulas logo após a rubrica. Produto e local, que lá são faixas, viram colunas.
            columnOrder: [f.ord, f.phase, f.name, f.unit, f.quantity, f.occurrence, f.unitValue, percent, times, total, ...(readjusted ? [original, difference, status, reason] : []), ...quotes, ...average, f.description, f.product, f.location].map(item => item.id),
            columnWidths: { [f.ord.id]: 128, [f.phase.id]: 135, [f.name.id]: 190, [f.unit.id]: 118, [f.quantity.id]: 115, [f.occurrence.id]: 128, [f.unitValue.id]: 130, [percent.id]: 165, [total.id]: 170, [original.id]: 135, [difference.id]: 145, [status.id]: 140, [reason.id]: 230, [f.description.id]: 220, [f.product.id]: 180, [f.location.id]: 160, ...Object.fromEntries([...quotes, ...average].map(item => [item.id, 170])) },
        },
    };
};

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const databaseBlock = (base: { id: string; title: string }, view: DbViewConfig) =>
    `<div data-type="database-block" data-database-id="${esc(base.id)}" data-title="${esc(base.title)}" data-view="${esc(JSON.stringify(view))}"></div>`;

export const readjustmentHtml = (info: { projectName: string; date: string; total: number; count: number }, current: string, readjusted: string) => {
    const tasks = ['Total readequado dentro do valor aprovado ou captado', 'Toda rubrica alterada, nova ou excluída tem justificativa', 'Limites de percentuais e regras do edital ou da lei conferidos', 'Nenhuma rubrica ficou abaixo do que já foi pago', 'Revisão feita por outra pessoa da equipe', 'Pedido enviado ao órgão responsável e protocolo guardado'];
    const money = info.total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    return `<p><strong>Projeto:</strong> ${esc(info.projectName)}<br><strong>Orçamento copiado em:</strong> ${esc(info.date)}<br><strong>Valor total original:</strong> ${esc(money)} em ${info.count} rubrica(s)</p>`
        + `<h2>Como utilizar</h2><ol>`
        + `<li><p><strong>Não altere o Orçamento Atual.</strong> Ele é a cópia do que está cadastrado no projeto e serve de referência.</p></li>`
        + `<li><p>Faça as mudanças no <strong>Orçamento Readequado</strong>: edite quantidade, ocorrência ou valor unitário. O total readequado e a diferença são calculados na hora.</p></li>`
        + `<li><p><strong>Rubrica nova:</strong> adicione uma linha, deixe o total original vazio e marque a situação “Nova”.</p></li>`
        + `<li><p><strong>Rubrica excluída:</strong> não apague a linha. Coloque a quantidade em zero e marque “Excluída”, para a comparação continuar correta.</p></li>`
        + `<li><p>Em cada mudança, ajuste a <strong>Situação</strong> e escreva a <strong>Justificativa da alteração</strong>.</p></li>`
        + `<li><p>Captação, Divulgação e Administração seguem o <strong>Percentual (%)</strong> e se recalculam sozinhas quando os itens mudam.</p></li><li><p>Confira no fim da tabela os subtotais por produto, o subtotal dos itens e o <strong>total</strong>. Se a readequação só remaneja valores, a diferença total deve ser zero.</p></li><li><p>Para ver as demais colunas (orçamentos, descrição, produto e local), role a tabela para o lado ou use o botão de expandir, no topo dela.</p></li></ol>`
        + `<div data-type="callout" data-emoji="⚠️" data-color="amber"><div class="gcp-callout-body"><p>Esta página é uma área de trabalho: nada aqui altera o orçamento do projeto. Depois da aprovação, atualize as rubricas no Módulo de Projetos.</p></div></div>`
        + `<h2>Orçamento Atual</h2><p>Base de dados original do projeto, para consulta.</p>${current}`
        + `<h2>Orçamento Readequado</h2><p>Cópia da base original, para ser modificada.</p>${readjusted}`
        + `<h2>Justificativa geral da readequação</h2><p></p>`
        + `<h2>Conferência antes do envio</h2><ul data-type="taskList">${tasks.map(task => `<li data-type="taskItem" data-checked="false"><p>${task}</p></li>`).join('')}</ul>`;
};

export interface PreparedPage { docId: string; title: string; content: string; projectId: string; projectName: string; /** Apaga as bases, se a página não puder ser criada. */ discard: () => Promise<void> }

/** Lê o orçamento gravado do projeto e cria as duas bases; quem chama grava a página com o conteúdo devolvido. */
export const prepareBudgetReadjustment = async (projectId: string, ctx: { institutionId: string; userId: string; /** Página ou cartão que já existe. */ docId?: string; /** Bases só desta pessoa (Quadro Pessoal). */ ownerId?: string }): Promise<PreparedPage> => {
    const project = await getDocument<Project>('projects', projectId);
    if (!project || project.institutionId !== ctx.institutionId) throw new Error('Projeto indisponível.');
    const lines = budgetLines(project);
    const docId = ctx.docId || doc(collection(db, 'workspace_docs')).id;
    const target = { ...ctx, docId };
    const [current, readjusted] = [buildBudgetBase(lines, false), buildBudgetBase(lines, true)];
    const first = await createDatabaseWithRows(`Orçamento Atual · ${project.name}`, current.fields, current.rows, target);
    let second: typeof first;
    try { second = await createDatabaseWithRows(`Orçamento Readequado · ${project.name}`, readjusted.fields, readjusted.rows, target); }
    catch (error) { await first.discard().catch(() => undefined); throw error; }
    const info = { projectName: project.name, date: new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }), total: cents(lines.reduce((sum, line) => sum + lineTotal(line), 0)), count: lines.length };
    return {
        docId, title: `${READJUSTMENT_TEMPLATE.label} · ${project.name}`, projectId: project.id || projectId, projectName: project.name,
        content: readjustmentHtml(info, databaseBlock(first, current.view), databaseBlock(second, readjusted.view)),
        discard: async () => { await Promise.allSettled([first.discard(), second.discard()]); },
    };
};
