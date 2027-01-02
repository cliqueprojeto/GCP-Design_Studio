/** Fontes de um PDF → fontes para editar aqui: a instalada, a original baixada da biblioteca livre ou a que veio dentro do arquivo. */
import { buildFont, fontFits, readLetters, type Letters } from './fontBuild';
import { addLocalFont, customUrls, fontStack, isBuiltin, loadFonts, matchFont } from './fonts';

/** O que o PDF usou de uma fonte. `files`: um pedaço por página; em cada um, letra → código dentro do arquivo. */
export interface PdfFont { name: string; bold?: boolean; italic?: boolean; widths: Map<number, number | undefined>; files: { data: Uint8Array; codes: Map<number, { code: number; width?: number }> }[] }
export interface FontChoice { family: string; bold: boolean; italic: boolean; /** Mesmo desenho do original. */ exact: boolean }
export interface FontFile { family: string; file: File; /** Baixada inteira; as demais só têm as letras usadas no arquivo. */ whole: boolean }

const WEIGHTS: [RegExp, number, string][] = [[/^(extra|ultra)light$/i, 200, 'ExtraLight'], [/^(thin|hairline)$/i, 100, 'Thin'], [/^light$/i, 300, 'Light'], [/^(regular|book|roman|normal|plain)$/i, 400, ''], [/^medium$/i, 500, 'Medium'], [/^(semi|demi)(bold)?$/i, 600, 'SemiBold'], [/^bold$/i, 700, 'Bold'], [/^(extra|ultra)bold$/i, 800, 'ExtraBold'], [/^(black|heavy)$/i, 900, 'Black']];
/** "ABCDEF+OpenSans-SemiBoldItalic" → família, peso e itálico. */
export const parseFontName = (raw: string): { family: string; weight: number; label: string; italic: boolean } => {
    const name = raw.replace(/^[A-Z]{6}\+/, '').replace(/(PSMT|PS(?=-)|MT)(?=$|[-,])/g, '').replace(/MT$/, ''), parts = name.split(/[-,_]/).filter(Boolean), head = parts.shift() || 'Arial', rest: string[] = []; let weight = 400, label = '', italic = false;
    for (const part of parts) {
        const words = part.replace(/(italic|ital|oblique|obl)$/i, () => { italic = true; return ''; }).replace(/^(It|Ital)$/, () => { italic = true; return ''; }).trim(), hit = WEIGHTS.find(([test]) => test.test(words.replace(/\s/g, '')));
        if (hit) { weight = hit[1]; label = hit[2]; } else if (words) rest.push(words);
    }
    const spaced = [head, ...rest].join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]{2,})([A-Z][a-z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2').replace(/\s+/g, ' ').trim();
    return { family: spaced, weight, label, italic };
};
const clean = (name: string) => name.replace(/[^\p{L}\p{N}\s-]/gu, '').slice(0, 50).trim();
/** Diferença média de largura entre a fonte da tela e a do arquivo, em milésimos do tamanho. */
const drift = (font: PdfFont, family: string, bold: boolean) => {
    const pen = document.createElement('canvas').getContext('2d')!; let sum = 0, seen = 0; pen.font = `${bold ? 700 : 400} 1000px ${fontStack(family)}`;
    font.widths.forEach((width, char) => { if (!width || char < 33) return; sum += Math.abs(pen.measureText(String.fromCodePoint(char)).width - width); seen++; }); return seen ? sum / seen : 0;
};
const LIBRARY = 'https://cdn.jsdelivr.net/fontsource/fonts';
/** Biblioteca livre de fontes. Só o nome da fonte vai no pedido. */
const download = async (family: string, weight: number, italic: boolean): Promise<Uint8Array | null> => {
    const id = family.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); if (!id) return null;
    try { const response = await fetch(`${LIBRARY}/${id}@latest/latin-${weight}-${italic ? 'italic' : 'normal'}.ttf`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(9000) }); return response.ok ? new Uint8Array(await response.arrayBuffer()) : null; } catch { return null; }
};
const asFile = (family: string, data: Uint8Array) => new File([data as Uint8Array<ArrayBuffer>], `${family.replace(/[^\w-]+/g, '_')}.ttf`, { type: 'font/ttf' });

export const settleFonts = async (fonts: Map<string, PdfFont>, onStep?: (name: string) => void): Promise<{ chosen: Map<string, FontChoice>; files: FontFile[]; replaced: { from: string; to: string }[] }> => {
    const chosen = new Map<string, FontChoice>(), files: FontFile[] = [], replaced = new Map<string, string>(), made = new Set<string>();
    for (const [key, font] of fonts) {
        const info = parseFontName(font.name), match = matchFont(info.family), embedded = font.files.length > 0, bold = info.weight >= 600 || Boolean(font.bold && info.weight === 400), known = match.exact && Boolean(font.name);
        // 1. Instalada no sistema, no mesmo peso e com as mesmas medidas.
        if (known && !info.italic && (info.weight === 400 || info.weight === 700) && isBuiltin(match.family, bold)) { await loadFonts([match.family]); if (!embedded || drift(font, match.family, bold) < 14) { chosen.set(key, { family: match.family, bold, italic: false, exact: true }); continue; } }
        const family = clean([info.family, info.label, info.italic ? 'Italic' : ''].filter(Boolean).join(' ')), choice: FontChoice = { family, bold: false, italic: false, exact: true };
        // 2. Já trazida ou enviada pela equipe.
        let ready = false;
        for (const url of customUrls(family)) { try { if (await fontFits(new Uint8Array(await (await fetch(url)).arrayBuffer()), font.widths)) { ready = true; break; } } catch { /* segue para a próxima opção */ } }
        if (ready || made.has(family)) { chosen.set(key, choice); continue; }
        onStep?.(family);
        // 3. A original inteira, quando é livre. Com nome igual e desenho diferente, vale a do arquivo.
        const whole = await download(info.family, info.weight, info.italic);
        if (whole && await fontFits(whole, font.widths).catch(() => false)) { try { await addLocalFont(family, whole as Uint8Array<ArrayBuffer>); files.push({ family, file: asFile(family, whole), whole: true }); made.add(family); chosen.set(key, choice); continue; } catch { /* arquivo recusado pelo navegador */ } }
        // 4. A que veio dentro do PDF, com as letras que ele usa.
        if (embedded) {
            try {
                const letters: Letters = new Map(); for (const part of font.files) await readLetters(part.data, part.codes, letters).catch(error => console.warn('[Apresentações] parte da fonte', font.name, error));
                const seen = [...font.widths.keys()].filter(char => char > 32 && char !== 160); if (seen.length && seen.filter(char => letters.has(char)).length >= seen.length * 0.8) { if (!letters.has(32) && font.widths.get(32)) letters.set(32, { width: font.widths.get(32)!, outline: [] }); const data = buildFont(family, letters); await addLocalFont(family, data); files.push({ family, file: asFile(family, data), whole: false }); made.add(family); chosen.set(key, choice); continue; }
            } catch (error) { console.warn('[Apresentações] fonte do arquivo', font.name, error); }
        }
        // 5. A mais parecida.
        await loadFonts([match.family]); chosen.set(key, { family: match.family, bold, italic: info.italic || Boolean(font.italic), exact: match.exact }); if (!match.exact) replaced.set(family, match.family);
    }
    return { chosen, files, replaced: [...replaced].map(([from, to]) => ({ from, to })) };
};
