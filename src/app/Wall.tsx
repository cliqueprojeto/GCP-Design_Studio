/** Mural das boas-vindas: peças desenhadas na hora a partir dos modelos do próprio aplicativo. */
import React, { useEffect, useMemo, useState } from 'react';
import { STYLES } from '../engine/components/workspace/Presentations/canvas/palette';
import { buildTemplate, readyToBuild, templateById, templateSize } from '../engine/components/workspace/Presentations/canvas/templates';
import { Thumb } from '../engine/components/workspace/Presentations/canvas/Thumb';

const COLUMNS = [['cartaz-show', 'post-divulga', 'projeto'], ['fotografia', 'data-junina', 'cartaz-expo'], ['convite-vernissage', 'carrossel', 'fotografia']];
const CTX = {};
const Piece: React.FC<{ id: string; scope: string }> = ({ id, scope }) => {
    const item = templateById(id), nodes = useMemo(() => (item ? buildTemplate(item, undefined, undefined, 1) : []), [item]);
    if (!item || !nodes.length) return null; const size = templateSize(item);
    return <span className="piece" style={{ aspectRatio: `${size.w} / ${size.h}` }}><Thumb nodes={nodes.slice(1)} edges={[]} frame={nodes[0]} ctx={CTX} scope={scope} /></span>;
};
const Wall: React.FC = () => {
    const [ready, setReady] = useState(false);
    useEffect(() => { let alive = true; const used = new Set(COLUMNS.flat().map(id => templateById(id)?.style)); void readyToBuild(STYLES.filter(s => used.has(s.id))).catch(() => undefined).then(() => { if (alive) setReady(true); }); return () => { alive = false; }; }, []);
    return <div className="art" aria-hidden translate="no">{ready && <div className="wall">{COLUMNS.map((column, i) => <div key={i}>{column.map((id, j) => <Piece key={id} id={id} scope={`mural-${i}-${j}`} />)}</div>)}</div>}</div>;
};
export default Wall;
