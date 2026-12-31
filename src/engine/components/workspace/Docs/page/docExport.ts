/** Tabela do aplicativo → tabela comum, com os filtros, a ordem e as colunas escolhidos. */
import type { JSONContent } from '@tiptap/core';
import { applyFilters, applySorts, footerTable, isNumericField, parseViewConfig, valueText, withFormulas, type DbField, type DbRow, type DbSchema } from './databaseSchema';

export type LoadedDatabase = { schema: DbSchema; rows: DbRow[] } | null;
type People = { id: string; name: string }[];

const paragraph = (text: string, href?: string): JSONContent => ({ type: 'paragraph', content: text ? [{ type: 'text', text, ...(href && /^https?:/i.test(href) ? { marks: [{ type: 'link', attrs: { href } }] } : {}) }] : [] });

/** Base de dados → tabela comum, com os filtros, a ordem e as colunas escolhidos na página. */
export const databaseTable = ({ schema, rows }: NonNullable<LoadedDatabase>, rawView: unknown, people: People): JSONContent => {
    const view = parseViewConfig(rawView);
    const order = view.columnOrder || [];
    const position = (field: DbField) => { const i = order.indexOf(field.id); return i < 0 ? order.length + schema.fields.indexOf(field) : i; };
    const fields = schema.fields.filter(field => !view.hidden?.includes(field.id)).sort((a, b) => position(a) - position(b));
    const base = withFormulas([...rows].sort((a, b) => a.position - b.position), schema.fields, people);
    const shown = applySorts(applyFilters(base, schema.fields, view.filters, people), schema.fields, view.sorts, people);
    const cell = (type: string, text: string, raw?: number, money?: boolean): JSONContent => ({ type, attrs: raw === undefined ? {} : { raw, money }, content: [paragraph(text)] });
    const money = (field: DbField) => field.type === 'currency' || Boolean(field.type === 'formula' && field.formula?.currency);
    return { type: 'table', attrs: { title: schema.title }, content: [
        { type: 'tableRow', content: fields.map(field => cell('tableHeader', field.name)) },
        ...shown.map(row => ({ type: 'tableRow', content: fields.map(field => {
            const value = row.values[field.id];
            return cell('tableCell', valueText(field, value, people), isNumericField(field) && typeof value === 'number' && Number.isFinite(value) ? value : undefined, money(field));
        }) })),
        // Levam rodapé as bases de orçamento e as que têm cálculo escolhido; as demais saem como antes.
        ...(schema.fields.some(field => field.subtotal || field.formula?.percent) || fields.some(field => view.calcs?.[field.id]) ? footerTable(shown, schema.fields, fields, view.calcs, people).map(line => ({ type: 'tableRow', content: line.cells.map((item, i) =>
            item?.label ? cell('tableCell', `${item.label}: ${item.text}`) : cell('tableCell', item ? item.text : i === 0 ? line.label : '', item?.value, money(fields[i]))) })) : []),
    ] };
};

