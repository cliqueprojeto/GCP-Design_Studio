/** Bloco de base de dados do editor. Tipos, fórmulas, filtros e modelos ficam em `databaseCore.ts`, que também é usado no servidor. */
import { Node, mergeAttributes } from '@tiptap/core';

export * from './databaseCore';

/** Bloco de base de dados (visualização de uma base guardada no Firestore). */
export const DatabaseBlock = Node.create({
    name: 'databaseBlock',
    group: 'block',
    atom: true,
    draggable: true,
    addAttributes() {
        return {
            databaseId: { default: '', parseHTML: el => el.getAttribute('data-database-id') || '', renderHTML: a => ({ 'data-database-id': a.databaseId }) },
            title: { default: '', parseHTML: el => el.getAttribute('data-title') || '', renderHTML: a => (a.title ? { 'data-title': a.title } : {}) },
            view: { default: '{"type":"table"}', parseHTML: el => el.getAttribute('data-view') || '{"type":"table"}', renderHTML: a => ({ 'data-view': typeof a.view === 'string' ? a.view : JSON.stringify(a.view) }) },
            /** Modelo a criar quando o bloco ainda não tem base (escolhido no menu "/"). */
            template: { default: '', parseHTML: el => el.getAttribute('data-template') || '', renderHTML: a => (a.template ? { 'data-template': a.template } : {}) },
            /**
             * Sessão (aba) que inseriu o bloco: só ela cria a base. Evita que recargas ou colegas, ao receberem o
             * histórico aos poucos, vejam o bloco ainda "sem base" e criem bases duplicadas.
             */
            pendingBy: { default: '', parseHTML: el => el.getAttribute('data-pending-by') || '', renderHTML: a => (a.pendingBy ? { 'data-pending-by': a.pendingBy } : {}) },
        };
    },
    parseHTML() { return [{ tag: 'div[data-type="database-block"]' }]; },
    renderHTML({ node, HTMLAttributes }) {
        return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'database-block', class: 'gcp-database-block' }), `📊 ${node.attrs.title || 'Base de dados'}`];
    },
});
