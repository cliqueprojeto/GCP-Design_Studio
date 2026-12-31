import { createRoot } from 'react-dom/client';
import type { AppInfo, Settings } from '../shared/bridge';
import './styles.css';
import '../engine/components/workspace/Presentations/canvas/canvas.css';
import '../engine/components/workspace/Presentations/canvas/editor.css';
import { App } from './App';
import { startDesk } from './desk';
import { flush } from './flush';
import { paintSaved } from './theme';

paintSaved();
(window as any).__flush = flush;
startDesk();
void Promise.all([window.studio.invoke<AppInfo>('app:info'), window.studio.invoke<Settings>('app:settings')]).then(([info, settings]) => {
    if (info.platform === 'darwin') { document.documentElement.classList.add('mac'); const full = () => document.documentElement.classList.toggle('fs', innerHeight >= screen.height); addEventListener('resize', full); full(); }
    createRoot(document.getElementById('root')!).render(<App info={info} settings={settings} />);
});
