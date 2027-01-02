import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeInfo, Cable, HeartHandshake, LibraryBig, Plus, Presentation, Settings2 } from 'lucide-react';
import type { AppInfo, Language, Settings, UpdateInfo } from '../shared/bridge';
import type { Project, TeamMember } from '../engine/types';
import Wall from './Wall';
import { ToastProvider, useToast } from '../engine/components/context/ToastContext';
import { askDeck, askNew } from '../engine/components/workspace/NeuroLinks/neuroOpen';
import { PresentationsHome } from '../engine/components/workspace/Presentations/PresentationsHome';
import { collection, onSnapshot } from '../engine/shims/firestore';
import { db } from '../engine/firebase/config';
import { About, News, Support } from './About';
import { Connect } from './Connect';
import { Contents } from './Contents';
import { flush } from './flush';
import { resolveLanguage, setLanguage } from './i18n';
import { SettingsPage, Themes, Update } from './SettingsPage';
import { paint, pick } from './theme';
import { ask } from './ui';

type Place = 'decks' | 'contents' | 'connect' | 'settings' | 'support' | 'about';
const NAV: [Place, React.ElementType, string][] = [['decks', Presentation, 'Apresentações'], ['contents', LibraryBig, 'Conteúdos'], ['connect', Cable, 'Conectar o Claude']];
const LOW: [Place, React.ElementType, string][] = [['support', HeartHandshake, 'Apoie o projeto'], ['settings', Settings2, 'Configurações'], ['about', BadgeInfo, 'Sobre e novidades']];
const EVENTS: never[] = [];

