/** Histórico de versões: linha do tempo, prévia dos slides, o que mudou e recuperação de tudo ou de um slide. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, CopyPlus, History, Loader2, RotateCcw, Save } from 'lucide-react';
import { prepareText } from './draw';
import { framesOf, slideItems, slideName } from './geometry';
import { Thumb } from './Thumb';
import type { CanvasData } from './types';
import { Modal } from './ui';
import { versionChanges } from './versionDiff';
import { listDeckVersions, readDeckVersion, REASON_LABEL, type DeckVersion } from './versions';

const NOW = 'agora';
const when = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', ...options });
const dayLabel = (iso: string) => { const day = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }), d = day(new Date(iso)); return d === day(new Date()) ? 'Hoje' : d === day(new Date(Date.now() - 86400_000)) ? 'Ontem' : when(iso, { day: '2-digit', month: 'long', year: 'numeric' }); };

export const VersionsDialog: React.FC<{ deckId: string; institutionId: string; ownerId?: string; data: CanvasData; onSave: (name: string) => Promise<boolean>; onRestore: (data: CanvasData) => Promise<void>; onSlide: (data: CanvasData, frameId: string) => void; onCopy: (data: CanvasData, label: string) => Promise<void>; onClose: () => void }> = ({ deckId, institutionId, ownerId, data, onSave, onRestore, onSlide, onCopy, onClose }) => {
    const [list, setList] = useState<DeckVersion[] | null>(null), [id, setId] = useState(NOW), [error, setError] = useState(''), [name, setName] = useState(''), [busy, setBusy] = useState(''), [asking, setAsking] = useState(false), [compare, setCompare] = useState(false), [slide, setSlide] = useState('');
    const loaded = useRef(new Map<string, CanvasData>()), [, setTick] = useState(0), alive = useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    const load = useCallback(() => listDeckVersions(deckId, institutionId, ownerId).then(items => { if (alive.current) { setList(items); setError(''); } }, cause => { console.error('[Apresentações] versões', cause); if (alive.current) { setList(items => items || []); setError('Não foi possível carregar o histórico.'); } }), [deckId, institutionId, ownerId]);
    useEffect(() => { void load(); }, [load]);
    const version = list?.find(item => item.id === id), shown = version ? loaded.current.get(id) : id === NOW ? data : undefined;
    useEffect(() => {
        setAsking(false); setCompare(false); setSlide('');
        if (id === NOW || loaded.current.has(id)) return;
        void readDeckVersion(deckId, id, ownerId).then(async found => { if (!found) throw new Error('sem conteúdo'); await prepareText(found.nodes); loaded.current.set(id, found); if (alive.current) setTick(v => v + 1); }).catch(cause => { console.error('[Apresentações] abrir versão', cause); if (alive.current) setError('Esta versão não pôde ser aberta.'); });
    }, [id, deckId, ownerId]);
    const view = compare ? data : shown, frames = useMemo(() => (view ? framesOf(view.nodes) : []), [view]), big = frames.find(f => f.id === slide), since = useMemo(() => (version && shown ? versionChanges(shown, data) : []), [version, shown, data]);
    const run = async (label: string, work: () => Promise<unknown>) => { setBusy(label); setError(''); try { await work(); } catch (cause) { console.error('[Apresentações] versões', cause); if (alive.current) setError('Não foi possível concluir. Nada foi alterado.'); } finally { if (alive.current) setBusy(''); } };
    const thumb = (f: typeof frames[number], key: string) => <Thumb nodes={slideItems(view!.nodes, f)} edges={view!.edges} frame={f} scope={`v${key}${f.id}`} />;
    let day = '';
    return <Modal open width={1080} className="lz-versions" title={<span className="lz-vtitle"><History size={18} />Histórico de versões</span>} onClose={onClose}>
        {error && <p className="lz-error" role="alert">{error}</p>}
        <div className="lz-vgrid">
            <aside className="lz-vlist" aria-label="Versões">
                <form className="lz-vsave" onSubmit={e => { e.preventDefault(); void run('save', async () => { if (!await onSave(name.trim())) throw new Error('grande demais'); setName(''); await load(); }); }}><input className="input" value={name} maxLength={80} placeholder="Nome (opcional)" aria-label="Nome da versão" onChange={e => setName(e.target.value)} /><button type="submit" className="btn primary sm" disabled={Boolean(busy)}>{busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}Guardar versão</button></form>
                <button type="button" className={`lz-vitem${id === NOW ? ' on' : ''}`} aria-current={id === NOW} onClick={() => setId(NOW)}><b>Agora</b><small>O que está na tela</small></button>
                {!list ? <p className="muted small pad"><Loader2 size={16} className="animate-spin" /></p> : !list.length ? <p className="muted small pad">Nenhuma versão ainda. O aplicativo guarda uma a cada 10 minutos de edição e ao sair.</p> : list.map(item => { const label = dayLabel(item.createdAt), head = label !== day; day = label; return <React.Fragment key={item.id}>{head && <p className="lz-vday">{label}</p>}<button type="button" className={`lz-vitem${id === item.id ? ' on' : ''}`} aria-current={id === item.id} onClick={() => setId(item.id)}><b>{item.name || when(item.createdAt, { hour: '2-digit', minute: '2-digit' })}</b><small>{item.name ? `${when(item.createdAt, { hour: '2-digit', minute: '2-digit' })} · ` : ''}{item.createdByName || 'Equipe'}{item.others?.length ? ` com ${item.others.join(', ')}` : ''}</small>{item.changes[0] && <small className="ellipsis">{item.changes[0]}{item.changes.length > 1 ? ` e mais ${item.changes.length - 1}` : ''}</small>}</button></React.Fragment>; })}
            </aside>
            <section className="lz-vview">
                {!shown ? <p className="muted pad" role="status"><Loader2 size={18} className="animate-spin" /> Abrindo a versão…</p> : <>
                    {version && <div className="lz-vbar"><span className="grow"><b>{version.name || when(version.createdAt, { dateStyle: 'short', timeStyle: 'short' })}</b><br /><small className="muted">{version.via || REASON_LABEL[version.reason]} · {version.slideCount} {version.slideCount === 1 ? 'slide' : 'slides'}</small></span>
                        <button type="button" className={`btn ghost sm${compare ? ' active' : ''}`} aria-pressed={compare} onClick={() => setCompare(!compare)} title="Alternar entre esta versão e a atual"><ArrowLeftRight size={15} />{compare ? 'Vendo a atual' : 'Ver a atual'}</button>
                        <button type="button" className="btn ghost sm" disabled={Boolean(busy)} onClick={() => void run('copy', () => onCopy(shown, version.name || when(version.createdAt, { dateStyle: 'short' })))}>{busy === 'copy' ? <Loader2 size={15} className="animate-spin" /> : <CopyPlus size={15} />}Abrir como cópia</button>
                        {!asking && <button type="button" className="btn primary sm" disabled={Boolean(busy)} onClick={() => setAsking(true)}><RotateCcw size={15} />Recuperar</button>}</div>}
                    {asking && <div className="lz-vask" role="alert"><span className="grow">Trocar a apresentação inteira por esta versão? O que está na tela fica guardado no histórico.</span><button type="button" className="btn ghost sm" onClick={() => setAsking(false)}>Cancelar</button><button type="button" className="btn primary sm" disabled={Boolean(busy)} onClick={() => void run('restore', () => onRestore(shown))}>{busy === 'restore' && <Loader2 size={15} className="animate-spin" />}Recuperar tudo</button></div>}
                    {version && <div className="lz-vdiff"><div><p className="field-label">O que mudou nela</p>{version.changes.length ? <ul>{version.changes.map(text => <li key={text}>{text}</li>)}</ul> : <p className="muted small">Primeira versão guardada.</p>}</div><div><p className="field-label">Diferenças para a atual</p>{since.length ? <ul>{since.map(text => <li key={text}>{text}</li>)}</ul> : <p className="muted small">Nenhuma: está igual.</p>}</div></div>}
                    {big ? <div className="lz-vbig">{thumb(big, 'g')}<div className="row"><button type="button" className="btn ghost sm" onClick={() => setSlide('')}>Ver todos</button><span className="grow" />{version && !compare && <button type="button" className="btn primary sm" onClick={() => onSlide(shown, big.id)}><RotateCcw size={15} />Recuperar só este slide</button>}</div></div>
                        : <div className="lz-vslides">{frames.map((f, i) => <button key={f.id} type="button" title={slideName(f, i)} onClick={() => setSlide(f.id)}>{thumb(f, 'p')}<small className="ellipsis">{i + 1}. {slideName(f, i)}</small></button>)}{!frames.length && <p className="muted">Sem slides nesta versão.</p>}</div>}
                </>}
            </section>
        </div>
    </Modal>;
};
