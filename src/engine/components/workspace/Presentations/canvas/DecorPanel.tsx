/** Decorações de página no painel Elementos: um clique encosta a peça no canto certo, à frente de tudo. */
import React, { memo, useMemo, useState } from 'react';
import { Shuffle } from 'lucide-react';
import { DECOR, DECOR_GROUPS, decorNodes, findDecor, TONES, type Decor, type DecorGroup, type DecorTone } from './decor';
import { sceneSvg } from './draw';
import { pageSizeOf } from './formats';
import { useEditor } from './Panels';
import type { DeckStyle } from './types';

const Card: React.FC<{ item: Decor; w: number; h: number; style: DeckStyle; seed: number; tone: DecorTone; onPick: (item: Decor) => void }> = memo(({ item, w, h, style, seed, tone, onPick }) => {
    const markup = useMemo(() => sceneSvg({ nodes: decorNodes(item, { x: 0, y: 0, w, h }, style, { seed, tone }), edges: [] }, { x: 0, y: 0, w, h }, { scope: `dc-${item.id}` }), [item, w, h, style, seed, tone]);
    return <button type="button" title={`${item.label}: incluir na página`} onClick={() => onPick(item)}><span className="lz-thumb" style={{ aspectRatio: `${w} / ${h}`, background: style.bg }} dangerouslySetInnerHTML={{ __html: markup }} /><small>{item.label}</small></button>;
});
export const DecorPanel: React.FC<{ term?: string; /** Só uma amostra, com o caminho para a lista inteira. */ onMore?: () => void }> = ({ term = '', onMore }) => {
    const ed = useEditor(), [seed, setSeed] = useState(1), [tone, setTone] = useState<DecorTone>('ab'), [behind, setBehind] = useState(false), { w, h } = pageSizeOf(ed.data.nodes), list = term ? findDecor(term) : onMore ? DECOR.slice(0, 4) : DECOR;
    const pick = (item: Decor) => { const f = ed.frame; if (f) ed.place(decorNodes(item, { x: f.x, y: f.y, w: f.w, h: f.h }, ed.style, { seed, tone }), behind); else ed.insert(decorNodes(item, { x: 0, y: 0, w, h }, ed.style, { seed, tone })); };
    const cards = (items: Decor[]) => <div className="lz-cards">{items.map(item => <Card key={item.id} item={item} w={w} h={h} style={ed.style} seed={seed} tone={tone} onPick={pick} />)}</div>;
    if (!list.length) return null;
    if (onMore || term) return <><div className="row"><p className="section-label grow">Decoração de página</p>{onMore && <button type="button" className="btn ghost xs" onClick={onMore}>Ver todas</button>}</div>{cards(list)}</>;
    return <><div className="row"><button type="button" className="btn ghost sm grow" onClick={() => setSeed(seed + 1)}><Shuffle size={14} />Outros desenhos</button><select className="input grow" aria-label="Cor principal da decoração" value={tone} onChange={e => setTone(e.target.value as DecorTone)}>{TONES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></div>
        <label className="check"><input type="checkbox" checked={behind} onChange={e => setBehind(e.target.checked)} />Colocar atrás dos textos</label><p className="muted small">Nas cores da apresentação. Se você trocar o estilo, a decoração acompanha. Com a peça selecionada, use Opacidade para suavizar e Posição para mudar a ordem.</p>
        {(Object.keys(DECOR_GROUPS) as DecorGroup[]).map(group => <React.Fragment key={group}><p className="section-label">{DECOR_GROUPS[group]}</p>{cards(list.filter(item => item.group === group))}</React.Fragment>)}</>;
};
