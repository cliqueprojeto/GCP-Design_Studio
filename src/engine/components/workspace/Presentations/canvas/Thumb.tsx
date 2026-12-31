/** Miniatura de um slide, desenhada como na apresentação. */
import React, { memo, useMemo } from 'react';
import { sceneSvg, type DrawContext } from './draw';
import { slideItems } from './geometry';
import type { CanvasEdge, CanvasNode } from './types';

export const slideMarkup = (nodes: CanvasNode[], edges: CanvasEdge[], frame: CanvasNode, ctx: DrawContext = {}, css?: string, size?: { w: number; h: number }) => {
    const items = slideItems(nodes, frame);
    return sceneSvg({ nodes: [frame, ...items], edges }, frame, ctx, { css, size });
};
const same = (a: CanvasNode[], b: CanvasNode[]) => a.length === b.length && a.every((n, i) => n === b[i]);
export const Thumb = memo(({ nodes, edges, frame, ctx, scope }: { nodes: CanvasNode[]; edges: CanvasEdge[]; frame: CanvasNode; ctx?: DrawContext; scope: string }) => {
    const markup = useMemo(() => slideMarkup([frame, ...nodes], edges, frame, { ...ctx, scope }), [nodes, edges, frame, ctx, scope]);
    return <span className="lz-thumb" style={{ aspectRatio: `${frame.w} / ${frame.h}` }} dangerouslySetInnerHTML={{ __html: markup }} />;
}, (a, b) => a.frame === b.frame && a.edges === b.edges && a.ctx === b.ctx && same(a.nodes, b.nodes));
