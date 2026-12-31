/**
 * Idiomas da interface. O texto-fonte é o português; em inglês e espanhol, um observador troca o que aparece na tela
 * pelo dicionário (locales/*.json). O conteúdo da pessoa nunca é traduzido: palco, textos editáveis, campos e nomes.
 */
import type { Language, Settings } from '../shared/bridge';

type Book = Record<string, string>;
const BOOKS: Record<'en' | 'es', () => Promise<{ default: Book }>> = { en: () => import('./locales/en.json'), es: () => import('./locales/es.json') };
const ATTRS = ['title', 'aria-label', 'placeholder', 'alt', 'data-placeholder', 'label'];
/** Lugares com conteúdo da pessoa ou desenho. */
const SKIP = 'script,style,textarea,[contenteditable=true],[translate=no],[data-user],.canvas-world,.lz-thumb,.lz-stage .lzn,.prose,svg:not([aria-label]),code';
let book: Book | null = null, rules: [RegExp, string, boolean][] = [], observer: MutationObserver | null = null;
const sourceText = new WeakMap<Text, [source: string, shown: string]>(), sourceAttr = new WeakMap<Element, Map<string, [string, string]>>();
export const resolveLanguage = (choice: Settings['language'], locale: string): Language => { const l = (choice === 'auto' ? locale : choice).toLowerCase(); return l.startsWith('pt') ? 'pt' : l.startsWith('es') ? 'es' : 'en'; };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "Mover {0} para {1}" vira uma regra que reaproveita os valores no lugar certo. */
const compile = (b: Book) => Object.entries(b).filter(([k]) => /\{\d\}/.test(k)).map(([k, v]) => [new RegExp(`^${escape(k).replace(/\\\{\d\\\}/g, '([\\s\\S]+?)')}$`), v, k.replace(/\{\d\}/g, '').length] as const).sort((a, b2) => b2[2] - a[2]).map(([r, v, n]) => [r, v, n < 9 && r.source.startsWith('^([') && r.source.endsWith('+?)$')] as [RegExp, string, boolean]);
const seen = new Map<string, string>();
export const translate = (text: string): string => {
    if (!book || !/\p{L}/u.test(text)) return text;
    const known = seen.get(text); if (known !== undefined) return known;
    const [, before, body, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!, key = body.replace(/\s+/g, ' ');
    let out = book[key];
    if (out === undefined && key.length < 400) for (const [rule, to, loose] of rules) {
        const hit = rule.exec(key); if (!hit) continue;
        // Regra com pouco texto próprio ("{0} para {1}") só vale se o começo também for da interface.
        if (loose && !/^\d+$/.test(hit[1]) && translate(hit[1]) === hit[1]) continue;
        out = to.replace(/\{(\d)\}/g, (_all, n) => translate(hit[Number(n) + 1] ?? '')); break;
    }
    if (out === undefined && key.length < 400 && key.includes(' · ')) { const pieces = key.split(' · '), next = pieces.map((piece, i) => { const own = translate(piece); if (own !== piece || !i) return own; const dotted = translate(`· ${piece}`); return dotted.startsWith('· ') ? dotted.slice(2) : own; }); if (next.some((piece, i) => piece !== pieces[i])) out = next.join(' · '); }
    const result = out === undefined ? text : before + out + after; if (seen.size > 6000) seen.clear(); seen.set(text, result); return result;
};
const skipped = (el: Element | null) => Boolean(el?.closest(SKIP));
const doText = (node: Text) => { const old = sourceText.get(node), now = node.data; if (old && now === old[1]) return; if (skipped(node.parentElement)) return; const next = translate(now); sourceText.set(node, [now, next]); if (next !== now) node.data = next; };
const doAttrs = (el: Element) => { if (el.closest('.canvas-world,[data-user],[translate=no]')) return; for (const name of ATTRS) { const now = el.getAttribute(name); if (!now) continue; let map = sourceAttr.get(el); const old = map?.get(name); if (old && old[1] === now) continue; const next = translate(now); if (!map) sourceAttr.set(el, map = new Map()); map.set(name, [now, next]); if (next !== now) el.setAttribute(name, next); } };
const walk = (root: Node) => {
    if (root.nodeType === Node.TEXT_NODE) { doText(root as Text); return; }
    if (root.nodeType !== Node.ELEMENT_NODE || (root as Element).closest('.canvas-world')) return;
    doAttrs(root as Element); const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: n => (n.nodeType === Node.ELEMENT_NODE && (n as Element).matches('.canvas-world,script,style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeType === Node.TEXT_NODE) doText(n as Text); else doAttrs(n as Element);
};
/** Devolve o texto em português antes de trocar de idioma. */
const restore = () => { const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT); for (let n: Node | null = walker.currentNode; n; n = walker.nextNode()) { if (n.nodeType === Node.TEXT_NODE) { const t = sourceText.get(n as Text); if (t && (n as Text).data === t[1]) (n as Text).data = t[0]; sourceText.delete(n as Text); } else sourceAttr.get(n as Element)?.forEach(([from, shown], name) => { if ((n as Element).getAttribute(name) === shown) (n as Element).setAttribute(name, from); }), sourceAttr.delete(n as Element); } };
export const setLanguage = async (language: Language) => {
    observer?.disconnect(); observer = null; watchWindow = () => undefined; restore(); seen.clear(); document.documentElement.lang = language === 'pt' ? 'pt-BR' : language;
    if (language === 'pt') { book = null; rules = []; return; }
    book = (await BOOKS[language]()).default; rules = compile(book); walk(document.body);
    const watch = (body: HTMLElement) => observer!.observe(body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    observer = new MutationObserver(list => { for (const m of list) if (m.type === 'childList') m.addedNodes.forEach(walk); else if (m.type === 'characterData') doText(m.target as Text); else doAttrs(m.target as Element); });
    watch(document.body); watchWindow = win => { walk(win.document.body); watch(win.document.body); };
};
/** A janela do apresentador é outro documento, com os mesmos textos. */
let watchWindow: (win: Window) => void = () => undefined;
window.addEventListener('gcpds:window', e => watchWindow((e as CustomEvent<Window>).detail));
