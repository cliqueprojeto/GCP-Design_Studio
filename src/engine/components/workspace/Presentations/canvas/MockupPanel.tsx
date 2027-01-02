/** Mockups: a arte escolhida aparece em todos os produtos antes de incluir. Kits prontos entram em um slide novo. */
import React, { useEffect, useMemo, useState } from 'react';
import { Check, ImageUp, Loader2, Palette, Presentation, Search, X } from 'lucide-react';
import { logoFor } from './brand';
import { nodeSvg } from './draw';
import { framesOf } from './geometry';
import { canvasFile } from './images';
import { KITS, MOCKUPS, MOCKUP_GROUPS, MAX_PRINTS, mockupOf, paperOf, type Mockup, type PrintMode } from './mockups';
import { kitScene, productNode, type ArtSize } from './products';
import { loadSize as sizeOf, PRINT_MODES, PrintControls } from './PrintTools';
import { useEditor } from './Panels';
import { isDark, isHex } from './palette';
import { ColorButton } from './Toolbar';
import { uid, type CanvasNode } from './types';
import { pickFile, useCanvasHost } from './ui';

interface Art { id: string; src: string; nw?: number; nh?: number; /** Logomarca da marca: troca de versão conforme a cor do produto. */ brand?: boolean }
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const KRAFT = '#c9a27a';

