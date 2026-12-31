/** Cota diária de IA da instituição: quanto resta, quando renova e o aviso de limite. */
import React, { useCallback, useEffect, useState } from 'react';
import { Gauge, TimerReset, TriangleAlert } from 'lucide-react';
import { getInstitutionGeminiUsageStatus, type InstitutionGeminiUsageStatus } from '../../../../services/institutionGeminiService';

export type Quota = InstitutionGeminiUsageStatus;
/** Estado da cota. O servidor é quem conta: aqui só se mostra o que ele respondeu. */
export const useQuota = (institutionId: string) => {
    const [quota, setQuota] = useState<Quota | null>(null);
    const refresh = useCallback(async () => { if (!institutionId) return; try { setQuota(await getInstitutionGeminiUsageStatus(institutionId, 'global_ai')); } catch (error) { console.warn('[IA] cota indisponível', error); } }, [institutionId]);
    useEffect(() => { void refresh(); }, [refresh]);
    // A contagem renova sozinha à meia-noite de Brasília, mesmo com a tela aberta.
    useEffect(() => { if (!quota || quota.unlimited || !(quota.resetInMs > 0)) return; const timer = setTimeout(() => void refresh(), Math.min(quota.resetInMs + 3000, 2 ** 31 - 1)); return () => clearTimeout(timer); }, [quota, refresh]);
    return { quota, setQuota, refresh };
};
/** Erro de cota esgotada, com o estado que veio do servidor. */
export const quotaFromError = (error: unknown): Quota | null => { const e = error as { code?: string; details?: Quota } | undefined; return e?.code === 'functions/resource-exhausted' && e.details?.resetAt ? { ...e.details, blocked: true } : null; };
const resetHour = (quota: Quota) => new Date(quota.resetAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

export const QuotaBar: React.FC<{ quota: Quota | null }> = ({ quota }) => {
    if (!quota) return null;
    if (quota.unlimited || quota.limit === null) return <p className="lz-quota free"><Gauge size={14} />IA sem limite: usa a sua chave ou o modelo do seu computador</p>;
    const left = quota.remaining ?? 0, share = quota.limit ? Math.min(100, (quota.used / quota.limit) * 100) : 100, low = left > 0 && left <= Math.max(1, Math.round(quota.limit * 0.2));
    if (quota.blocked || left <= 0) return <div className="lz-quota out" role="alert"><b><TriangleAlert size={15} />Os pedidos de IA de hoje acabaram</b><span>{quota.limit ? `A instituição usou os ${quota.limit} pedidos do dia.` : 'O plano desta instituição não inclui pedidos de IA.'}{quota.limit ? ` A contagem recomeça às ${resetHour(quota)}, em ${quota.resetInHuman}.` : ''} O resto do editor continua funcionando.</span></div>;
    return <div className={`lz-quota${low ? ' low' : ''}`} title="A cota é dividida por toda a instituição, em todos os módulos com IA."><span className="row"><Gauge size={14} /><b>{left === 1 ? 'Resta 1 pedido' : `Restam ${left} pedidos`}</b><span className="grow" /><small>{quota.used} de {quota.limit} hoje</small></span><i role="progressbar" aria-label="Pedidos de IA usados hoje pela instituição" aria-valuemin={0} aria-valuemax={quota.limit} aria-valuenow={quota.used}><i style={{ width: `${share}%` }} /></i><small><TimerReset size={12} />Cota da instituição. Renova em {quota.resetInHuman}.</small></div>;
};
