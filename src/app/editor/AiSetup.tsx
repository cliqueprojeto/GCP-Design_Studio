/** IA configurada no próprio painel do editor: quem ainda não ligou a IA não precisa procurar em Configurações. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { AiSettings } from '../../shared/bridge';
import { AiMark } from '../../engine/components/workspace/Presentations/canvas/AiMark';
import { AiForm } from '../SettingsPage';

/** O formulário enquanto a IA não está pronta; vazio quando já dá para pedir. */
export const useAiSetup = (): React.ReactNode => {
    const [ready, setReady] = useState(true), refresh = useCallback(() => { void window.studio.invoke<AiSettings>('ai:settings').then(s => setReady(s.ready), () => undefined); }, []);
    useEffect(() => { refresh(); window.addEventListener('gcpds:ai', refresh); return () => window.removeEventListener('gcpds:ai', refresh); }, [refresh]);
    return useMemo(() => (ready ? undefined : <div className="ai-setup"><div className="lz-aihello"><AiMark size={40} /><p>Ligue a GCP IA aqui mesmo</p></div><AiForm /></div>), [ready]);
};
