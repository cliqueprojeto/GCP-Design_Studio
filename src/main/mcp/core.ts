/** Base das ferramentas do conector: campos, validação e acesso aos dados do computador. */
import type { Store } from '../db';

export class ToolError extends Error { constructor(readonly code: string, message: string) { super(message); } }
export const badRequest = (code: string, message: string) => new ToolError(code, message);
export const conflict = (code: string, message: string) => new ToolError(code, message);
export const nowIso = () => new Date().toISOString();
export interface Desk {
    store: Store;
    /** Apresentação aberta em alguma janela, com o que ainda não foi gravado. */
    room: { read: (id: string) => Promise<any | null>; commit: (id: string, next: any) => Promise<void>; render: (data: any, slide: number) => Promise<string> };
    /** Pasta de mídias: devolve o endereço que o editor usa. */
    files: { save: (path: string, bytes: Uint8Array) => Promise<string> };
    /** Voz por IA, com a chave da pessoa. */
    speak: (text: string, voice: string, manner: string) => Promise<{ audio: string; mimeType: string }>;
    open: (id: string) => void;
    name: () => string;
}
export type Schema = Record<string, any>;
export interface Tool { name: string; title: string; description: string; kind: 'read' | 'write'; props: Schema; required?: string[]; run: (a: Desk, args: any, app: string) => Promise<any> }
export const TOOLS: Tool[] = [];
export const tool = (t: Tool) => { TOOLS.push(t); };

export const S = (description: string, maxLength = 500): Schema => ({ type: 'string', description, maxLength });
export const ID = (what: string): Schema => ({ type: 'string', description: `Identificador ${what}.`, pattern: '^[A-Za-z0-9_-]{1,128}$' });
export const E = (description: string, ...values: string[]): Schema => ({ type: 'string', description, enum: values });
export const LIST = (description: string, items: Schema, maxItems: number): Schema => ({ type: 'array', description, items, maxItems });
export const OBJ = (properties: Schema, required: string[] = []): Schema => ({ type: 'object', properties, required, additionalProperties: false });
export const PAGE: Schema = { limit: { type: 'integer', description: 'Quantidade por página (padrão 25, máximo 100).', minimum: 1, maximum: 100 }, cursor: S('Valor de next_cursor da página anterior.', 20) };
const fold = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const has = (term: string | undefined, ...values: unknown[]) => !term || values.some(v => fold(v).includes(fold(term)));

/** Confere os argumentos com o esquema publicado; campos desconhecidos são recusados. */
export function validate(schema: Schema, v: any, path = ''): void {
    if (schema.any) return;
    const fail = (m: string) => { throw badRequest('argumento_invalido', `${path || 'Argumentos'}: ${m}`); };
    if (schema.type === 'object') {
        if (!v || typeof v !== 'object' || Array.isArray(v)) fail('esperado um objeto.');
        if (schema.free) return;
        for (const k of schema.required || []) if (v[k] === undefined || v[k] === null || v[k] === '') fail(`informe "${k}".`);
        for (const [k, x] of Object.entries(v)) { if (!Object.hasOwn(schema.properties, k)) fail(`campo "${k}" não reconhecido. Aceitos: ${Object.keys(schema.properties).join(', ')}.`); validate(schema.properties[k], x, path ? `${path}.${k}` : k); }
    } else if (schema.type === 'array') {
        if (!Array.isArray(v)) return fail('esperada uma lista.');
        if (v.length > schema.maxItems) fail(`no máximo ${schema.maxItems} itens.`);
        v.forEach((x: any, i: number) => validate(schema.items, x, `${path}[${i}]`));
    } else if (schema.type === 'string') {
        if (typeof v !== 'string') return fail('esperado texto.');
        if (schema.enum && !schema.enum.includes(v)) fail(`valores aceitos: ${schema.enum.join(', ')}.`);
        if (schema.maxLength && v.length > schema.maxLength) fail(`no máximo ${schema.maxLength} caracteres.`);
        if (schema.pattern && !new RegExp(schema.pattern).test(v)) fail('formato inválido.');
    } else if (schema.type === 'boolean') { if (typeof v !== 'boolean') fail('esperado true ou false.'); } else {
        if (typeof v !== 'number' || !Number.isFinite(v) || (schema.type === 'integer' && !Number.isInteger(v))) return fail('esperado número.');
        if ((schema.minimum !== undefined && v < schema.minimum) || (schema.maximum !== undefined && v > schema.maximum)) fail(`valor entre ${schema.minimum} e ${schema.maximum}.`);
    }
}
/** `free` é marca interna; no esquema publicado vira um objeto livre. */
export const published = (s: Schema): Schema => { const { free, any: _any, ...rest } = s; return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, k === 'properties' ? Object.fromEntries(Object.entries(v as Schema).map(([n, p]) => [n, published(p as Schema)])) : k === 'items' ? published(v) : v]).concat(free ? [['additionalProperties', true]] : [])); };
