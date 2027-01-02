/** Fontes livres instaladas em public/fonts/apresentacoes. O navegador só baixa as que aparecem na tela. */
export type FontCat = 'sans' | 'serif' | 'display' | 'hand' | 'mono';
export const FONT_CATS: Record<FontCat, string> = {"sans": "Sem serifa", "serif": "Com serifa", "display": "Títulos", "hand": "Manuscritas", "mono": "Código"};
type Entry = [family: string, cat: FontCat, files: [name: string, weight: string][]];
export const FONTS = [
    ["Inter", "sans", [["inter", "400 700"]]],
    ["Montserrat", "sans", [["montserrat", "400 700"]]],
    ["Poppins", "sans", [["poppins-400", "400"], ["poppins-700", "700"]]],
    ["Open Sans", "sans", [["open-sans", "400 700"]]],
    ["Roboto", "sans", [["roboto", "400 700"]]],
    ["Lato", "sans", [["lato-400", "400"], ["lato-700", "700"]]],
    ["Nunito", "sans", [["nunito", "400 700"]]],
    ["Raleway", "sans", [["raleway", "400 700"]]],
    ["Work Sans", "sans", [["work-sans", "400 700"]]],
    ["DM Sans", "sans", [["dm-sans", "400 700"]]],
    ["Manrope", "sans", [["manrope", "400 700"]]],
    ["Outfit", "sans", [["outfit", "400 700"]]],
    ["Plus Jakarta Sans", "sans", [["plus-jakarta-sans", "400 700"]]],
    ["Rubik", "sans", [["rubik", "400 700"]]],
    ["Figtree", "sans", [["figtree", "400 700"]]],
    ["Noto Sans", "sans", [["noto-sans", "400 700"]]],
    ["Hanken Grotesk", "sans", [["hanken-grotesk", "400 700"]]],
    ["Archivo", "sans", [["archivo", "400 700"]]],
    ["Source Sans 3", "sans", [["source-sans-3", "400 700"]]],
    ["Carlito", "sans", [["carlito-400", "400"], ["carlito-700", "700"]]],
    ["Arimo", "sans", [["arimo", "400 700"]]],
    ["Questrial", "sans", [["questrial", "400"]]],
    ["Didact Gothic", "sans", [["didact-gothic", "400"]]],
    ["Barlow", "sans", [["barlow-400", "400"], ["barlow-700", "700"]]],
    ["Barlow Condensed", "sans", [["barlow-condensed-400", "400"], ["barlow-condensed-700", "700"]]],
    ["PT Sans", "sans", [["pt-sans-400", "400"], ["pt-sans-700", "700"]]],
    ["Quicksand", "sans", [["quicksand", "400 700"]]],
    ["Josefin Sans", "sans", [["josefin-sans", "400 700"]]],
    ["Kanit", "sans", [["kanit-400", "400"], ["kanit-700", "700"]]],
    ["Exo 2", "sans", [["exo-2", "400 700"]]],
    ["Ubuntu", "sans", [["ubuntu-400", "400"], ["ubuntu-700", "700"]]],
    ["Titillium Web", "sans", [["titillium-web-400", "400"], ["titillium-web-700", "700"]]],
    ["Mulish", "sans", [["mulish", "400 700"]]],
    ["Jost", "sans", [["jost", "400 700"]]],
    ["Urbanist", "sans", [["urbanist", "400 700"]]],
    ["Sora", "sans", [["sora", "400 700"]]],
    ["Lexend", "sans", [["lexend", "400 700"]]],
    ["Red Hat Display", "sans", [["red-hat-display", "400 700"]]],
    ["Public Sans", "sans", [["public-sans", "400 700"]]],
    ["IBM Plex Sans", "sans", [["ibm-plex-sans", "400 700"]]],
    ["Albert Sans", "sans", [["albert-sans", "400 700"]]],
    ["Libre Franklin", "sans", [["libre-franklin", "400 700"]]],
    ["Roboto Condensed", "sans", [["roboto-condensed", "400 700"]]],
    ["Fira Sans", "sans", [["fira-sans-400", "400"], ["fira-sans-700", "700"]]],
    ["Karla", "sans", [["karla", "400 700"]]],
    ["Be Vietnam Pro", "sans", [["be-vietnam-pro-400", "400"], ["be-vietnam-pro-700", "700"]]],
    ["Playfair Display", "serif", [["playfair-display", "400 700"]]],
    ["Lora", "serif", [["lora", "400 700"]]],
    ["Merriweather", "serif", [["merriweather", "400 700"]]],
    ["Noto Serif", "serif", [["noto-serif", "400 700"]]],
    ["Libre Baskerville", "serif", [["libre-baskerville", "400 700"]]],
    ["Cormorant Garamond", "serif", [["cormorant-garamond", "400 700"]]],
    ["DM Serif Display", "serif", [["dm-serif-display", "400"]]],
    ["EB Garamond", "serif", [["eb-garamond", "400 700"]]],
    ["Fraunces", "serif", [["fraunces", "400 700"]]],
    ["Cardo", "serif", [["cardo-400", "400"], ["cardo-700", "700"]]],
    ["Bitter", "serif", [["bitter", "400 700"]]],
    ["Caladea", "serif", [["caladea-400", "400"], ["caladea-700", "700"]]],
    ["Tinos", "serif", [["tinos-400", "400"], ["tinos-700", "700"]]],
    ["Gelasio", "serif", [["gelasio", "400 700"]]],
    ["PT Serif", "serif", [["pt-serif-400", "400"], ["pt-serif-700", "700"]]],
    ["Cinzel", "serif", [["cinzel", "400 700"]]],
    ["Spectral", "serif", [["spectral-400", "400"], ["spectral-700", "700"]]],
    ["Crimson Text", "serif", [["crimson-text-400", "400"], ["crimson-text-700", "700"]]],
    ["Prata", "serif", [["prata", "400"]]],
    ["Arvo", "serif", [["arvo-400", "400"], ["arvo-700", "700"]]],
    ["Zilla Slab", "serif", [["zilla-slab-400", "400"], ["zilla-slab-700", "700"]]],
    ["Source Serif 4", "serif", [["source-serif-4", "400 700"]]],
    ["Domine", "serif", [["domine", "400 700"]]],
    ["Bebas Neue", "display", [["bebas-neue", "400"]]],
    ["Oswald", "display", [["oswald", "400 700"]]],
    ["Anton", "display", [["anton", "400"]]],
    ["Abril Fatface", "display", [["abril-fatface", "400"]]],
    ["Righteous", "display", [["righteous", "400"]]],
    ["Lilita One", "display", [["lilita-one", "400"]]],
    ["Archivo Black", "display", [["archivo-black", "400"]]],
    ["League Spartan", "display", [["league-spartan", "400 700"]]],
    ["Syne", "display", [["syne", "400 700"]]],
    ["Space Grotesk", "display", [["space-grotesk", "400 700"]]],
    ["Alfa Slab One", "display", [["alfa-slab-one", "400"]]],
    ["Fredoka", "display", [["fredoka", "400 700"]]],
    ["Passion One", "display", [["passion-one-400", "400"], ["passion-one-700", "700"]]],
    ["Monoton", "display", [["monoton", "400"]]],
    ["Bangers", "display", [["bangers", "400"]]],
    ["Lobster", "display", [["lobster", "400"]]],
    ["Paytone One", "display", [["paytone-one", "400"]]],
    ["Bungee", "display", [["bungee", "400"]]],
    ["Unbounded", "display", [["unbounded", "400 700"]]],
    ["Staatliches", "display", [["staatliches", "400"]]],
    ["Teko", "display", [["teko", "400 700"]]],
    ["Caveat", "hand", [["caveat", "400 700"]]],
    ["Dancing Script", "hand", [["dancing-script", "400 700"]]],
    ["Pacifico", "hand", [["pacifico", "400"]]],
    ["Great Vibes", "hand", [["great-vibes", "400"]]],
    ["Satisfy", "hand", [["satisfy", "400"]]],
    ["Permanent Marker", "hand", [["permanent-marker", "400"]]],
    ["Kalam", "hand", [["kalam-400", "400"], ["kalam-700", "700"]]],
    ["Amatic SC", "hand", [["amatic-sc-400", "400"], ["amatic-sc-700", "700"]]],
    ["Sacramento", "hand", [["sacramento", "400"]]],
    ["Shadows Into Light", "hand", [["shadows-into-light", "400"]]],
    ["Indie Flower", "hand", [["indie-flower", "400"]]],
    ["Patrick Hand", "hand", [["patrick-hand", "400"]]],
    ["Yellowtail", "hand", [["yellowtail", "400"]]],
    ["Comic Neue", "hand", [["comic-neue-400", "400"], ["comic-neue-700", "700"]]],
    ["Parisienne", "hand", [["parisienne", "400"]]],
    ["JetBrains Mono", "mono", [["jetbrains-mono", "400 700"]]],
    ["Space Mono", "mono", [["space-mono-400", "400"], ["space-mono-700", "700"]]],
    ["Cousine", "mono", [["cousine-400", "400"], ["cousine-700", "700"]]],
    ["Fira Code", "mono", [["fira-code", "400 700"]]],
] as Entry[];
const BY_NAME = new Map(FONTS.map(font => [font[0], font]));
/** Fontes dos programas de escritório → a instalada com as mesmas medidas ou o desenho mais próximo. */
const ALIASES: Record<string, string> = {
    'calibri': 'Carlito', 'calibri light': 'Carlito', 'cambria': 'Caladea', 'arial': 'Arimo', 'arial mt': 'Arimo', 'helvetica': 'Arimo', 'helvetica neue': 'Arimo', 'times new roman': 'Tinos', 'times': 'Tinos', 'courier new': 'Cousine', 'courier': 'Cousine', 'consolas': 'Cousine', 'georgia': 'Gelasio',
    'century gothic': 'Questrial', 'futura': 'Jost', 'avenir': 'Mulish', 'avenir next': 'Mulish', 'segoe ui': 'Open Sans', 'segoe ui light': 'Open Sans', 'segoe ui semibold': 'Open Sans', 'verdana': 'Open Sans', 'tahoma': 'Open Sans', 'trebuchet ms': 'Fira Sans', 'aptos': 'Albert Sans', 'aptos display': 'Albert Sans', 'gill sans': 'Lato', 'gill sans mt': 'Lato', 'franklin gothic book': 'Libre Franklin', 'franklin gothic medium': 'Libre Franklin',
    'impact': 'Anton', 'arial black': 'Archivo Black', 'arial narrow': 'Roboto Condensed', 'garamond': 'EB Garamond', 'palatino linotype': 'EB Garamond', 'book antiqua': 'EB Garamond', 'bookman old style': 'Libre Baskerville', 'baskerville': 'Libre Baskerville', 'bodoni mt': 'Playfair Display', 'didot': 'Playfair Display', 'rockwell': 'Arvo', 'comic sans ms': 'Comic Neue', 'brush script mt': 'Yellowtail', 'segoe print': 'Kalam', 'segoe script': 'Dancing Script', 'lucida handwriting': 'Dancing Script', 'corbel': 'Source Sans 3', 'candara': 'Karla', 'constantia': 'Spectral', 'century schoolbook': 'Domine', 'tw cen mt': 'Jost', 'hk grotesk': 'Hanken Grotesk', 'glacial indifference': 'Questrial', 'garet': 'Outfit', 'open sauce': 'Figtree', 'canva sans': 'Noto Sans', 'tenorite': 'Outfit', 'bierstadt': 'Inter', 'grandview': 'Barlow', 'neue haas grotesk text pro': 'Inter',
};
/** Fontes que a equipe enviou: família → endereço do arquivo. */
const CUSTOM = new Map<string, string>();
/** Uma família pode ter mais de um arquivo: cada PDF traz só parte das letras, e o navegador procura em todos, do mais novo para o mais antigo. */
const SOURCES = new Map<string, string[]>();
const install = (family: string, url: string, source: string | ArrayBuffer) => {
    const face = new FontFace(family, source, { weight: '100 900' });
    CUSTOM.set(family, url); SOURCES.set(family, [url, ...(SOURCES.get(family) || [])]); document.fonts.add(face);
    return face;
};
export const addCustomFonts = (fonts: { family: string; url: string }[]) => {
    if (typeof document === 'undefined') return;
    fonts.filter(font => font.family && /^(https|gcpds):\/\//.test(font.url) && !SOURCES.get(font.family)?.includes(font.url)).forEach(font => { install(font.family, font.url, `url("${font.url.replace(/["\\]/g, '')}")`); });
};
/** Fonte recém-trazida por um arquivo, usada antes de ir para o Storage. */
export const addLocalFont = async (family: string, data: Uint8Array<ArrayBuffer>) => { const probe = new FontFace(family, data.slice().buffer); await probe.load(); await install(family, URL.createObjectURL(new Blob([data], { type: 'font/ttf' })), data.slice().buffer).load(); };
/** Arquivos da fonte enviada pela equipe ou trazida por um PDF, do mais novo para o mais antigo. */
export const customUrls = (family: string) => SOURCES.get(family) || [];
/** Fontes próprias usadas nestes textos: acompanham a apresentação para abrir igual em qualquer lugar. */
export const ownFonts = (families: Iterable<string>) => [...new Set(families)].flatMap(family => { return customUrls(family).filter(url => /^(https|gcpds):/.test(url)).map(url => ({ family, url })); });
export const isBuiltin = (family: string, bold: boolean) => Boolean(BY_NAME.get(family)?.[2].some(([, weight]) => (bold ? /700/ : /400/).test(weight)));
export const customFamilies = () => [...CUSTOM.keys()];
/** Nome vindo de um arquivo → família disponível aqui, e se é a mesma. */
export const matchFont = (raw?: string): { family: string; exact: boolean } => {
    const name = String(raw || '').replace(/^[A-Z]{6}\+/, '').replace(/,.*$/, '').trim(), spaced = name.replace(/[-_](Regular|Bold|Italic|BoldItalic|Light|Medium|SemiBold|Black|Oblique|Roman|Book|ExtraBold|Thin).*$/i, '').replace(/(PSMT|PS|MT)$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
    for (const candidate of [name, spaced]) { const key = candidate.toLowerCase(), found = [...BY_NAME.keys(), ...CUSTOM.keys()].find(family => family.toLowerCase() === key || family.toLowerCase().replace(/ /g, '') === key.replace(/ /g, '')); if (found) return { family: found, exact: true }; }
    for (const candidate of [name, spaced]) { const alias = ALIASES[candidate.toLowerCase()]; if (alias) return { family: alias, exact: false }; }
    return { family: /serif|roman|garamond|times/i.test(name) && !/sans/i.test(name) ? 'Tinos' : /mono|code|courier/i.test(name) ? 'Cousine' : 'Open Sans', exact: !name };
};
/** Família realmente usada na tela. O nome original fica guardado: ao instalar a fonte, o texto volta a usá-la. */
export const usedFont = (family?: string) => (!family ? 'Nunito' : BY_NAME.has(family) || CUSTOM.has(family) ? family : matchFont(family).family);
const path = (name: string) => `/fonts/apresentacoes/${name}.woff2`;
/** Arquivo da fonte com o peso pedido; `bold` diz se ele tem mesmo esse negrito. */
export const fontFile = (family: string, bold: boolean): { url: string; bold: boolean } | null => { const font = BY_NAME.get(usedFont(family)), own = CUSTOM.get(family); if (!font) return own ? { url: own, bold: true } : null; const file = font[2].find(([, weight]) => (bold ? /700/ : /400/).test(weight)) || font[2][0]; return { url: path(file[0]), bold: /700/.test(file[1]) }; };
const FALLBACK: Record<FontCat, string> = { sans: 'Arial, sans-serif', serif: 'Georgia, serif', display: 'Arial, sans-serif', hand: 'cursive', mono: 'monospace' };
export const fontStack = (family?: string) => { const name = usedFont(family), font = BY_NAME.get(name); return font ? `'${font[0]}', ${FALLBACK[font[1]]}` : `'${name.replace(/[^\p{L}\p{N}\s_-]/gu, '')}', Arial, sans-serif`; };
const face = (font: Entry, src: (name: string) => string) => font[2].map(([name, weight]) => `@font-face{font-family:'${font[0]}';font-weight:${weight};font-display:swap;src:url(${src(name)}) format('woff2')}`).join('');

export const installFonts = () => {
    if (typeof document === 'undefined' || document.getElementById('gcp-deck-fonts')) return;
    const style = document.createElement('style');
    style.id = 'gcp-deck-fonts'; style.textContent = FONTS.map(font => face(font, path)).join('');
    document.head.appendChild(style);
};
/** Espera as fontes usadas: sem isso a quebra de linha é medida com a fonte errada. */
export const loadFonts = async (families: Iterable<string>) => {
    installFonts();
    await Promise.all([...new Set([...families].map(usedFont))].flatMap(name => [document.fonts.load(`400 16px '${name}'`, 'aç'), document.fonts.load(`700 16px '${name}'`, 'aç')])).catch(error => console.warn('[Apresentações] fonte', error));
};
const files = new Map<string, Promise<string>>();
const asData = (name: string, url = path(name)) => {
    if (!files.has(name)) files.set(name, fetch(url).then(async response => {
        if (!response.ok) throw new Error('Fonte indisponível');
        const bytes = new Uint8Array(await response.arrayBuffer());
        let text = '';
        for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
        return `data:font/woff2;base64,${btoa(text)}`;
    }));
    return files.get(name)!;
};
/** As mesmas fontes, embutidas: imagem, PDF e vídeo saem iguais à tela. */
export const embeddedFonts = async (families: Iterable<string>) => (await Promise.all([...new Set([...families].map(usedFont))].map(async name => {
    const font = BY_NAME.get(name);
    if (!font) return (await Promise.all([...customUrls(name)].reverse().map(url => asData(url, url).then(data => `@font-face{font-family:'${name.replace(/['\\]/g, '')}';font-weight:100 900;src:url(${data})}`, () => { files.delete(url); return ''; })))).join('');
    try { const data = new Map(await Promise.all(font[2].map(async ([file]) => [file, await asData(file)] as const))); return face(font, file => data.get(file)!); }
    catch (error) { console.warn('[Apresentações] fonte', error); font[2].forEach(([file]) => files.delete(file)); return ''; }
}))).join('');
