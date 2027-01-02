import React, { useEffect, useMemo, useState } from 'react';
import { Presentation } from 'lucide-react';
import { addCustomFonts, installFonts } from './canvas/fonts';
import { prepareText } from './canvas/draw';
import { framesOf, slideItems } from './canvas/geometry';
import { canvasOf } from './canvas/store';
import { Thumb } from './canvas/Thumb';
import type { CanvasData } from './canvas/types';
import type { DeckDoc } from './deckStore';
import './canvas/canvas.css';
import './canvas/editor.css';

/** Primeiro slide, desenhado como na apresentação. */
export const SlideCover: React.FC<{ data: CanvasData; scope: string; /** Mesma área para qualquer formato: a página aparece inteira, centralizada. */ framed?: boolean }> = ({ data, scope, framed }) => {
    const [version, setVersion] = useState(0);
    const frame = useMemo(() => { const list = framesOf(data.nodes); return list.find(f => !f.hidden) || list[0]; }, [data]), items = useMemo(() => (frame ? slideItems(data.nodes, frame) : []), [data, frame]);
    // As fontes mudam a quebra das linhas: mede de novo quando elas chegam.
    useEffect(() => { let alive = true; installFonts(); addCustomFonts(data.fonts || []); void prepareText(items).then(() => { if (alive) setVersion(v => v + 1); }); return () => { alive = false; }; }, [items]);
    const ctx = useMemo(() => ({ scope }), [version, scope]); // eslint-disable-line react-hooks/exhaustive-deps
    if (frame && framed && Math.abs(frame.w / frame.h - 16 / 9) > 0.05) return <span className="flex aspect-video w-full items-center justify-center overflow-hidden bg-slate-200 p-[3%]"><span className="block shadow-md" style={frame.w / frame.h > 16 / 9 ? { width: '100%' } : { height: '100%', aspectRatio: `${frame.w} / ${frame.h}` }}><Thumb nodes={items} edges={data.edges} frame={frame} ctx={ctx} scope={scope} /></span></span>;
    return frame ? <Thumb nodes={items} edges={data.edges} frame={frame} ctx={ctx} scope={scope} /> : <span className="flex aspect-video w-full items-center justify-center bg-slate-100 text-slate-400"><Presentation size={28} /></span>;
};
export const DeckCover: React.FC<{ deck: DeckDoc; framed?: boolean }> = ({ deck, framed }) => {
    const data = useMemo(() => canvasOf(deck), [deck.canvas, deck.content, deck.deck]); // eslint-disable-line react-hooks/exhaustive-deps
    return <SlideCover data={data} scope={`capa-${deck.id}`} framed={framed} />;
};
