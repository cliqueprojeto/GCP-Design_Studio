/** Seis temas da série GCP: três claros e três escuros. */
export interface Theme { id: string; name: string; dark: boolean; bg: string; panel: string; accent: string }
export const THEMES: Theme[] = [
    { id: 'lavanda', name: 'Lavanda', dark: false, bg: '#f7f6fa', panel: '#ffffff', accent: '#7446e8' },
    { id: 'brisa', name: 'Brisa', dark: false, bg: '#edf5fa', panel: '#ffffff', accent: '#196b9d' },
    { id: 'areia', name: 'Areia', dark: false, bg: '#f7f3eb', panel: '#fffcf5', accent: '#906027' },
    { id: 'ametista', name: 'Ametista', dark: true, bg: '#14131b', panel: '#1d1b27', accent: '#a282ff' },
    { id: 'oceano', name: 'Oceano', dark: true, bg: '#101b25', panel: '#172735', accent: '#6cc8ef' },
    { id: 'floresta', name: 'Floresta', dark: true, bg: '#131e1b', panel: '#1c2b25', accent: '#86d9b0' },
];
/** Par do mesmo tema no outro modo, usado ao acompanhar o sistema. */
const PAIR: Record<string, string> = { lavanda: 'ametista', brisa: 'oceano', areia: 'floresta' };
export const pick = (chosen: string, follow: boolean, dark: boolean): Theme => {
    const theme = THEMES.find(t => t.id === chosen) || THEMES[dark ? 3 : 0];
    if (!follow || theme.dark === dark) return theme;
    return THEMES.find(t => t.id === (dark ? PAIR[theme.id] : Object.keys(PAIR).find(k => PAIR[k] === theme.id)))!;
};
export const paint = (theme: Theme) => { const root = document.documentElement; root.dataset.palette = theme.id; root.classList.toggle('dark', theme.dark); root.style.colorScheme = theme.dark ? 'dark' : 'light'; try { localStorage.setItem('gcpds_tema', theme.id); } catch { /* sem espaço */ } };
export const paintSaved = () => { let id = ''; try { id = localStorage.getItem('gcpds_tema') || ''; } catch { /* sem espaço */ } paint(pick(id, false, matchMedia('(prefers-color-scheme: dark)').matches)); };