export const MockupPanel: React.FC<{ sel: Set<string> }> = ({ sel }) => {
    const ed = useEditor(), host = useCanvasHost(), style = ed.style, [group, setGroup] = useState<string>(''), [q, setQ] = useState(''), [tint, setTint] = useState<string>(''), [busy, setBusy] = useState(''), [sent, setSent] = useState<Art[]>([]), [swap, setSwap] = useState(false), [sizes, setSizes] = useState<Record<string, { nw: number; nh: number }>>({});
    const kit = ed.team.brands.find(b => b.id === ed.team.brandId) || ed.team.brands[0], picked = ed.data.nodes.filter(n => sel.has(n.id) && n.kind === 'image' && !n.locked), chosen = picked.length === 1 && mockupOf(picked[0].img?.frame) ? picked[0] : null, photo = picked.find(n => n.src && !mockupOf(n.img?.frame));
    const arts = useMemo<Art[]>(() => [...(photo ? [{ id: 'sel', src: photo.src!, nw: photo.img?.nw, nh: photo.img?.nh }] : []), ...sent, ...(kit?.logos.length ? [{ id: 'brand', src: kit.logos[0], brand: true }] : []), ...[...(kit?.graphics || []), ...(kit?.images || [])].slice(0, 6).map(src => ({ id: src, src })), ...[...new Set(ed.data.nodes.filter(n => n.kind === 'image' && n.src).map(n => n.src!))].filter(src => src !== photo?.src && !kit?.logos.includes(src) && !sent.some(a => a.src === src)).slice(0, 8).map(src => ({ id: src, src }))], [photo, sent, kit, ed.data.nodes]);
    const [want, setWant] = useState<string[] | null>(null), [several, setSeveral] = useState(false), [how, setHow] = useState<PrintMode | ''>(''), [finish, setFinish] = useState<'flat' | undefined>(), found = want?.map(id => arts.find(a => a.id === id)).filter((a): a is Art => Boolean(a)) || [], now: Art[] = want?.length === 0 ? [] : found.length ? found : arts.slice(0, 1), nowKey = now.map(a => a.id + a.src).join('|');
    const toggle = (id: string) => setWant(list => { if (!several) return [id]; const on = list ?? now.map(a => a.id); return on.includes(id) ? on.filter(x => x !== id) : [...on, id].slice(-MAX_PRINTS); }), fresh = (id: string) => setWant(list => (several ? [...(list ?? now.map(a => a.id)), id].slice(-MAX_PRINTS) : [id]));
    useEffect(() => { if (photo) setWant(['sel']); }, [photo?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    const sources = now.flatMap(a => (a.brand && kit ? kit.logos : [a.src]));
    useEffect(() => { let alive = true; sources.filter(src => !sizes[src]).forEach(src => void sizeOf(src).then(size => { if (alive) setSizes(all => ({ ...all, [src]: size })); })); return () => { alive = false; }; }, [sources.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
    const artsFor = (color: string, list = now): ArtSize[] => list.map(a => { const src = a.brand && kit ? logoFor(kit, color) || a.src : a.src; return { src, ...(sizes[src] || { nw: a.nw, nh: a.nh }) }; });
    const surface = (m: Mockup, color: string) => paperOf(m.id, color), colorOf = (m: Mockup) => tint || m.tint;
    const term = fold(q.trim()), list = MOCKUPS.filter(m => (!group || m.group === group) && (!term || fold(`${m.label} ${m.group} ${m.words || ''}`).includes(term)));
    const previews = useMemo(() => new Map(MOCKUPS.map(m => { const k = 120 / Math.max(m.w, m.h), color = colorOf(m), n = productNode(m, color, artsFor(surface(m, color)), how, finish, m.h * k); return [m.id, { w: n.w, h: n.h, svg: nodeSvg({ ...n, id: m.id }, { scope: `mk${m.id}` }) }]; })), [nowKey, tint, sizes, kit, how, finish]); // eslint-disable-line react-hooks/exhaustive-deps
    const scene = (k: (typeof KITS)[number], w: number, h: number, name = ''): CanvasNode[] => kitScene(k, w, h, style, (color, i) => artsFor(color, now.length > 1 ? [now[i % now.length]] : now), { name, how, finish });
    const kits = useMemo(() => KITS.map(k => { const [frame, ...rest] = scene(k, 320, 180); return { ...k, color: frame.color, svg: rest.map((n, i) => `<g transform="translate(${n.x} ${n.y}) rotate(${n.rot || 0} ${n.w / 2} ${n.h / 2})">${nodeSvg({ ...n, id: `${k.id}${i}` }, { scope: `kt${k.id}${i}` })}</g>`).join('') }; }), [nowKey, sizes, kit, style.accent, style.accent2, how, finish]); // eslint-disable-line react-hooks/exhaustive-deps
    const use = (m: Mockup) => {
        const color = colorOf(m);
        if (chosen && swap) { ed.change(d => ({ ...d, nodes: d.nodes.map(n => { if (n.id !== chosen.id) return n; const w = (m.w * n.h) / m.h, had = mockupOf(n.img?.frame), own = !tint && n.img?.frameColor !== had?.tint ? n.img?.frameColor : color; return { ...n, x: n.x + (n.w - w) / 2, w, img: { ...n.img, frame: m.id, frameColor: own } }; }) })); return; }
        ed.insert([productNode(m, color, artsFor(surface(m, color)), how, finish, Math.min(m.h, 430))]);
    };
    const addKit = (k: (typeof KITS)[number]) => { const f = ed.frame || framesOf(ed.data.nodes)[0]; ed.addPages(scene(k, f?.w || 1280, f?.h || 720, k.label)); host.toast('success', 'Kit incluído em um slide novo', 'Cada produto pode ser mudado separadamente.'); };
    const send = async () => { const file = await pickFile('image/*'); if (!file) return; setBusy('file'); try { const src = await host.upload(file); if (src) { const art = { id: uid('a'), src, ...(await sizeOf(src)) }; setSent(list => [art, ...list]); fresh(art.id); } } finally { setBusy(''); } };
    const slide = async () => {
        if (!ed.frame) return; setBusy('slide');
        try { const { slideCanvas } = await import('./exporters'), canvas = await slideCanvas(ed.data, ed.frame, 1400), src = await host.upload(await canvasFile(canvas, 'slide.png')); if (src) { const art = { id: uid('a'), src, nw: canvas.width, nh: canvas.height }; setSent(list => [art, ...list]); fresh(art.id); } } catch (error) { console.error('[Apresentações] mockup', error); host.toast('error', 'Não foi possível usar o slide', 'Tente de novo em instantes.'); } finally { setBusy(''); }
    };
    const swatches = [...new Set(['#ffffff', '#1b1f29', ...(kit?.colors || []).slice(0, 3), style.accent, style.accent2, KRAFT].filter(isHex).map(c => c.toLowerCase()))].slice(0, 8);
    return <div className="lzmk">
        {chosen && <section className="lzmk-now"><b>{mockupOf(chosen.img?.frame)!.label}</b><PrintControls key={chosen.id} node={chosen} /><label className="check"><input type="checkbox" checked={swap} onChange={e => setSwap(e.target.checked)} />Trocar este produto ao clicar em outro</label></section>}
        <div className="lzmk-head"><p className="section-label">{chosen ? 'Imagens para novos produtos' : 'Suas imagens'}</p><label className="check"><input type="checkbox" checked={several} onChange={e => { setSeveral(e.target.checked); if (!e.target.checked) setWant(list => list && list.slice(0, 1)); }} />Usar várias</label></div>
        {several && <p className="muted small">Marque as imagens. Elas dividem a estampa do produto; nos kits, cada produto recebe uma.</p>}
        <div className="lzmk-arts"><button type="button" className="lzmk-add" disabled={Boolean(busy)} onClick={() => void send()}>{busy === 'file' ? <Loader2 size={17} className="animate-spin" /> : <ImageUp size={17} />}<small>Enviar</small></button><button type="button" className="lzmk-add" disabled={Boolean(busy) || !ed.frame} title="Usar o slide aberto como arte" onClick={() => void slide()}>{busy === 'slide' ? <Loader2 size={17} className="animate-spin" /> : <Presentation size={17} />}<small>Este slide</small></button>
            {arts.map(a => <button key={a.id} type="button" className={now.includes(a) ? 'on' : ''} aria-pressed={now.includes(a)} aria-label={a.brand ? `Logomarca de ${kit?.name}` : 'Usar esta imagem'} title={a.brand ? `Logomarca de ${kit?.name}: a versão muda conforme a cor do produto` : undefined} onClick={() => toggle(a.id)}><img src={a.src} alt="" loading="lazy" />{now.includes(a) && <i>{now.length > 1 ? now.indexOf(a) + 1 : <Check size={11} />}</i>}</button>)}{arts.length > 0 && <button type="button" className={`lzmk-add${now.length ? '' : ' on'}`} onClick={() => setWant([])}><X size={17} /><small>Sem imagem</small></button>}</div>
        <p className="section-label">Como aplicar</p>
        <div className="seg sm lzmk-seg" role="group" aria-label="Como aplicar as imagens">{([['', 'Sugerido', 'O melhor jeito para cada produto'], ...PRINT_MODES] as const).map(([id, label, hint]) => <button key={label} type="button" className={how === id ? 'on' : ''} aria-pressed={how === id} title={hint} onClick={() => setHow(id)}>{label}</button>)}</div>
        <div className="seg sm lzmk-seg" role="group" aria-label="Acabamento">{([[undefined, 'Realista'], ['flat', 'Ilustrado']] as const).map(([id, label]) => <button key={label} type="button" className={finish === id ? 'on' : ''} aria-pressed={finish === id} onClick={() => setFinish(id)}>{label}</button>)}</div>
        <p className="section-label">Cor do produto</p>
        <div className="lzmk-tints"><button type="button" className={!tint ? 'on' : ''} aria-pressed={!tint} onClick={() => setTint('')}>Original</button>{swatches.map(c => <button key={c} type="button" className={`dot${tint === c ? ' on' : ''}`} style={{ background: c, color: isDark(c) ? '#fff' : '#111827' }} aria-label={`Cor ${c}`} aria-pressed={tint === c} onClick={() => setTint(c)}>{tint === c && <Check size={13} />}</button>)}<ColorButton icon={Palette} label="Outra cor para o produto" value={tint || '#ffffff'} style={style} brand={kit?.colors} onPick={c => isHex(c) && setTint(c)} /></div>
        <p className="section-label">Kits prontos</p>
        <div className="lz-cards">{kits.map(k => <button key={k.id} type="button" title="Incluir em um slide novo" onClick={() => addKit(k)}><span className="lz-prev"><svg viewBox="0 0 320 180" style={{ background: k.color }} dangerouslySetInnerHTML={{ __html: k.svg }} /></span><small>{k.label}</small></button>)}</div>
        <label className="lz-search"><Search size={15} /><input className="input" value={q} placeholder="Camiseta, caneca, cartaz" aria-label="Buscar produto" onChange={e => setQ(e.target.value)} /></label>
        <div className="lza-pills" role="group" aria-label="Tipo de produto">{['', ...MOCKUP_GROUPS].map(g => <button key={g} type="button" className={group === g ? 'on' : ''} aria-pressed={group === g} onClick={() => setGroup(g)}>{g || 'Todos'}</button>)}</div>
        {(group ? [group] : MOCKUP_GROUPS).map(g => { const items = list.filter(m => m.group === g); return items.length > 0 && <React.Fragment key={g}>{!group && <p className="section-label">{g}</p>}<div className="lz-cards lzp-frames">{items.map(m => { const p = previews.get(m.id)!; return <button key={m.id} type="button" onClick={() => use(m)}><span className="lz-prev"><svg viewBox={`${p.w / 2 - 66} ${p.h / 2 - 66} 132 132`} dangerouslySetInnerHTML={{ __html: p.svg }} /></span><small>{m.label}</small></button>; })}</div></React.Fragment>; })}
        {!list.length && <p className="muted small">Nenhum produto com esse nome.</p>}
    </div>;
};