const Shell: React.FC<{ info: AppInfo; first: Settings }> = ({ info, first }) => {
    const { addToast } = useToast(), [settings, setSettings] = useState(first), [place, setPlace] = useState<Place>('decks'), [round, setRound] = useState(0), [page, setPage] = useState<string | null>(null), [projects, setProjects] = useState<Project[]>([]), [dark, setDark] = useState(info.systemDark), [update, setUpdate] = useState<UpdateInfo | null>(null), [progress, setProgress] = useState<number | null>(null), [over, setOver] = useState(false), [news, setNews] = useState(first.welcomed && first.newsSeen !== info.version);
    const theme = pick(settings.theme, settings.followSystem, dark), language = resolveLanguage(settings.language, info.locale);
    useEffect(() => { paint(theme); }, [theme.id]);
    useEffect(() => { void setLanguage(language); }, [language]);
    const save = useCallback((patch: Partial<Settings>) => { setSettings(old => ({ ...old, ...patch })); window.studio.invoke<Settings>('app:save', patch).then(setSettings, e => addToast({ type: 'error', title: 'Não foi possível salvar', message: (e as Error).message })); }, [addToast]);
    const me = useMemo<TeamMember>(() => ({ id: 'local', institutionId: 'local', name: settings.name || 'Você', email: '', role: 'admin', accessLevel: 'admin' }), [settings.name]), team = useMemo(() => [me], [me]);
    const openDeck = useCallback((id: string) => { askDeck(id); setPlace('decks'); setRound(n => n + 1); }, []), create = useCallback(() => { askNew(); setPlace('decks'); setRound(n => n + 1); }, []);
    const openFiles = useCallback(async (paths?: string[]) => { try { const ids = await ask<string[]>('file:open', paths); if (ids.length) { addToast({ type: 'success', title: ids.length === 1 ? 'Apresentação importada' : `${ids.length} apresentações importadas` }); openDeck(ids.at(-1)!); } } catch (e) { addToast({ type: 'error', title: 'Não foi possível abrir o arquivo', message: (e as Error).message, duration: 8000 }); } }, [openDeck, addToast]);
    const saved = useCallback((file: string) => { const name = file.split(/[\\/]/).pop() || file; addToast({ type: 'success', title: 'Arquivo salvo', message: name, duration: 7000 }); setLast(file); }, [addToast]), [last, setLast] = useState('');
    useEffect(() => { if (!last) return; const t = setTimeout(() => setLast(''), 9000); return () => clearTimeout(t); }, [last]);
    useEffect(() => {
        const stops = [
            onSnapshot(collection(db, 'projects'), s => setProjects(s.docs.map((d: any) => ({ budget: [], ...d.data(), id: d.id })))),
            window.studio.on('theme:system', setDark), window.studio.on('deck:open', openDeck), window.studio.on('update:found', setUpdate),
            window.studio.on('update:progress', ({ done, total }) => setProgress(total ? Math.min(1, done / total) : 0)),
            window.studio.on('file:opened', ({ id, error }) => { if (id) { openDeck(id); return; } addToast({ type: 'error', title: 'Não foi possível abrir o arquivo', message: error, duration: 8000 }); }),
            window.studio.on('download:done', ({ ok, file }) => { if (ok) saved(file); else addToast({ type: 'error', title: 'O arquivo não foi salvo', message: 'Verifique se há espaço e permissão na pasta escolhida.', duration: 8000 }); }),
            window.studio.on('menu', ({ action, page: id }) => { if (id) { setPage(id); setPlace('contents'); } else if (action === 'new') create(); else if (action === 'open') void openFiles(); else if (action === 'about' || action === 'news') setPlace('about'); else if (['settings', 'updates', 'data'].includes(action)) setPlace('settings'); }),
        ];
        const file = (e: Event) => saved((e as CustomEvent<string>).detail); window.addEventListener('gcpds:saved', file);
        void window.studio.invoke('ready');
        return () => { stops.forEach(s => s()); window.removeEventListener('gcpds:saved', file); };
    }, [openDeck, openFiles, create, saved, addToast]);
    useEffect(() => {
        const mine = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files')) && !document.querySelector('.lz-app:not([inert] *)');
        const on = (e: DragEvent) => { if (mine(e)) { e.preventDefault(); setOver(true); } }, off = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
        const drop = (e: DragEvent) => { setOver(false); if (!mine(e)) return; e.preventDefault(); const files = [...(e.dataTransfer?.files || [])].filter(f => /\.gcpdesign$/i.test(f.name)); if (files.length) void openFiles(files.map(f => window.studio.pathOf(f))); else addToast({ type: 'info', title: 'Solte arquivos .gcpdesign aqui', message: 'PowerPoint, PDF e imagens entram por Nova apresentação ou dentro do editor.', duration: 7000 }); };
        document.addEventListener('dragover', on); document.addEventListener('dragleave', off); document.addEventListener('drop', drop);
        return () => { document.removeEventListener('dragover', on); document.removeEventListener('dragleave', off); document.removeEventListener('drop', drop); };
    }, [openFiles, addToast]);
    const install = async () => { setProgress(update?.manual ? null : 0); try { await flush(); await ask('update:install'); } catch (e) { addToast({ type: 'error', title: 'A atualização não foi instalada', message: (e as Error).message, duration: 10000 }); setProgress(null); } };
    const item = ([id, Icon, label]: [Place, React.ElementType, string]) => <button key={id} type="button" className="nav-item" aria-current={place === id ? 'page' : undefined} onClick={() => setPlace(id)}><Icon size={18} />{label}{id === 'connect' && settings.connector && <i className="dot" />}</button>;
    if (!settings.welcomed) return <div className="lz welcome"><section><img src="/icone.svg" width={64} height={64} alt="" /><h1>Seu estúdio de design, no seu computador</h1><p className="muted" style={{ fontSize: 15 }}>Apresentações, cartazes, posts e quadros livres. Sem conta, sem anúncios, e os arquivos ficam com você.</p>
        <div className="stack"><h3>Escolha um tema</h3><Themes value={theme.id} onPick={id => save({ theme: id, followSystem: false })} /></div>
        <div className="row wrap"><label className="lz-field"><span>Seu nome (opcional)</span><input className="input" maxLength={80} defaultValue={settings.name} onBlur={e => save({ name: e.target.value.trim() })} /></label><label className="lz-field"><span>Idioma</span><select className="input" value={settings.language} onChange={e => save({ language: e.target.value as Settings['language'] })}><option value="auto">Automático (do sistema)</option><option value="pt" translate="no">Português (Brasil)</option><option value="en" translate="no">English</option><option value="es" translate="no">Español</option></select></label></div>
        <div className="row"><button type="button" className="btn primary lg" onClick={() => { save({ welcomed: true, newsSeen: info.version }); create(); }}><Plus size={18} />Criar a primeira</button><button type="button" className="btn ghost lg" onClick={() => save({ welcomed: true, newsSeen: info.version })}>Só olhar por enquanto</button></div></section><Wall /></div>;
    return <div className="shell"><nav className="nav" aria-label="Principal"><div className="brand"><img src="/icone.svg" alt="" /><span translate="no">GCP Design Studio<small>Gestão Cultural Pro</small></span></div>
        <button type="button" className="nav-item nav-new" onClick={create}><Plus size={18} />Criar</button>{NAV.map(item)}<span className="nav-gap" />
        {update && <div className="nav-update" role="status"><b>Versão {update.version} disponível</b>{progress !== null ? <div className="bar" style={{ marginTop: 9 }}><i style={{ width: `${progress * 100}%` }} /></div> : <button type="button" className="btn primary xs" onClick={() => void install()}>{update.manual ? 'Baixar' : 'Atualizar agora'}</button>}</div>}{LOW.map(item)}</nav>
        <main>{place === 'decks' && <PresentationsHome key={round} currentUser={me} team={team} projects={projects} standaloneEvents={EVENTS} />}{place === 'contents' && <Contents openPage={page} projects={projects} onOpened={() => setPage(null)} />}{place === 'connect' && <Connect />}{place === 'support' && <Support />}{place === 'about' && <About info={info} language={language} />}
            {place === 'settings' && <SettingsPage settings={settings} info={info} onSave={save} themeId={theme.id} update={<Update update={update} progress={progress} info={info} onInstall={() => void install()} onCheck={async () => { const found = await ask<UpdateInfo | null>('update:check'); setUpdate(found); return found; }} />} />}</main>
        {last && <div className="lz" style={{ position: 'fixed', right: 22, bottom: 22, zIndex: 14001 }}><button type="button" className="btn primary" onClick={() => { void window.studio.invoke('app:reveal', last); setLast(''); }}>Mostrar na pasta</button></div>}
        {over && <div className="drop-veil">Solte para abrir a apresentação</div>}
        {news && <div className="lz lz-layer"><div className="modal-back"><div className="card" role="dialog" aria-modal="true" aria-label="Novidades" style={{ width: 'min(560px, 92vw)', maxHeight: '82vh', overflow: 'auto' }}><h2 style={{ marginBottom: 14 }}>O que mudou nesta versão</h2><News language={language as Language} /><button autoFocus type="button" className="btn primary" onClick={() => { setNews(false); save({ newsSeen: info.version }); }}>Entendi</button></div></div></div>}
    </div>;
};
export const App: React.FC<{ info: AppInfo; settings: Settings }> = ({ info, settings }) => <ToastProvider><Shell info={info} first={settings} /></ToastProvider>;
