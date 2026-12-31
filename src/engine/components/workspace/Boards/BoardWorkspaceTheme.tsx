import { createPortal } from 'react-dom';
import { createContext, useState, type ReactNode } from 'react';

const themes = {
    claro: 'Claro · Porcelana',
    nevoa: 'Claro · Névoa',
    grafite: 'Escuro · Grafite',
    oceano: 'Escuro · Oceano',
    painel: 'Escuro · Painel do sistema',
} as const;
type Theme = keyof typeof themes;
export const BoardWorkspaceThemeContext = createContext<Theme | undefined>(undefined);

function readTheme(key: string): Theme {
    try {
        const value = localStorage.getItem(key);
        if (value && Object.hasOwn(themes, value)) return value as Theme;
    } catch {
        // O seletor também funciona durante a sessão sem armazenamento local.
    }
    return 'claro';
}

export function createBoardThemePortal(children: ReactNode, container: Element | DocumentFragment, key?: string | null) {
    return createPortal(
        <BoardWorkspaceThemeContext.Consumer>
            {theme => theme ? <div className="contents" data-board-workspace-theme={theme}>{children}</div> : children}
        </BoardWorkspaceThemeContext.Consumer>,
        container,
        key,
    );
}

export function useBoardWorkspaceTheme(userId: string) {
    const key = `gcp-board-workspace-theme:${userId}`;
    const [choice, setChoice] = useState({ key, value: readTheme(key) });
    const value = choice.key === key ? choice.value : readTheme(key);
    const selector = <label className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-700">
        Aparência dos quadros
        <select value={value} className="max-w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
            onChange={event => {
                const value = event.target.value as Theme;
                setChoice({ key, value });
                try { localStorage.setItem(key, value); } catch { /* Preferência disponível na sessão. */ }
            }}>
            {Object.entries(themes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
    </label>;

    return { theme: value, selector };
}
