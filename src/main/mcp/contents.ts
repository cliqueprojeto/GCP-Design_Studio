/** Conector: páginas e tabelas do menu Conteúdos, que viram slides. */
import { E, ID, LIST, S, ToolError, has, nowIso, tool } from './core';

const DOCS = 'workspace_docs', BASES = 'workspace_databases', ROWS = 'workspace_database_rows';
const text = (html: string) => html.replace(/<(br|\/p|\/h\d|\/li|\/tr)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
const escape = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Marcação simples (#, ##, -, 1., texto) em HTML. Nada do que chega entra como HTML. */
export const markdown = (source: string) => {
    const out: string[] = []; let list = '';
    const close = () => { if (list) { out.push(`</${list}>`); list = ''; } };
    for (const raw of source.split(/\r?\n/)) {
        const line = raw.trim(), inline = (v: string) => escape(v).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|\W)\*(\S[^*]*)\*/g, '$1<em>$2</em>');
        const head = /^(#{1,3})\s+(.*)/.exec(line), item = /^(?:[-*•]|(\d+)[.)])\s+(.*)/.exec(line);
        if (item) { const kind = item[1] ? 'ol' : 'ul'; if (list !== kind) { close(); out.push(`<${kind}>`); list = kind; } out.push(`<li><p>${inline(item[2])}</p></li>`); continue; }
        close(); if (head) out.push(`<h${head[1].length}>${inline(head[2])}</h${head[1].length}>`); else if (line) out.push(`<p>${inline(line)}</p>`);
    }
    close(); return out.join('');
};
const id = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
tool({
    name: 'conteudos_listar', title: 'Listar conteúdos', kind: 'read', description: 'Lista as páginas de texto e as tabelas guardadas em Conteúdos.', props: { busca: S('Parte do título.', 100) },
    run: async (a, x) => ({ paginas: a.store.list({ col: DOCS }).filter(({ data: d }) => d.type !== 'diagram' && has(x.busca, d.title)).map(({ id, data: d }) => ({ id, titulo: d.title, atualizada_em: d.updatedAt })), tabelas: a.store.list({ col: BASES }).filter(({ data: d }) => has(x.busca, d.title)).map(({ id, data: d }) => ({ id, titulo: d.title, campos: (d.fields as any[]).map(f => f.name) })) }),
});
tool({
    name: 'conteudo_consultar', title: 'Ler conteúdo', kind: 'read', description: 'Lê uma página ou as linhas de uma tabela.', props: { id: ID('da página ou da tabela') }, required: ['id'],
    run: async (a, x) => {
        const page = a.store.get(DOCS, x.id); if (page && page.type !== 'diagram') return { id: x.id, titulo: page.title, texto: text(page.content || '').slice(0, 60000) };
        const base = a.store.get(BASES, x.id); if (!base) throw new ToolError('nao_encontrado', 'Conteúdo não encontrado.');
        const rows = a.store.list({ col: ROWS, where: [['databaseId', '==', x.id]] }).sort((p, q) => Number(p.data.position) - Number(q.data.position)), label = (f: any, v: any) => (Array.isArray(v) ? v : [v]).map(o => f.options?.find((p: any) => p.id === o)?.label ?? o).join(', ');
        return { id: x.id, titulo: base.title, total: rows.length, linhas: rows.slice(0, 500).map(r => Object.fromEntries(base.fields.filter((f: any) => !['formula', 'conditional'].includes(f.type)).map((f: any) => [f.name, label(f, (r.data.values as any)[f.id] ?? '')]))) };
    },
});
tool({
    name: 'conteudo_criar', title: 'Criar conteúdo', kind: 'write', description: 'Guarda uma página de texto (marcação simples: #, ##, -, **negrito**) ou uma tabela em Conteúdos.',
    props: { tipo: E('Tipo.', 'pagina', 'tabela'), titulo: S('Título.', 300), texto: S('Texto da página.', 100000), colunas: LIST('Colunas da tabela.', { type: 'object', description: '{"nome":"Rubrica","tipo":"texto|numero|moeda|data"}', free: true }, 40), linhas: LIST('Linhas da tabela: listas com os valores, na ordem das colunas. Números sem formatação.', { type: 'array', description: 'Linha.', items: { description: 'Valor.', any: true }, maxItems: 40 }, 2000) }, required: ['tipo', 'titulo'],
    run: async (a, x) => {
        const now = nowIso(), stamp = { institutionId: 'local', title: x.titulo, createdAt: now, updatedAt: now, createdBy: 'local', lastModifiedBy: 'local' };
        if (x.tipo === 'pagina') { const key = id('p'), content = markdown(x.texto || ''); a.store.write([{ type: 'set', col: DOCS, id: key, data: { ...stamp, type: 'text', content, contentText: text(content) } }]); return { id: key, titulo: x.titulo }; }
        const kinds: Record<string, string> = { texto: 'text', numero: 'number', moeda: 'currency', data: 'date' }, columns = (x.colunas || []) as any[];
        if (!columns.length) throw new ToolError('sem_colunas', 'Informe as colunas da tabela.');
        const key = id('db'), fields = columns.map((c, i) => ({ id: id('f'), name: String(c.nome || `Coluna ${i + 1}`).slice(0, 120), type: i === 0 ? 'title' : kinds[c.tipo] || 'text' }));
        a.store.write([{ type: 'set', col: BASES, id: key, data: { ...stamp, fields } }, ...((x.linhas || []) as any[][]).map((line, position) => ({ type: 'set' as const, col: ROWS, id: id('r'), data: { institutionId: 'local', databaseId: key, position, createdAt: now, updatedAt: now, values: Object.fromEntries(fields.map((f, i) => [f.id, ['number', 'currency'].includes(f.type) ? Number(line[i]) || 0 : String(line[i] ?? '')])) } }))]);
        return { id: key, titulo: x.titulo, linhas: (x.linhas || []).length };
    },
});
