/** Escolha do gráfico pela miniatura, com os números de verdade, e opções de estilo. */
import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { castChart, CHARTS, chartColors, chartInks } from './chart';
import { nodeSvg } from './draw';
import { mix } from './palette';
import { chartColumns, chartOfType, numericColumn, type CellRange } from './table';
import type { CanvasNode, ChartType, NodeChart } from './types';
import { Modal, PopButton } from './ui';

const GROUPS = [...new Set(CHARTS.map(c => c.group))];
interface Look { color: string; color2?: string; ink?: string; paper?: string }
const sketch = (id: string, chart: NodeChart, look: Look, w = 260, h = 170, fontSize: number | undefined = 13) => nodeSvg({ id, kind: 'chart', x: 0, y: 0, w, h, color: look.color, color2: look.color2, textColor: look.ink || '#1f2433', fontSize, chart }, { scope: `cg${id}` });
/** Miniaturas de todos os tipos, por grupo. A grade se ajusta à largura que tiver. */
export const ChartTypes: React.FC<{ make: (type: ChartType) => { chart: NodeChart; problem?: string }; value?: ChartType; look: Look; onPick: (type: ChartType) => void }> = ({ make, value, look, onPick }) => {
    const list = useMemo(() => CHARTS.map(c => { const { chart, problem } = make(c.id); return { ...c, problem, svg: sketch(c.id, { ...chart, legend: false, title: '', items: chart.items.slice(0, 6) }, look) }; }), [make, look.color, look.color2, look.ink]);
    return <div className="lzg-types" role="radiogroup" aria-label="Tipo de gráfico">{GROUPS.map(group => <section key={group}><p className="section-label">{group}</p><div className="lzg-grid">{list.filter(c => c.group === group).map(c => <button key={c.id} type="button" role="radio" aria-checked={value === c.id} disabled={Boolean(c.problem)} title={c.problem || c.label} className={value === c.id ? 'on' : ''} onClick={() => onPick(c.id)}>
        <span className="lz-prev" style={{ background: look.paper || '#fff' }}><svg viewBox="0 0 260 170" aria-hidden="true" dangerouslySetInnerHTML={{ __html: c.svg }} /></span><small>{c.label}</small>{c.problem && <em>{c.problem}</em>}</button>)}</div></section>)}</div>;
};
/** Botão que troca o tipo de um gráfico já criado. */
export const ChartTypeButton: React.FC<{ chart: NodeChart; look: Look; onPick: (type: ChartType) => void }> = ({ chart, look, onPick }) => {
    const make = useMemo(() => (type: ChartType) => ({ chart: castChart(chart, type) }), [chart]);
    return <PopButton label="Tipo de gráfico" className="tb wide" content={close => <div className="pad lzg-pop"><ChartTypes make={make} value={chart.type} look={look} onPick={type => { close(); onPick(type); }} /></div>}><span>{CHARTS.find(c => c.id === chart.type)?.label}</span><ChevronDown size={13} /></PopButton>;
};

