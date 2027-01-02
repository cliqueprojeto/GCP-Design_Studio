/** Gráficos desenhados em SVG, com uma ou várias séries. */
import { contrast, ensure, isHex, mix, readable } from './palette';
import type { CanvasNode, ChartType, NodeChart } from './types';

export const CHARTS: { id: ChartType; label: string; group: string; many?: boolean }[] = [
    { id: 'column', label: 'Colunas', group: 'Barras' }, { id: 'bar', label: 'Barras horizontais', group: 'Barras' }, { id: 'columnGroup', label: 'Colunas agrupadas', group: 'Barras', many: true }, { id: 'columnStack', label: 'Colunas empilhadas', group: 'Barras', many: true }, { id: 'barStack', label: 'Barras empilhadas', group: 'Barras', many: true },
    { id: 'line', label: 'Linha', group: 'Linhas' }, { id: 'lines', label: 'Várias linhas', group: 'Linhas', many: true },
    { id: 'pie', label: 'Pizza', group: 'Pizza e rosca' }, { id: 'donut', label: 'Rosca', group: 'Pizza e rosca' }, { id: 'half', label: 'Meia rosca', group: 'Pizza e rosca' },
    { id: 'area', label: 'Área', group: 'Área' }, { id: 'areaStack', label: 'Área empilhada', group: 'Área', many: true },
    { id: 'dots', label: 'Pontos', group: 'Dispersão e pontos', many: true }, { id: 'scatter', label: 'Dispersão (X e Y)', group: 'Dispersão e pontos', many: true },
    { id: 'radar', label: 'Radar', group: 'Comparação', many: true }, { id: 'funnel', label: 'Funil', group: 'Comparação' }, { id: 'progress', label: 'Progresso', group: 'Comparação' }, { id: 'people', label: 'Pictograma', group: 'Comparação' }, { id: 'kpi', label: 'Número em destaque', group: 'Comparação' },
];
export const isMany = (type: ChartType) => Boolean(CHARTS.find(item => item.id === type)?.many);
export const sampleChart = (type: ChartType): NodeChart => isMany(type)
    ? { type, title: '', series: type === 'scatter' ? ['Investimento', 'Público'] : ['Previsto', 'Realizado', 'Meta'].slice(0, type === 'radar' || type === 'columnGroup' ? 2 : 3), items: [['Jan', 12, 9, 14], ['Fev', 18, 16, 17], ['Mar', 15, 19, 20], ['Abr', 24, 22, 23], ['Mai', 28, 30, 26]].map(([label, ...values]) => ({ label: String(label), value: Number(values[0]), values: values.map(Number) })) }
    : type === 'progress' ? { type, title: '', items: [{ label: 'Captação', value: 72 }, { label: 'Execução', value: 45 }, { label: 'Metas', value: 88 }] }
        : type === 'people' ? { type, title: '', items: [{ label: 'pessoas de cada 10 participaram', value: 7 }] } : type === 'kpi' ? { type, title: '', items: [{ label: 'pessoas atendidas', value: 12500 }] }
            : { type, title: '', items: [{ label: 'Teatro', value: 42 }, { label: 'Música', value: 31 }, { label: 'Dança', value: 24 }, { label: 'Circo', value: 15 }] };
