import React, { useMemo, useState } from 'react';
import { ChevronRight, FolderPlus, Home, Lock, Search, Users } from 'lucide-react';
import { useFeedbackDialogFocus } from '../../context/useFeedbackDialogFocus';
import { createBoardThemePortal } from '../Boards/BoardWorkspaceTheme';
import { findIcons, ICONS } from './canvas/icons';
import { cannotHold, cannotNest, FOLDER_COLORS, iconForName, newFolderKey, pathOf, type Folder } from './folders';
import { FolderShape } from './FolderViews';

const Dialog: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => {
    const focus = useFeedbackDialogFocus(true, onClose);
    return createBoardThemePortal(<div className="fixed inset-0 z-[10100] grid place-items-center bg-slate-950/50 p-3" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <div ref={focus} role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-y-auto rounded-2xl bg-white p-5 text-slate-800 shadow-2xl">{children}</div>
    </div>, document.body);
};
const FIELD = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 outline-none focus:border-indigo-400';
const Buttons: React.FC<{ onClose: () => void; disabled: boolean; label: string }> = ({ onClose, disabled, label }) => <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">Cancelar</button><button type="submit" disabled={disabled} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{label}</button></div>;

export const TextDialog: React.FC<{ title: string; label: string; value: string; required: boolean; onClose: () => void; onSubmit: (value: string) => void }> = ({ title, label, value, required, onClose, onSubmit }) => {
    const [text, setText] = useState(value);
    const focus = useFeedbackDialogFocus(true, onClose);
    return createBoardThemePortal(<div className="fixed inset-0 z-[10100] grid place-items-center bg-slate-950/50 p-3" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <div ref={focus} role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-2xl bg-white p-5 text-slate-800 shadow-2xl">
            <form onSubmit={event => { event.preventDefault(); if (!required || text.trim()) onSubmit(text.trim()); }}>
                <h2 className="font-bold">{title}</h2>
                <label className="mt-3 block text-sm"><span className="mb-1 block text-slate-600">{label}</span><input autoFocus maxLength={120} value={text} onChange={event => setText(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 outline-none focus:border-indigo-400" /></label>
                <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">Cancelar</button><button type="submit" disabled={required && !text.trim()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">Salvar</button></div>
            </form>
        </div>
    </div>, document.body);
};

/** Criar ou editar pasta: nome, cor, ícone e quem vê. O ícone acompanha o nome até a pessoa escolher outro. */
export const FolderDialog: React.FC<{ folder?: Folder; parent?: Folder; userId: string; onClose: () => void; onSave: (folder: Folder) => void }> = ({ folder, parent, userId, onClose, onSave }) => {
    const [name, setName] = useState(folder?.name || '');
    const [color, setColor] = useState<string>(folder?.color || parent?.color || FOLDER_COLORS[0][0]);
    const [chosen, setChosen] = useState(folder?.icon || '');
    const [personal, setPersonal] = useState(folder?.personal ?? parent?.personal ?? false);
    const [term, setTerm] = useState('');
    const icon = chosen || iconForName(name, ICONS);
    const found = useMemo(() => (term.trim() ? findIcons(term) : ICONS).slice(0, 160), [term]);
    const title = folder ? 'Editar pasta' : parent ? `Nova pasta em ${parent.name}` : 'Nova pasta';
    return <Dialog title={title} onClose={onClose}>
        <form onSubmit={event => { event.preventDefault(); if (name.trim()) onSave({ parent: parent?.key || '', createdBy: userId, ...folder, key: folder?.key || newFolderKey(), name: name.trim(), color, icon, personal }); }}>
            <div className="flex items-center gap-4"><FolderShape color={color} icon={icon} size={64} /><div className="min-w-0"><h2 className="font-bold">{title}</h2><p className="truncate text-sm text-slate-500">{name.trim() || 'Dê um nome à pasta'}</p></div></div>
            <label className="mt-4 block text-sm"><span className="mb-1 block text-slate-600">Nome</span><input autoFocus maxLength={60} value={name} onChange={event => setName(event.target.value)} placeholder="Ex.: Festival de teatro" className={FIELD} /></label>
            <fieldset className="mt-4"><legend className="mb-2 text-sm text-slate-600">Cor</legend><div className="flex flex-wrap items-center gap-2">
                {FOLDER_COLORS.map(([value, label]) => <button key={value} type="button" title={label} aria-label={label} aria-pressed={color === value} onClick={() => setColor(value)} className="h-8 w-8 rounded-full" style={{ background: value, outline: color === value ? `2px solid ${value}` : 'none', outlineOffset: 2 }} />)}
                <label className="flex items-center gap-1.5 text-sm text-slate-600"><input type="color" value={color} onChange={event => setColor(event.target.value)} aria-label="Outra cor" className="h-8 w-8 cursor-pointer rounded-full border border-slate-200 bg-white p-0.5" />Outra</label>
            </div></fieldset>
            <fieldset className="mt-4"><legend className="mb-2 text-sm text-slate-600">Ícone</legend>
                <label className="relative block"><Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" /><span className="sr-only">Buscar ícone</span><input value={term} onChange={event => setTerm(event.target.value)} placeholder="Buscar: teatro, dinheiro, escola" className={`${FIELD} pl-8 text-sm`} /></label>
                <div className="mt-2 grid max-h-36 grid-cols-8 gap-1 overflow-y-auto">{found.map(({ name: id, words, Icon }) => <button key={id} type="button" title={words} aria-label={words} aria-pressed={icon === id} onClick={() => setChosen(id)} className={`grid h-9 place-items-center rounded-lg ${icon === id ? 'bg-indigo-50 text-indigo-700 ring-2 ring-indigo-500 ring-inset' : 'text-slate-600 hover:bg-slate-100'}`}><Icon size={18} /></button>)}</div>
                {!found.length && <p className="mt-2 text-sm text-slate-500">Nenhum ícone com esse nome.</p>}
            </fieldset>
            {!folder && !parent && <fieldset hidden className="mt-4"><legend className="mb-2 text-sm text-slate-600">Quem pode ver</legend><div className="flex flex-wrap gap-2">{([[false, Users, 'Equipe da instituição'], [true, Lock, 'Só eu']] as const).map(([value, Icon, label]) => <button key={label} type="button" aria-pressed={personal === value} onClick={() => setPersonal(value)} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${personal === value ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700' : 'border-slate-200 hover:border-slate-300'}`}><Icon size={15} />{label}</button>)}</div>{personal && <p className="mt-1.5 text-xs text-slate-500">Pastas pessoais guardam só as suas apresentações privadas.</p>}</fieldset>}
            <Buttons onClose={onClose} disabled={!name.trim()} label={folder ? 'Salvar' : 'Criar pasta'} />
        </form>
    </Dialog>;
};

/** Escolher o destino de apresentações ou de uma pasta. */
export const MoveDialog: React.FC<{ title: string; folders: Folder[]; current?: string; decks?: { id: string; ownerId?: string }[]; folder?: Folder; onClose: () => void; onMove: (key: string) => void; onCreate?: () => void }> = ({ title, folders, current, decks = [], folder, onClose, onMove, onCreate }) => {
    const [term, setTerm] = useState('');
    const [target, setTarget] = useState<string | null>(null);
    const reason = (item: Folder) => (folder ? cannotNest(folders, folder.key, item.key) : cannotHold(item, decks));
    const term2 = term.trim().toLocaleLowerCase('pt-BR');
    const rows = useMemo(() => folders.map(item => ({ item, path: pathOf(folders, item.key) })).sort((a, b) => a.path.map(entry => entry.name).join('\u0001').localeCompare(b.path.map(entry => entry.name).join('\u0001'), 'pt-BR', { numeric: true })), [folders]);
    const shown = rows.filter(({ path }) => !term2 || path.some(entry => entry.name.toLocaleLowerCase('pt-BR').includes(term2)));
    const blocked = folders.some(item => !folder && reason(item));
    const row = (key: string, content: React.ReactNode, depth: number, disabled = '') => <button key={key || 'raiz'} type="button" disabled={Boolean(disabled) || key === current} title={disabled || undefined} aria-pressed={target === key} onClick={() => setTarget(key)} onDoubleClick={() => onMove(key)} className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm disabled:opacity-45 ${target === key ? 'bg-indigo-50 font-semibold text-indigo-700 ring-2 ring-indigo-500 ring-inset' : 'hover:bg-slate-100'}`} style={{ paddingLeft: 8 + depth * 18 }}>{content}{key === current && <span className="ml-auto shrink-0 text-xs font-normal text-slate-500">Está aqui</span>}</button>;
    return <Dialog title={title} onClose={onClose}>
        <form onSubmit={event => { event.preventDefault(); if (target !== null) onMove(target); }}>
            <h2 className="font-bold">{title}</h2>
            <label className="relative mt-3 block"><Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" /><span className="sr-only">Buscar pasta</span><input value={term} onChange={event => setTerm(event.target.value)} placeholder="Buscar pasta" className={`${FIELD} pl-8 text-sm`} /></label>
            <div className="mt-2 max-h-72 space-y-0.5 overflow-y-auto p-0.5">
                {!term2 && row('', <><span className="grid h-6 w-7 place-items-center text-slate-500"><Home size={17} /></span>{folder ? 'Fora de outras pastas' : 'Sem pasta'}</>, 0)}
                {shown.map(({ item, path }) => row(item.key, <><FolderShape color={item.color} icon={item.icon} size={28} /><span className="min-w-0 truncate">{term2 ? path.map((entry, index) => <React.Fragment key={entry.key}>{index > 0 && <ChevronRight size={12} className="mx-0.5 inline text-slate-400" />}{entry.name}</React.Fragment>) : item.name}</span>{item.personal && <Lock size={12} className="shrink-0 text-slate-500" aria-label="Pessoal" />}</>, term2 ? 0 : path.length - 1, reason(item)))}
                {term2 && !shown.length && <p className="px-2 py-4 text-center text-sm text-slate-500">Nenhuma pasta com esse nome.</p>}
            </div>
            {blocked && <p className="mt-2 text-xs text-slate-500">Pastas pessoais recebem só apresentações privadas.</p>}
            {onCreate && <button type="button" onClick={onCreate} className="mt-3 inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50"><FolderPlus size={16} />Criar pasta e mover para ela</button>}
            <Buttons onClose={onClose} disabled={target === null} label="Mover" />
        </form>
    </Dialog>;
};
