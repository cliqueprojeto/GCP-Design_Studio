/** Conectar o Claude: liga o conector local e registra o aplicativo no Claude Desktop e no Claude Code. */
import React, { useEffect, useState } from 'react';
import { Cable, Check, Copy, Loader2, MessageSquareText, MonitorSmartphone, RefreshCw, ShieldCheck, Terminal } from 'lucide-react';
import type { ConnectorStatus } from '../shared/bridge';
import { useToast } from '../engine/components/context/ToastContext';
import { ask, Card, Line, Switch } from './ui';

const TRIES = ['Crie uma apresentação de 8 slides sobre o meu projeto de oficinas de teatro para uma reunião com patrocinadores.', 'Faça um cartaz A3 para a mostra de cinema de 14 a 20 de março, no Teatro Municipal, com entrada gratuita.', 'Abra a minha última apresentação, confira cada slide e corrija textos cortados ou sobrepostos.'];
export const Connect: React.FC = () => {
    const { addToast } = useToast(), [status, setStatus] = useState<ConnectorStatus | null>(null), [busy, setBusy] = useState('');
    useEffect(() => { void window.studio.invoke('connector:status').then(setStatus); }, []);
    const run = async (name: string, job: () => Promise<ConnectorStatus>, done?: string) => { setBusy(name); try { setStatus(await job()); if (done) addToast({ type: 'success', title: done, duration: 6000 }); } catch (e) { addToast({ type: 'error', title: 'Não foi possível concluir', message: (e as Error).message, duration: 9000 }); } finally { setBusy(''); } };
    const copy = (text: string) => { void window.studio.invoke('app:copy', text); addToast({ type: 'success', title: 'Copiado' }); };
    if (!status) return <div className="blank"><Loader2 className="animate-spin" /></div>;
    const linked = status.claudeDesktop === 'connected';
    return <div className="lz page"><div className="page-in"><h1>Conectar o Claude</h1><p className="lead">O Claude cria, confere e ajusta apresentações direto neste computador. A conexão é local: nenhuma apresentação passa por servidores do Gestão Cultural Pro.</p>
        <div className="cards">
            <Card icon={Cable} title="Conector" aside={<><span className={`state ${status.running ? 'on' : status.error ? 'bad' : ''}`}>{status.running ? 'Ligado' : 'Desligado'}</span><Switch on={status.on} label="Ligar o conector" disabled={Boolean(busy)} onChange={on => void run('toggle', () => window.studio.invoke('connector:toggle', on))} /></>}>
                <p className="muted">Enquanto estiver ligado, só programas deste computador que tenham a senha do conector conseguem usar o GCP Design Studio.</p>{status.error && <p role="alert" style={{ color: 'var(--bad)', marginTop: 8 }}>{status.error}</p>}</Card>
            <div className="cards two" style={{ marginTop: 0 }}>
                <Card icon={MonitorSmartphone} title="Claude Desktop" aside={linked && <span className="state on">Conectado</span>}>
                    <p className="muted">{linked ? 'Tudo pronto. Feche e abra o Claude Desktop para ele reconhecer o GCP Design Studio.' : status.claudeDesktop === 'found' ? 'O Claude Desktop está instalado neste computador. Um clique faz o registro.' : 'Não encontramos o Claude Desktop. Instale, abra uma vez e volte aqui; se já estiver instalado, conecte assim mesmo.'}</p>
                    <div className="row" style={{ marginTop: 14 }}><button type="button" className={`btn ${linked ? 'ghost' : 'primary'}`} disabled={Boolean(busy)} onClick={() => void run('desktop', () => ask<ConnectorStatus>('connector:claude-desktop', !linked), linked ? 'Desconectado do Claude Desktop' : 'Conectado. Reinicie o Claude Desktop')}>{busy === 'desktop' ? <Loader2 size={16} className="animate-spin" /> : linked ? null : <Check size={16} />}{linked ? 'Desconectar' : 'Conectar ao Claude Desktop'}</button>{status.claudeDesktop === 'missing' && <button type="button" className="btn ghost" onClick={() => void window.studio.invoke('app:open-external', 'https://claude.ai/download')}>Baixar o Claude</button>}</div></Card>
                <Card icon={Terminal} title="Claude Code"><p className="muted" style={{ marginBottom: 10 }}>Ligue o conector e rode este comando uma vez no terminal:</p><code className="code" data-user>{status.claudeCode}</code><button type="button" className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => copy(status.claudeCode)}><Copy size={14} />Copiar comando</button></Card>
            </div>
            <Card icon={MessageSquareText} title="Experimente pedir">{TRIES.map(t => <div key={t} className="line"><div>{t}</div><button type="button" className="icon-btn" aria-label="Copiar pedido" title="Copiar" onClick={() => copy(t)}><Copy size={16} /></button></div>)}</Card>
            <Card icon={ShieldCheck} title="Segurança"><Line title="Endereço local" detail={<code data-user>{status.url}</code>} /><Line title="Trocar a senha do conector" detail="Quem usava a senha antiga perde o acesso. O Claude Desktop e o Claude Code continuam funcionando."><button type="button" className="btn ghost" disabled={Boolean(busy)} onClick={() => void run('renew', () => window.studio.invoke('connector:renew'), 'Senha trocada')}><RefreshCw size={15} />Trocar</button></Line><Line title="O que o Claude pode fazer" detail="Listar, ler, criar, duplicar e editar apresentações e conteúdos. Ele não exclui nada, e cada mudança fica guardada nas versões da apresentação." /></Card>
        </div></div></div>;
};