const palettes = (a: string, b: string): { id: string; label: string; colors?: string[] }[] => [
    { id: 'theme', label: 'Cores do slide' },
    { id: 'tones', label: 'Tons de uma cor', colors: [a, mix(a, '#ffffff', 0.3), mix(a, '#111827', 0.3), mix(a, '#ffffff', 0.55), mix(a, '#111827', 0.5), mix(a, '#ffffff', 0.72)] },
    { id: 'mixed', label: 'Entre duas cores', colors: [0, 0.2, 0.4, 0.6, 0.8, 1].map(k => mix(a, b, k)) },
    { id: 'vivid', label: 'Vivas', colors: ['#2563eb', '#f97316', '#16a34a', '#db2777', '#eab308', '#7c3aed'] },
    { id: 'soft', label: 'Suaves', colors: ['#7aa5d8', '#f0b27a', '#8cc6a4', '#d99ab7', '#e3cd7c', '#a99bd6'] },
    { id: 'focus', label: 'Destacar o primeiro', colors: [a, ...Array.from({ length: 7 }, () => '#b6bccb')] },
];
export const ChartGallery: React.FC<{ node: CanvasNode; range: CellRange | null; color2: string; paper: string; onClose: () => void; onCreate: (chart: NodeChart) => void }> = ({ node, range, color2: second, paper, onClose, onCreate }) => {
    const [color, color2] = chartInks(node.color, second, paper);
    const t = node.table!, [start] = useState(() => chartColumns(t, range)), [by, setBy] = useState(start.by), [values, setValues] = useState(start.values), [type, setType] = useState<ChartType>(start.values.length > 1 ? 'columnGroup' : 'column');
    const [title, setTitle] = useState<string | null>(null), [tint, setTint] = useState('theme'), [flags, setFlags] = useState<Pick<NodeChart, 'labels' | 'legend' | 'grid' | 'vary'>>({});
    const look = useMemo(() => ({ color, color2, ink: node.textColor, paper }), [color, node.textColor, color2, paper]), sets = useMemo(() => palettes(color, color2), [color, color2]), colors = sets.find(s => s.id === tint)?.colors;
    const make = useMemo(() => (id: ChartType) => { const made = chartOfType(node, id, by, values); return { ...made, chart: { ...made.chart, ...(colors ? { colors } : {}) } }; }, [node, by, values, colors]), current = make(type), chart: NodeChart = { ...current.chart, ...flags, title: title ?? current.chart.title, ...(['theme', 'tones'].includes(tint) ? {} : { vary: flags.vary ?? true }) };
    const label = (c: number) => (!t.noHead && t.columns[c].trim()) || `Coluna ${c + 1}`, flag = (key: keyof typeof flags, text: string, on: boolean) => <label className="check"><input type="checkbox" checked={on} onChange={e => setFlags({ ...flags, [key]: e.target.checked })} />{text}</label>;
    return <Modal open onClose={onClose} width={1040} className="lzg" title="Gerar gráfico da tabela" footer={<><span className="grow muted small">{current.problem ? `${current.problem}.` : 'O gráfico muda junto com a tabela.'}</span><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button type="button" className="btn primary" disabled={Boolean(current.problem)} onClick={() => { onCreate(chart); onClose(); }}>Criar gráfico</button></>}>
        <div className="lzg-box"><ChartTypes make={make} value={type} look={look} onPick={setType} />
            <div className="lzg-side"><svg className="lz-chartview" style={{ background: paper }} viewBox="0 0 420 270" role="img" aria-label="Prévia do gráfico" dangerouslySetInnerHTML={{ __html: sketch('big', chart, look, 420, 270, undefined) }} />
                <input className="input" aria-label="Título do gráfico" placeholder="Título do gráfico" value={title ?? current.chart.title} onChange={e => setTitle(e.target.value)} />
                <label className="lz-field">Nomes<select className="input" value={by} onChange={e => { const c = Number(e.target.value); setBy(c); setValues(values.filter(v => v !== c)); }}><option value={-1}>Número da linha</option>{t.columns.map((_, c) => <option key={c} value={c}>{label(c)}</option>)}</select></label>
                <div><p className="field-label">Valores</p><div className="lzg-cols">{t.columns.map((_, c) => (c === by || (!numericColumn(t, c) && !values.includes(c)) ? null : <button key={c} type="button" aria-pressed={values.includes(c)} className={values.includes(c) ? 'on' : ''} onClick={() => setValues(values.includes(c) ? values.filter(v => v !== c) : [...values, c].sort((a, b) => a - b).slice(0, 6))}>{label(c)}</button>))}{!t.columns.some((_, c) => numericColumn(t, c)) && <span className="muted small">Nenhuma coluna de números: o gráfico conta as linhas.</span>}</div></div>
                <div><p className="field-label">Cores</p><div className="lzg-tints">{sets.map(s => <button key={s.id} type="button" aria-pressed={tint === s.id} aria-label={s.label} title={s.label} className={tint === s.id ? 'on' : ''} onClick={() => setTint(s.id)}>{(s.colors || chartColors({ ...node, color, color2, chart: undefined }, 5)).slice(0, 5).map((c, i) => <i key={i} style={{ background: c }} />)}</button>)}</div></div>
                <div className="row wrap">{flag('labels', 'Valores', chart.labels !== false)}{flag('legend', 'Legenda', chart.legend !== false)}{flag('grid', 'Linhas de grade', chart.grid !== false)}{!chart.series && flag('vary', 'Uma cor por item', Boolean(chart.vary))}</div></div></div>
    </Modal>;
};
