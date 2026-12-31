/** Texto com trechos formatados: ida e volta entre o elemento e o campo de edição. */
import { fontStack, usedFont } from './fonts';
import { defaultSize, inkOf, parasOf } from './draw';
import type { CanvasNode, Para, Run } from './types';

const KEYS = ['b', 'i', 'u', 's', 'c', 'z', 'f'] as const;
const same = (a: Run, b: Run) => KEYS.every(key => a[key] === b[key]);
export const plainText = (paras: Para[]) => paras.map(para => para.runs.map(run => run.t).join('')).join('\n');
/** Junta trechos iguais e tira o que repete o elemento. Sem nada diferente, volta a ser texto simples. */
export const tidy = (n: CanvasNode, paras: Para[]): Pick<CanvasNode, 'text' | 'rich'> => {
    const base: Record<string, unknown> = { b: Boolean(n.bold), i: Boolean(n.italic), u: Boolean(n.underline), s: Boolean(n.strike), c: inkOf(n).toLowerCase(), z: n.fontSize || defaultSize(n), f: n.font || 'Nunito' };
    const next = paras.map(para => ({ ...para, runs: para.runs.reduce<Run[]>((list, run) => {
        const clean: Run = { t: run.t };
        KEYS.forEach(key => { const value = key === 'c' ? run.c?.toLowerCase() : run[key]; if (value !== undefined && value !== base[key] && !(key === 'f' && usedFont(String(value)) === usedFont(String(base.f)))) (clean as any)[key] = value; });
        const last = list[list.length - 1];
        if (last && same(last, clean)) last.t += clean.t; else if (clean.t || !list.length) list.push(clean);
        return list;
    }, []) }));
    const different = next.some(para => para.align || para.list || para.level || para.before || para.runs.length > 1 || KEYS.some(key => para.runs[0]?.[key] !== undefined));
    return { text: plainText(next), rich: different ? next : undefined };
};
/** Muda todo o texto de uma vez (barra de formatação com o elemento selecionado). */
export const restyle = (n: CanvasNode, patch: Partial<CanvasNode>): CanvasNode => {
    const next = { ...n, ...patch }, map: [keyof CanvasNode, keyof Run][] = [['bold', 'b'], ['italic', 'i'], ['underline', 'u'], ['strike', 's'], [n.kind === 'text' ? 'color' : 'textColor', 'c'], ['font', 'f']];
    if (!n.rich) return next;
    const drop = map.filter(([key]) => key in patch).map(([, key]) => key), scale = patch.fontSize ? patch.fontSize / (n.fontSize || defaultSize(n)) : 1;
    return { ...next, rich: n.rich.map(para => ({ ...para, ...('align' in patch ? { align: undefined } : {}), ...('list' in patch ? { list: undefined } : {}), runs: para.runs.map(run => { const copy = { ...run }; drop.forEach(key => { delete copy[key]; }); if (copy.z && scale !== 1) copy.z = Math.round(copy.z * scale * 10) / 10; return copy; }) })) };
};
const hexOf = (value: string) => { const m = value.match(/[\d.]+/g); return m && m.length >= 3 ? `#${m.slice(0, 3).map(v => Math.round(Number(v)).toString(16).padStart(2, '0')).join('')}` : value; };
const familyOf = (value: string) => value.split(',')[0].replace(/["']/g, '').trim();
export const fillEditor = (host: HTMLElement, n: CanvasNode) => {
    const size = n.fontSize || defaultSize(n);
    host.replaceChildren(...parasOf(n).map(para => {
        const row = document.createElement('div');
        if (para.align) row.style.textAlign = para.align;
        row.dataset.para = JSON.stringify({ ...para, runs: undefined });
        para.runs.forEach(run => {
            if (!run.t) return;
            const span = document.createElement('span');
            span.textContent = run.t;
            if (run.b !== undefined) span.style.fontWeight = run.b ? '700' : '400';
            if (run.i !== undefined) span.style.fontStyle = run.i ? 'italic' : 'normal';
            if (run.u !== undefined || run.s !== undefined) span.style.textDecorationLine = [run.u && 'underline', run.s && 'line-through'].filter(Boolean).join(' ') || 'none';
            if (run.c) span.style.color = run.c;
            if (run.z) span.style.fontSize = `${run.z / size}em`;
            if (run.f) span.style.fontFamily = fontStack(run.f);
            row.appendChild(span);
        });
        if (!row.childNodes.length) row.appendChild(document.createElement('br'));
        return row;
    }));
};
/** Lê o que está no campo pela aparência de cada trecho, seja qual for a marcação que o navegador criou. */
export const readEditor = (host: HTMLElement, n: CanvasNode): Pick<CanvasNode, 'text' | 'rich'> => {
    const base = parseFloat(getComputedStyle(host).fontSize) || 1, size = n.fontSize || defaultSize(n), paras: Para[] = [];
    const lines = (el: Node, into: Para) => {
        el.childNodes.forEach(child => {
            if (child.nodeType === Node.TEXT_NODE) {
                const text = (child.textContent || '').replace(/\u200b/g, '').replace(/\u00a0/g, ' ');
                if (!text) return;
                const look = getComputedStyle(child.parentElement!), z = Math.round((parseFloat(look.fontSize) / base) * size * 10) / 10;
                let deco = '';
                for (let at: HTMLElement | null = child.parentElement; at && at !== host; at = at.parentElement) deco += ` ${getComputedStyle(at).textDecorationLine}`;
                if (!deco.trim()) deco = getComputedStyle(host).textDecorationLine;
                into.runs.push({ t: text, b: Number(look.fontWeight) >= 600, i: look.fontStyle === 'italic', u: deco.includes('underline'), s: deco.includes('line-through'), c: hexOf(look.color), z: Math.abs(z - size) < 0.6 ? size : z, f: familyOf(look.fontFamily) });
            } else if (child.nodeName !== 'BR') lines(child, into);
        });
    };
    const block = (el: Node) => /^(DIV|P|LI)$/.test(el.nodeName);
    let open: Para | null = null;
    host.childNodes.forEach(child => {
        if (block(child)) { let meta: Partial<Para> = {}; try { meta = JSON.parse((child as HTMLElement).dataset.para || '{}'); } catch { /* sem marcas próprias */ } const align = (child as HTMLElement).style.textAlign as Para['align']; const para: Para = { ...meta, align: align || meta.align, runs: [] }; lines(child, para); paras.push(para); open = null; }
        else if (child.nodeName === 'BR') { paras.push({ runs: [] }); open = null; }
        else { if (!open) { open = { runs: [] }; paras.push(open); } const holder = document.createElement('span'); if (child.nodeType === Node.TEXT_NODE) { open.runs.push({ t: (child.textContent || '').replace(/\u00a0/g, ' ') }); } else { lines(child, open); } holder.remove(); }
    });
    return tidy(n, JSON.parse(JSON.stringify(paras.map(para => ({ ...para, runs: para.runs.length ? para.runs : [{ t: '' }] })))));
};
