/** Quem está com a apresentação aberta, em que slide e o que está mexendo. */
import React from 'react';
import { ArrowRight, Eye, Pencil, Presentation, MousePointer2 } from 'lucide-react';
import { UserAvatar } from '../../../collaboration/PresenceUsers';
import { framesOf, slideName, type Point } from './geometry';
import { isDark } from './palette';
import type { Peer } from './room';
import type { CanvasNode } from './types';
import { PopButton } from './ui';

const ink = (color: string) => (isDark(color) ? '#fff' : '#111827');
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'Alguém';
const doing = (peer: Peer) => (peer.showing ? 'Apresentando' : peer.edit ? 'Escrevendo' : peer.sel?.length ? `Mexendo em ${peer.sel.length === 1 ? 'um elemento' : `${peer.sel.length} elementos`}` : 'Vendo');
const Mark = ({ peer }: { peer: Peer }) => { const Icon = peer.showing ? Presentation : peer.edit ? Pencil : peer.sel?.length ? MousePointer2 : Eye; return <Icon size={13} />; };

export const PeopleButton: React.FC<{ me: { id: string; name: string; avatarUrl?: string }; peers: Peer[]; nodes: CanvasNode[]; onGo: (slideId: string) => void }> = ({ me, peers, nodes, onGo }) => {
    const frames = framesOf(nodes), people = [...new Map(peers.map(p => [p.userId || p.id, p])).values()], writing = peers.filter(p => p.edit || p.sel?.length);
    return <PopButton label={peers.length ? `${people.length + 1} pessoas nesta apresentação` : 'Só você está nesta apresentação'} className={`lz-people${writing.length ? ' busy' : ''}`} width={320} content={close => <div className="lz-peoplelist"><p className="field-label">Nesta apresentação agora</p>
        <div className="lz-person"><UserAvatar user={{ ...me }} /><span className="grow"><b>{me.name}</b><small className="muted">Você</small></span></div>
        {peers.map(peer => { const at = frames.findIndex(f => f.id === peer.page); return <div key={peer.id} className="lz-person"><UserAvatar user={{ id: peer.userId || String(peer.id), name: peer.name, avatarUrl: peer.avatarUrl, color: peer.color }} /><span className="grow"><b className="ellipsis">{peer.name}{peer.userId === me.id ? ' (outra aba)' : ''}</b><small className="muted"><Mark peer={peer} />{doing(peer)}{at >= 0 ? ` · ${frames[at].text?.trim() ? `${at + 1}. ${slideName(frames[at], at)}` : `Slide ${at + 1}`}` : ''}</small></span>{at >= 0 && <button type="button" className="btn ghost xs" onClick={() => { close(); onGo(peer.page!); }}>Ir até<ArrowRight size={13} /></button>}</div>; })}
        {!peers.length && <p className="muted small">Quando alguém da equipe abrir esta apresentação, aparece aqui, com o cursor e o que está editando.</p>}</div>}>
        <span className="lz-faces"><UserAvatar user={{ ...me }} sizeClassName="h-7 w-7" textClassName="text-[10px]" />{people.slice(0, 3).map(peer => <UserAvatar key={peer.id} user={{ id: peer.userId || String(peer.id), name: peer.name, avatarUrl: peer.avatarUrl, color: peer.color }} sizeClassName="h-7 w-7" textClassName="text-[10px]" />)}{people.length > 3 && <i className="lz-more">+{people.length - 3}</i>}</span><i className={`lz-live${peers.length ? ' on' : ''}`} />
    </PopButton>;
};
/** Bolinhas na miniatura do slide em que cada pessoa está. */
export const PeersOnSlide: React.FC<{ peers: Peer[]; slideId: string }> = ({ peers, slideId }) => { const here = peers.filter(p => p.page === slideId); return here.length ? <span className="lz-here" title={here.map(p => `${p.name}: ${doing(p).toLocaleLowerCase('pt-BR')}`).join('\n')}>{here.slice(0, 3).map(p => <i key={p.id} className={p.edit || p.sel?.length ? 'busy' : ''} style={{ background: p.color, color: ink(p.color) }}>{firstName(p.name)[0]?.toUpperCase()}</i>)}{here.length > 3 && <i style={{ background: '#475569', color: '#fff' }}>+{here.length - 3}</i>}</span> : null; };
/** Contorno, na cor da pessoa, do que ela selecionou ou está escrevendo. */
export const PeerMarks: React.FC<{ peers: Peer[]; by: Map<string, CanvasNode>; visible: Set<string>; zoom: number; toScreen: (p: Point) => Point }> = ({ peers, by, visible, zoom, toScreen }) => <>{peers.flatMap(peer => [...new Set([...(peer.edit ? [peer.edit] : []), ...(peer.sel || [])])].filter(id => visible.has(id) && by.has(id)).map((id, i) => {
    const n = by.get(id)!, at = toScreen(n), writing = peer.edit === id;
    return <div key={`${peer.id}-${id}`} className={`lzs-mark${writing ? ' writing' : ''}`} style={{ transform: `translate(${at.x}px,${at.y}px) rotate(${n.rot || 0}deg)`, width: n.w * zoom, height: n.h * zoom, borderColor: peer.color }}>{(i === 0 || writing) && <span style={{ background: peer.color, color: ink(peer.color) }}>{firstName(peer.name)}{writing && <><i /><i /><i /></>}</span>}</div>;
}))}</>;