/** O mesmo conteúdo em outro tipo de gráfico. */
export const castChart = (chart: NodeChart, type: ChartType): NodeChart => isMany(type) === isMany(chart.type) ? { ...chart, type } : isMany(type) ? { ...chart, type, series: chart.series || [chart.title || 'Valor'], items: chart.items.map(i => ({ ...i, values: i.values || [i.value] })) } : { ...chart, type, items: chart.items.map(i => ({ ...i, value: i.values?.[0] ?? i.value })) };
export const formatValue = (value: number, format?: NodeChart['format'], short = false) => {
    if (short && Math.abs(value) >= 1e6) return `${format === 'brl' ? 'R$ ' : ''}${(value / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
    if (short && Math.abs(value) >= 1e4) return `${format === 'brl' ? 'R$ ' : ''}${(value / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
    return format === 'brl' ? value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: Math.abs(value) >= 1000 || Number.isInteger(value) ? 0 : 2 }) : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${format === 'percent' ? '%' : ''}`;
};
/** As duas cores do gráfico, trocadas quando se confundem com o fundo do slide. */
export const chartInks = (a: string, b: string, paper: string): [string, string] => {
    if (!isHex(a) || !isHex(b) || !isHex(paper)) return [a, b];
    const clear = (c: string) => contrast(c, paper) >= 1.5, first = clear(a) ? a : clear(b) ? b : ensure(a, paper, 2);
    return [first, first === a && clear(b) ? b : ensure(first === a ? b : a, paper, 2)];
};
export const chartColors = (n: CanvasNode, count = 8): string[] => {
    if (n.chart?.colors?.length) return Array.from({ length: count }, (_, i) => n.chart!.colors![i % n.chart!.colors!.length]);
    const a = isHex(n.color) ? n.color : '#4f46e5', b = isHex(n.color2) ? n.color2! : mix(a, '#f59e0b', 0.75), set = [a, b, mix(a, b, 0.5), mix(a, '#ffffff', 0.45), mix(b, '#ffffff', 0.45), mix(a, '#111827', 0.35), mix(b, '#111827', 0.35), mix(a, '#94a3b8', 0.6)];
    return Array.from({ length: count }, (_, i) => set[i % set.length]);
};
interface Pen { text: (value: string, x: number, y: number, size: number, fill: string, extra?: string) => string; clip: (value: string, width: number, size: number, bold?: boolean) => string; width: (value: string, size: number, bold?: boolean) => number; num: (value: number) => number }
const nice = (max: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(1e-9, max))), k = max / p; return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * p; };
const PERSON = 'M12 2.500a3.200 3.200 0 1 0 0 6.400a3.200 3.200 0 1 0 0-6.400M7.200 10h9.600a1.800 1.800 0 0 1 1.800 1.800v5.200h-2.200v5h-8.800v-5h-2.200v-5.200a1.800 1.800 0 0 1 1.800-1.800z';

export const chartSvg = (n: CanvasNode, { text, clip, width, num }: Pen): string => {
    const chart = n.chart;
    if (!chart) return '';
    const ink = n.textColor || '#1f2433', dim = mix(ink, readable(ink) === '#ffffff' ? '#ffffff' : '#000000', 0.4), size = n.fontSize || Math.max(11, Math.min(22, n.h / 19)), items = chart.items.slice(0, 40), many = isMany(chart.type), count = many ? Math.max(1, ...items.map(i => i.values?.length || 1)) : 1;
    const values = (i: NodeChart['items'][number]) => (many ? Array.from({ length: count }, (_, k) => Number(i.values?.[k] ?? (k ? 0 : i.value)) || 0) : [Number(i.value) || 0]), show = (v: number, short = true) => formatValue(v, chart.format, short), out: string[] = [], pad = size * 0.4;
    let top = pad;
    if (chart.title) { out.push(text(clip(chart.title, n.w - pad * 2, size * 1.2, true), pad, size * 1.3, size * 1.2, ink, 'font-weight="700"')); top = size * 2.1; }
    if (!items.length) return out.join('') + text('Sem dados', pad, top + size * 2, size, dim);
    const colors = chartColors(n, Math.max(count, items.length, 2)), rect = (x: number, y: number, w: number, h: number, fill: string, r = 0) => `<rect x="${num(x)}" y="${num(y)}" width="${num(Math.max(0, w))}" height="${num(Math.max(0, h))}" fill="${fill}"${r ? ` rx="${num(Math.min(r, w / 2, h / 2))}"` : ''}/>`;
    if (many && chart.type !== 'scatter' && chart.legend !== false) {
        let x = pad; const s = size * 0.85;
        Array.from({ length: count }, (_, k) => chart.series?.[k] || `Série ${k + 1}`).forEach((name, k) => { const label = clip(name, n.w / 2, s), w = width(label, s); if (x + w + s * 2 > n.w) return; out.push(rect(x, top + s * 0.15, s * 0.75, s * 0.75, colors[k], 3), text(label, x + s * 1.1, top + s * 0.85, s, dim)); x += w + s * 2.2; });
        top += size * 1.7;
    }
    const w = n.w - pad * 2, h = n.h - top - pad;
    if (['column', 'columnGroup', 'columnStack', 'line', 'lines', 'area', 'areaStack', 'dots'].includes(chart.type)) {
        const stacked = chart.type.endsWith('Stack'), all = items.map(values), peak = Math.max(1e-9, ...all.map(v => (stacked ? v.reduce((a, b) => a + Math.max(0, b), 0) : Math.max(...v)))), low = stacked ? 0 : Math.min(0, ...all.flat()), max = nice(peak), min = low < 0 ? -nice(-low) : 0, single = count === 1;
        const s = size * 0.85, left = single && chart.type === 'column' ? 0 : Math.max(width(show(max), s), width(show(min), s)) + s * 0.7, base = top + h - s * 1.7, area = base - top - s * 0.8, slot = (w - left) / items.length, X = (i: number) => pad + left + slot * (i + 0.5), Y = (v: number) => base - (area * (v - min)) / (max - min), zero = Y(0);
        if (chart.grid !== false && !(single && chart.type === 'column')) for (let k = 0; k <= 4; k++) { const v = min + ((max - min) * k) / 4; out.push(`<line x1="${num(pad + left)}" x2="${num(pad + w)}" y1="${num(Y(v))}" y2="${num(Y(v))}" stroke="${ink}" stroke-opacity="${v === 0 ? 0.35 : 0.12}"/>`, text(show(v), pad + left - s * 0.5, Y(v) + s * 0.35, s, dim, 'text-anchor="end"')); }
        else out.push(`<line x1="${num(pad)}" x2="${num(pad + w)}" y1="${num(zero)}" y2="${num(zero)}" stroke="${ink}" stroke-opacity=".3"/>`);
        const every = Math.max(1, Math.ceil((s * 2.6) / slot));
        items.forEach((item, i) => { if (!(i % every)) out.push(text(clip(item.label, slot * every * 0.94, s), X(i), base + s * 1.4, s, dim, 'text-anchor="middle"')); });
        if (chart.type.startsWith('column')) items.forEach((item, i) => {
            const v = all[i]; let up = 0;
            v.forEach((value, k) => {
                if (stacked) { out.push(rect(X(i) - slot * 0.32, Y(up + Math.max(0, value)), slot * 0.64, Y(up) - Y(up + Math.max(0, value)), colors[k], k === v.length - 1 ? 4 : 0)); up += Math.max(0, value); return; }
                const bar = (slot * 0.72) / count, x = X(i) - slot * 0.36 + bar * k, y = Math.min(Y(value), zero);
                out.push(rect(x + bar * 0.05, y, bar * 0.9, Math.max(1, Math.abs(zero - Y(value))), single && chart.vary ? colors[i] : colors[k], Math.min(8, bar * 0.16)));
                if (chart.labels !== false && (single || bar > s * 2)) out.push(text(clip(show(value), slot * (single ? 1 : 0.5), s, true), x + bar / 2, value < 0 ? Y(value) + s * 1.1 : y - s * 0.4, s, ink, 'text-anchor="middle" font-weight="700"'));
            });
        });
        else {
            const floor = items.map(() => 0);
            const layers = Array.from({ length: count }, (_, k) => { const lowLine = items.map((_, i) => floor[i]), line = items.map((_, i) => (stacked ? (floor[i] += Math.max(0, all[i][k])) : all[i][k])); return { k, line, lowLine }; });
            const path = (line: number[]) => line.map((v, i) => { if (!i) return `M${num(X(0))} ${num(Y(v))}`; const mx = (X(i - 1) + X(i)) / 2; return `C${num(mx)} ${num(Y(line[i - 1]))} ${num(mx)} ${num(Y(v))} ${num(X(i))} ${num(Y(v))}`; }).join('');
            (chart.type === 'areaStack' ? layers : [...layers].reverse()).forEach(({ k, line, lowLine }) => {
                if (chart.type.startsWith('area')) { const back = [...lowLine].reverse(), start = items.length - 1; out.push(`<path d="${path(line)}L${num(X(start))} ${num(Y(stacked ? back[0] : 0))}${stacked ? back.slice(1).map((v, j) => { const i = start - 1 - j, mx = (X(i + 1) + X(i)) / 2; return `C${num(mx)} ${num(Y(back[j]))} ${num(mx)} ${num(Y(v))} ${num(X(i))} ${num(Y(v))}`; }).join('') : `L${num(X(0))} ${num(zero)}`}Z" fill="${colors[k]}" fill-opacity="${stacked ? 0.88 : 0.28}"/>`); }
                if (chart.type !== 'dots' && !stacked) out.push(`<path d="${path(line)}" fill="none" stroke="${colors[k]}" stroke-width="${num(size / 5)}" stroke-linecap="round"/>`);
                if (!chart.type.startsWith('area')) line.forEach((v, i) => out.push(`<circle cx="${num(X(i))}" cy="${num(Y(v))}" r="${num(size / (chart.type === 'dots' ? 2.4 : 3.4))}" fill="${colors[k]}"/>`));
                if (single && chart.labels !== false && slot > s * 2.4) line.forEach((v, i) => out.push(text(clip(show(v), slot, s, true), X(i), Y(v) - s * 0.8, s, ink, 'text-anchor="middle" font-weight="700"')));
            });
        }
    } else if (chart.type === 'bar' || chart.type === 'barStack') {
        const all = items.map(values), max = Math.max(1e-9, ...all.map(v => v.reduce((a, b) => a + Math.max(0, b), 0))), row = h / items.length, s = Math.min(size, row * 0.5), left = Math.min(w * 0.38, Math.max(...items.map(i => width(i.label, s))) + s), right = Math.max(...all.map(v => width(show(v.reduce((a, b) => a + b, 0)), s, true))) + s * 0.6, track = w - left - right;
        items.forEach((item, i) => { const y = top + i * row, bar = Math.min(row * 0.66, 60), sum = all[i].reduce((a, b) => a + b, 0); let x = pad + left; out.push(text(clip(item.label, left - s * 0.6, s), pad, y + row / 2 + s * 0.35, s, ink)); all[i].forEach((v, k) => { const len = (track * Math.max(0, v)) / max; out.push(rect(x, y + (row - bar) / 2, Math.max(1, len), bar, chart.vary ? colors[i] : colors[k], count === 1 ? bar * 0.16 : 0)); x += len; }); out.push(text(show(sum), x + s * 0.5, y + row / 2 + s * 0.35, s, ink, 'font-weight="700"')); });
    } else if (['pie', 'donut', 'half'].includes(chart.type)) {
        const shown = items.length > 8 ? [...items.slice(0, 7), { label: 'Outros', value: items.slice(7).reduce((sum, i) => sum + (Number(i.value) || 0), 0) }] : items, total = shown.reduce((sum, i) => sum + Math.max(0, Number(i.value) || 0), 0) || 1, half = chart.type === 'half', r = Math.min(half ? h * 0.92 : h / 2, w * (chart.legend === false ? 0.5 : 0.24)), cx = chart.legend === false ? n.w / 2 : pad + r, cy = half ? top + h * 0.5 + r / 2 : top + h / 2, inner = chart.type === 'pie' ? 0 : r * 0.6, span = half ? Math.PI : Math.PI * 2;
        let a = half ? -Math.PI : -Math.PI / 2;
        shown.forEach((item, i) => {
            const part = Math.max(0, Number(item.value) || 0) / total, b = a + span * Math.min(part, 0.99999), p = (angle: number, radius: number) => `${num(cx + radius * Math.cos(angle))} ${num(cy + radius * Math.sin(angle))}`, large = b - a > Math.PI ? 1 : 0;
            if (part > 0) out.push(`<path d="M${p(a, r)}A${num(r)} ${num(r)} 0 ${large} 1 ${p(b, r)}${inner ? `L${p(b, inner)}A${num(inner)} ${num(inner)} 0 ${large} 0 ${p(a, inner)}Z` : `L${num(cx)} ${num(cy)}Z`}" fill="${colors[i]}" stroke="#ffffff" stroke-opacity=".85" stroke-width="${part < 1 ? 1.5 : 0}"/>`);
            if (part > 0.07 && chart.labels !== false) { const mid = (a + b) / 2, at = inner ? (r + inner) / 2 : r * 0.66, s = Math.min(size * 0.85, r * 0.17); out.push(text(`${Math.round(part * 100)}%`, cx + at * Math.cos(mid), cy + at * Math.sin(mid) + s * 0.35, s, readable(colors[i]), 'text-anchor="middle" font-weight="700"')); }
            a = b;
        });
        if (inner) out.push(text(clip(show(total), inner * 1.7, Math.min(size * 1.4, inner * 0.4), true), cx, half ? cy - inner * 0.1 : cy + size * 0.4, Math.min(size * 1.4, inner * 0.4), ink, 'text-anchor="middle" font-weight="700"'));
        if (chart.legend !== false) { const row = Math.min(size * 1.9, h / shown.length), s = Math.min(size, row * 0.62), x = cx + r + size * 1.4, start = top + h / 2 - (row * shown.length) / 2; shown.forEach((item, i) => { const y = start + row * (i + 0.5), tag = show(Number(item.value) || 0), tw = width(tag, s, true); out.push(rect(x, y - s * 0.4, s * 0.8, s * 0.8, colors[i], 3), text(clip(item.label, Math.max(20, n.w - pad - x - s * 2 - tw), s), x + s * 1.3, y + s * 0.35, s, ink), text(tag, n.w - pad, y + s * 0.35, s, ink, 'text-anchor="end" font-weight="700"')); }); }
    } else if (chart.type === 'scatter') {
        const pts = items.map(item => ({ label: item.label, x: values(item)[0], y: values(item)[1] ?? 0 })), mx = nice(Math.max(1e-9, ...pts.map(p => p.x))), my = nice(Math.max(1e-9, ...pts.map(p => p.y))), s = size * 0.8, left = width(show(my), s) + s * 0.8, base = top + h - s * 3, X = (v: number) => pad + left + ((w - left - s) * v) / mx, Y = (v: number) => base - ((base - top - s) * v) / my;
        for (let k = 0; k <= 4; k++) out.push(`<line x1="${num(pad + left)}" x2="${num(pad + w)}" y1="${num(Y((my * k) / 4))}" y2="${num(Y((my * k) / 4))}" stroke="${ink}" stroke-opacity=".12"/>`, text(show((my * k) / 4), pad + left - s * 0.5, Y((my * k) / 4) + s * 0.35, s, dim, 'text-anchor="end"'), text(show((mx * k) / 4), X((mx * k) / 4), base + s * 1.4, s, dim, 'text-anchor="middle"'));
        out.push(text(clip(`${chart.series?.[0] || 'X'} × ${chart.series?.[1] || 'Y'}`, w, s), pad + left + (w - left) / 2, base + s * 2.7, s, dim, 'text-anchor="middle"'));
        pts.forEach((p, i) => out.push(`<circle cx="${num(X(p.x))}" cy="${num(Y(p.y))}" r="${num(size * 0.42)}" fill="${colors[chart.vary ? i : 0]}" fill-opacity=".8"/>`, chart.labels !== false ? text(clip(p.label, w * 0.2, s), X(p.x), Y(p.y) - size * 0.7, s, ink, 'text-anchor="middle"') : ''));
    } else if (chart.type === 'radar') {
        const s = size * 0.85, r = Math.min(h / 2 - s * 1.5, w / 2 - s * 4), cx = n.w / 2, cy = top + h / 2, max = nice(Math.max(1e-9, ...items.flatMap(values))), at = (i: number, k: number) => { const a = -Math.PI / 2 + (Math.PI * 2 * i) / items.length; return [cx + r * k * Math.cos(a), cy + r * k * Math.sin(a)]; };
        [0.25, 0.5, 0.75, 1].forEach(k => out.push(`<polygon points="${items.map((_, i) => at(i, k).map(num).join(',')).join(' ')}" fill="none" stroke="${ink}" stroke-opacity=".16"/>`));
        items.forEach((item, i) => { const [x, y] = at(i, 1.12); out.push(text(clip(item.label, w / 2 - r + s * 3, s), x, y + s * 0.35, s, dim, `text-anchor="${Math.abs(x - cx) < r * 0.2 ? 'middle' : x > cx ? 'start' : 'end'}"`)); });
        Array.from({ length: count }, (_, k) => out.push(`<polygon points="${items.map((item, i) => at(i, Math.max(0, values(item)[k]) / max).map(num).join(',')).join(' ')}" fill="${colors[k]}" fill-opacity=".22" stroke="${colors[k]}" stroke-width="${num(size / 6)}" stroke-linejoin="round"/>`));
    } else if (chart.type === 'funnel') {
        const max = Math.max(1e-9, ...items.map(i => Number(i.value) || 0)), row = h / items.length, s = Math.min(size, row * 0.34), W = (v: number) => Math.max(w * 0.16, (w * v) / max);
        items.forEach((item, i) => { const a = W(Number(item.value) || 0), b = W(Number(items[i + 1]?.value ?? item.value * 0.8) || 0), y = top + i * row, c = n.w / 2, fill = colors[chart.vary ? i : 0], shade = chart.vary ? fill : mix(fill, '#ffffff', Math.min(0.55, i * 0.13)); out.push(`<path d="M${num(c - a / 2)} ${num(y)}L${num(c + a / 2)} ${num(y)}L${num(c + b / 2)} ${num(y + row - 4)}L${num(c - b / 2)} ${num(y + row - 4)}Z" fill="${shade}"/>`, text(clip(item.label, Math.max(b, w * 0.3), s), c, y + row / 2 - s * 0.2, s, readable(shade), 'text-anchor="middle"'), text(show(Number(item.value) || 0), c, y + row / 2 + s * 1, s, readable(shade), 'text-anchor="middle" font-weight="700"')); });
    } else if (chart.type === 'progress') {
        const row = h / items.length, s = Math.min(size, row * 0.34), bar = Math.min(row * 0.3, 26);
        items.forEach((item, i) => { const v = Math.max(0, Math.min(100, Number(item.value) || 0)), y = top + i * row + (row - bar - s * 1.5) / 2; out.push(text(clip(item.label, w * 0.8, s), pad, y + s, s, ink), text(`${v.toLocaleString('pt-BR')}%`, pad + w, y + s, s, ink, 'text-anchor="end" font-weight="700"'), rect(pad, y + s * 1.5, w, bar, mix(colors[0], '#ffffff', 0.82), bar / 2), rect(pad, y + s * 1.5, Math.max(bar, (w * v) / 100), bar, colors[chart.vary ? i : 0], bar / 2)); });
    } else if (chart.type === 'people') {
        const v = Number(items[0].value) || 0, all = Math.max(10, Math.ceil(v)), per = all > 10 ? Math.ceil(Math.sqrt(all * (w / h) * 1.6)) : 10, rows = Math.ceil(all / per), cell = Math.min(w / per, (h - size * 2) / rows / 1.05), x0 = (n.w - cell * per) / 2;
        Array.from({ length: Math.min(all, 100) }, (_, i) => out.push(`<path transform="translate(${num(x0 + (i % per) * cell)} ${num(top + Math.floor(i / per) * cell * 1.05)}) scale(${num(cell / 24)})" d="${PERSON}" fill="${i < Math.round(v) ? colors[0] : mix(colors[0], '#ffffff', 0.75)}"/>`));
        out.push(text(clip(items[0].label, w, size), n.w / 2, Math.min(n.h - size * 0.4, top + rows * cell * 1.05 + size * 1.3), size, ink, 'text-anchor="middle"'));
    } else if (chart.type === 'kpi') {
        const cols = Math.min(4, items.length), rows = Math.ceil(items.length / cols), cw = w / cols, ch = h / rows;
        items.forEach((item, i) => { const value = show(Number(item.value) || 0, false); let s = Math.min(ch * 0.46, 160); while (s > 10 && width(value, s, true) > cw * 0.94) s *= 0.92; const x = pad + cw * (i % cols + 0.5), y = top + ch * (Math.floor(i / cols) + 0.5); out.push(text(value, x, y + s * 0.1, s, colors[chart.vary ? i : 0], 'text-anchor="middle" font-weight="700"'), text(clip(item.label, cw * 0.94, Math.min(size * 1.1, s * 0.4)), x, y + s * 0.1 + Math.min(size * 1.1, s * 0.4) * 1.7, Math.min(size * 1.1, s * 0.4), dim, 'text-anchor="middle"')); });
    }
    return out.join('');
};
