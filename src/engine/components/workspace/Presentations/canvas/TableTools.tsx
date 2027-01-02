/** Tabela: edição direto nas células, barra própria, menu do botão direito e janela de criação. */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ArrowDownAZ, ArrowDownToLine, ArrowRightToLine, ArrowUpAZ, Baseline, BetweenHorizontalEnd, BetweenHorizontalStart, BetweenVerticalEnd, BetweenVerticalStart, Bold, ChartColumn, Columns3, ClipboardPaste, Copy, Eraser, Italic, PaintBucket, Plus, Rows3, Scissors, Sheet, Sigma, SquareFunction, Table2, TableCellsMerge, TableCellsSplit, TableProperties, Trash2 } from 'lucide-react';
import { nodeSvg, tableLayout, withTable, type TableCell } from './draw';
import { fontStack } from './fonts';
import type { Point } from './geometry';
import { readable } from './palette';
import type { CanvasRoom } from './room';
import { cellsText, clearCells, expand, fillCells, formulaAt, gridOf, insertColumn, insertRow, lookCells, MAX_COLS, MAX_ROWS, merged, mergeCells, numericColumn, parseCells, removeColumns, removeRows, replaceTable, setFormula, setTotal, single, sortRows, splitCells, TABLE_LOOKS, TABLE_MODELS, whole, withGrid, writeCells, type CellRange, type TableChange } from './table';
import { ColorButton, FontPicker, Sep, SizeBox, Tb, type MenuEntry } from './Toolbar';
import type { CanvasNode, CellLook, DeckStyle, NodeTable } from './types';
import { uid } from './types';
import { formulaText, loops, parseFormula } from './formula';
import { FormulaDialog } from './FormulaDialog';
import { Modal, PopButton, useCanvasHost } from './ui';

/** Aplica a mudança na tabela e nos gráficos ligados a ela, num passo só do desfazer. */
export const changeTable = (room: CanvasRoom, id: string, change: (t: NodeTable) => TableChange): CellRange | null | undefined => {
    let range: CellRange | null | undefined; room.split();
    room.change(d => { const n = d.nodes.find(item => item.id === id); if (!n?.table) return d; const out = change(n.table); range = out.range; return out.table === n.table ? d : { ...d, nodes: replaceTable(d.nodes, withTable(n, out.table), out.cols) }; });
    return range;
};
const ownerOf = (cells: TableCell[], r: number, c: number) => cells.find(k => r >= k.r && r < k.r + k.rs && c >= k.c && c < k.c + k.cs);
export const cellAt = (n: CanvasNode, x: number, y: number) => { const { xs, ys, cells } = tableLayout(n), px = Math.max(0, Math.min(n.w - 0.01, x)), py = Math.max(0, Math.min(n.h - 0.01, y)); return cells.find(k => px >= xs[k.c] && px < xs[k.c + k.cs] && py >= ys[k.r] && py < ys[k.r + k.rs]) || cells[0]; };

interface LayerProps { node: CanvasNode; zoom: number; at: Point; room: CanvasRoom; paper: string; cells: CellRange | null; setCells: (range: CellRange | null) => void; onMenu: (at: Point) => void; onMove: (e: React.PointerEvent) => void }
/** Fica por cima da tabela escolhida: células, divisórias, botões de linha e coluna e alça de preencher. */
export const TableLayer: React.FC<LayerProps> = ({ node, zoom: z, at, room, paper, cells: range, setCells, onMenu, onMove }) => {
    const t = node.table!, layout = useMemo(() => tableLayout(node), [node]), { xs, ys, cells } = layout, R = ys.length - 1, C = xs.length - 1;
    const layer = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null), [edit, setEditState] = useState<{ r: number; c: number; value: string; quick?: boolean } | null>(null), writing = useRef<typeof edit>(null), [fill, setFill] = useState<CellRange | null>(null);
    const setEdit = (next: typeof edit) => { writing.current = next; setEditState(next); };
    const box = range && expand(t, { r1: Math.min(range.r1, R - 1), c1: Math.min(range.c1, C - 1), r2: Math.min(range.r2, R - 1), c2: Math.min(range.c2, C - 1) }), anchor = range && ownerOf(cells, Math.min(range.r1, R - 1), Math.min(range.c1, C - 1)), focusCell = range && ownerOf(cells, Math.min(range.r2, R - 1), Math.min(range.c2, C - 1));
    const run = (change: (now: NodeTable) => TableChange) => { const next = changeTable(room, node.id, change); if (next !== undefined) setCells(next); };
    const host = useCanvasHost(), shownAt = (r: number, c: number) => { const f = formulaAt(t, r, c); return f ? `= ${formulaText(f.expr, t.columns)}` : undefined; };
    const save = () => {
        const e = writing.current; if (!e) return; setEdit(null); const own = shownAt(e.r, e.c);
        if (own !== undefined && !e.value.trim()) { changeTable(room, node.id, now => setFormula(now, e.c, '')); host.toast('info', 'Fórmula removida', 'Os valores ficaram na coluna.'); return; }
        if (e.value.trim().startsWith('=') && e.value.trim().length > 1 && e.r >= (t.noHead ? 0 : 1) && !(t.footer && e.r === gridOf(t).length - 1)) {
            if (own === e.value) return; const { expr, error } = parseFormula(e.value, t.columns); if (error) { host.toast('warning', 'Fórmula não aplicada', error); return; }
            if (loops((t.auto || []).filter(f => f.c !== e.c), e.c, expr)) { host.toast('warning', 'Fórmula não aplicada', 'A coluna não pode usar o próprio resultado.'); return; }
            changeTable(room, node.id, now => setFormula(now, e.c, expr)); return;
        }
        if (own !== undefined) { host.toast('info', 'Coluna calculada', 'O valor vem da fórmula. Apague a fórmula da célula para digitar à mão.'); return; }
        if ((gridOf(t)[e.r]?.[e.c] ?? '') !== e.value) changeTable(room, node.id, now => ({ table: writeCells(now.sum && e.r === gridOf(now).length - 1 && numericColumn(now, e.c) ? { ...now, noSum: [...(now.noSum || []), e.c] } : now, e.r, e.c, [[e.value]]).table }));
    };
    const saveRef = useRef(save); saveRef.current = save;
    useEffect(() => () => saveRef.current(), []);
    useEffect(() => { if (!range) return; const active = document.activeElement as HTMLElement | null; if (!active?.closest?.('.popover,.modal')) field.current?.focus({ preventScroll: true }); }, [range, edit?.r, edit?.c]);
    useLayoutEffect(() => { const el = field.current; if (!el) return; el.style.height = '0'; el.style.height = `${el.scrollHeight}px`; if (edit && !edit.quick && document.activeElement === el && el.dataset.for !== `${edit.r}:${edit.c}`) { el.dataset.for = `${edit.r}:${edit.c}`; el.setSelectionRange(el.value.length, el.value.length); } if (!edit) delete el.dataset.for; });
    const local = (e: { clientX: number; clientY: number }) => { const r = layer.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / z, y: (e.clientY - r.top) / z }; }, hit = (e: { clientX: number; clientY: number }) => { const p = local(e); return cellAt(node, p.x, p.y); };
    const drag = (move: (e: PointerEvent) => void, done: (cancelled: boolean) => void) => { const end = (e: PointerEvent | KeyboardEvent) => { if ('key' in e) { if (e.key !== 'Escape') return; e.stopPropagation(); e.preventDefault(); } window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); window.removeEventListener('keydown', end, true); done('key' in e || e.type === 'pointercancel'); }; window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end); window.addEventListener('keydown', end, true); };
    const open = (cell: TableCell) => { setCells(single(cell.r, cell.c)); setEdit({ r: cell.r, c: cell.c, value: shownAt(cell.r, cell.c) ?? cell.text }); };
    const down = (e: React.PointerEvent) => {
        if (e.button === 1) return; e.stopPropagation(); if (e.button) return;
        save();
        if (!range && !e.shiftKey) { onMove(e); return; }
        const cell = hit(e), from = e.shiftKey && range ? { r: range.r1, c: range.c1 } : { r: cell.r, c: cell.c };
        setCells({ r1: from.r, c1: from.c, r2: cell.r, c2: cell.c });
        drag(ev => { const to = hit(ev); setCells({ r1: from.r, c1: from.c, r2: to.r, c2: to.c }); }, () => undefined);
    };
    const step = (dr: number, dc: number, extend?: boolean) => {
        const cell = extend ? focusCell : anchor; if (!cell) return;
        const to = ownerOf(cells, Math.max(0, Math.min(R - 1, dr > 0 ? cell.r + cell.rs : cell.r + dr)), Math.max(0, Math.min(C - 1, dc > 0 ? cell.c + cell.cs : cell.c + dc))) || cell;
        setCells(extend && range ? { ...range, r2: to.r, c2: to.c } : single(to.r, to.c));
    };
    const tab = (back: boolean) => {
        if (!anchor) return; const i = cells.indexOf(anchor) + (back ? -1 : 1), body = R - (t.footer ? 1 : 0);
        if (i >= cells.length || (!back && t.footer && cells[i].r >= body)) { const at = body; if (changeTable(room, node.id, now => insertRow(now, at))) setCells(single(at, 0)); return; }
        if (cells[i]) setCells(single(cells[i].r, cells[i].c));
    };
    const key = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        const mod = e.ctrlKey || e.metaKey, act = (go: () => void) => { e.preventDefault(); e.stopPropagation(); go(); }, arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }, arrow = arrows[e.key];
        if (e.nativeEvent.isComposing) { e.stopPropagation(); return; }
        if (edit) {
            if (e.key === 'Enter' && !e.shiftKey && !e.altKey) act(() => { save(); step(1, 0); });
            else if (e.key === 'Tab') act(() => { save(); tab(e.shiftKey); });
            else if (e.key === 'Escape') act(() => setEdit(null));
            else if (arrow && edit.quick && !e.shiftKey) act(() => { save(); step(...arrow); });
            else e.stopPropagation();
            return;
        }
        if (!range || !box) return;
        if (mod) { const k = e.key.toLowerCase(); if (k === 'a') act(() => setCells(whole(t))); else if (k === 'b' || k === 'i') act(() => { const name = k === 'b' ? 'bold' : 'italic', on = !anchor?.[name]; run(now => ({ ...lookCells(now, box, { [name]: on }), range: undefined })); }); else if (['c', 'x', 'v'].includes(k)) e.stopPropagation(); return; }
        if (arrow) act(() => step(arrow[0], arrow[1], e.shiftKey));
        else if (e.key === 'Tab') act(() => tab(e.shiftKey));
        else if (e.key === 'Enter' || e.key === 'F2') act(() => anchor && open(anchor));
        else if (e.key === 'Delete' || e.key === 'Backspace') act(() => run(now => ({ ...clearCells(now, box), range: undefined })));
        else if (e.key === 'Escape') act(() => { setCells(null); field.current?.blur(); });
        else if (e.key.length === 1 || e.key === 'Dead' || e.key === 'Process') e.stopPropagation();
    };
    const copy = (e: React.ClipboardEvent) => { e.stopPropagation(); if (edit || !box) return; e.preventDefault(); e.clipboardData.setData('text/plain', cellsText(t, box)); if (e.type === 'cut') run(now => ({ ...clearCells(now, box), range: undefined })); };
    const paste = (e: React.ClipboardEvent) => { if (edit) { e.stopPropagation(); return; } const text = e.clipboardData.getData('text/plain'); if (!text.trim() || !box) return; e.preventDefault(); e.stopPropagation(); pasteCells(run, box, text); };
    /** Divisórias: a coluna cede espaço à vizinha; a linha aumenta a tabela. */
    const divide = (e: React.PointerEvent, axis: 'x' | 'y', i: number) => {
        e.stopPropagation(); e.preventDefault(); save();
        const before = room.latest.current!, start = axis === 'x' ? e.clientX : e.clientY, sizes = (axis === 'x' ? xs : ys).slice(1).map((v, k) => v - (axis === 'x' ? xs : ys)[k]); let last = before;
        drag(ev => {
            const moved = ((axis === 'x' ? ev.clientX : ev.clientY) - start) / z, next = [...sizes];
            if (axis === 'x') { const d = Math.max(24 - sizes[i - 1], Math.min(sizes[i] - 24, moved)); next[i - 1] += d; next[i] -= d; } else next[i - 1] = Math.max(16, sizes[i - 1] + moved);
            last = { ...before, nodes: before.nodes.map(n => (n.id === node.id ? { ...n, ...(axis === 'y' ? { h: next.reduce((a, b) => a + b, 0) } : {}), table: { ...n.table!, [axis === 'x' ? 'widths' : 'heights']: next.map(v => Math.round(v * 10) / 10) } } : n)) }; room.preview(last);
        }, cancelled => (cancelled || last === before ? room.cancel() : room.commit(last)));
    };
    const pull = (e: React.PointerEvent) => {
        if (!box) return; e.stopPropagation(); e.preventDefault(); let to: CellRange | null = null;
        drag(ev => { const p = local(ev), cell = hit(ev), dy = p.y - ys[box.r2 + 1], dx = p.x - xs[box.c2 + 1]; to = dy <= 0 && dx <= 0 ? null : dy >= dx ? { ...box, r2: Math.max(box.r2, cell.r + cell.rs - 1) } : { ...box, c2: Math.max(box.c2, cell.c + cell.cs - 1) }; setFill(to); }, cancelled => { setFill(null); if (to && !cancelled) { const end = to; run(now => fillCells(now, box, end)); } });
    };
    const pick = (e: React.PointerEvent, axis: 'x' | 'y', i: number) => { e.stopPropagation(); if (e.button) return; save(); const all = whole(t); setCells(axis === 'x' ? { ...all, c1: e.shiftKey && range ? range.c1 : i, c2: i } : { ...all, r1: e.shiftKey && range ? range.r1 : i, r2: i }); };
    const menu = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); save(); const cell = hit(e); if (!box || cell.r < box.r1 || cell.r > box.r2 || cell.c < box.c1 || cell.c > box.c2) setCells(single(cell.r, cell.c)); onMenu({ x: e.clientX, y: e.clientY }); };
    const rect = (a: CellRange): React.CSSProperties => ({ left: xs[a.c1] * z, top: ys[a.r1] * z, width: (xs[a.c2 + 1] - xs[a.c1]) * z, height: (ys[a.r2 + 1] - ys[a.r1]) * z }), stop = (e: React.PointerEvent) => e.stopPropagation(), writingCell = edit && ownerOf(cells, edit.r, edit.c), place = writingCell || anchor;
    return <div ref={layer} data-table-layer="" className={`lzt${range ? ' on' : ''}`} style={{ transform: `translate(${at.x}px,${at.y}px)`, width: node.w * z, height: node.h * z }} onPointerDown={down} onMouseDown={e => { if (e.target !== field.current) e.preventDefault(); }} onDoubleClick={e => { e.stopPropagation(); if (e.target !== field.current) open(hit(e)); }} onContextMenu={menu}>
        {xs.slice(1, -1).map((x, i) => <i key={`x${i}`} className="lzt-div x" style={{ left: x * z }} title="Arraste para mudar a largura" onPointerDown={e => divide(e, 'x', i + 1)} onDoubleClick={e => { e.stopPropagation(); run(now => ({ table: { ...now, widths: undefined } })); }} />)}
        {ys.slice(1).map((y, i) => <i key={`y${i}`} className="lzt-div y" style={{ top: y * z }} title="Arraste para mudar a altura" onPointerDown={e => divide(e, 'y', i + 1)} onDoubleClick={e => e.stopPropagation()} />)}
        {(['t', 'r', 'b', 'l'] as const).map(side => <i key={side} className={`lzt-edge ${side}`} title="Arraste para mover a tabela" onPointerDown={e => { save(); onMove(e); }} onDoubleClick={e => e.stopPropagation()} />)}
        {box && <div className="lzt-sel" style={rect(box)}>{!edit && <span className="lzt-fill" title="Arraste para preencher; clique duas vezes para preencher até o fim" onPointerDown={pull} onDoubleClick={e => { e.stopPropagation(); run(now => fillCells(now, box, { ...box, r2: R - 1 - (now.footer ? 1 : 0) })); }} />}</div>}
        {fill && <div className="lzt-sel dash" style={rect(fill)} />}
        {place && <div className={`lzt-field${edit ? ' on' : ''}`} style={{ left: place.x * z, top: place.y * z, width: place.w * z, minHeight: place.h * z, background: edit ? place.bg || paper : undefined }} onPointerDown={e => { if (edit) e.stopPropagation(); }}>
            <textarea ref={field} data-cell-input={edit ? 'edit' : 'idle'} rows={1} spellCheck lang="pt-BR" aria-label={`Linha ${place.r + 1}, coluna ${place.c + 1}`} value={edit?.value ?? ''} onChange={e => setEdit(edit ? { ...edit, value: e.target.value } : { r: place.r, c: place.c, value: e.target.value, quick: true })} onKeyDown={key} onCopy={copy} onCut={copy} onPaste={paste} onBlur={save}
                style={{ fontFamily: fontStack(place.font || node.font), fontSize: place.size * z, lineHeight: 1.25, fontWeight: place.bold ? 700 : 400, fontStyle: place.italic ? 'italic' : undefined, textAlign: place.align, color: place.color, padding: `0 ${10 * z}px` }} /></div>}
        {xs.slice(1).map((x, i) => <button key={`c${i}`} type="button" tabIndex={-1} className={`lzt-grip x${box && box.c1 <= i && box.c2 >= i ? ' on' : ''}${t.auto?.some(f => f.c === i) ? ' fx' : ''}`} style={{ left: xs[i] * z + 2, width: Math.max(4, (x - xs[i]) * z - 4) }} aria-label={`Selecionar coluna ${i + 1}`} title="Selecionar a coluna" onPointerDown={e => pick(e, 'x', i)} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); setCells({ ...whole(t), c1: i, c2: i }); onMenu({ x: e.clientX, y: e.clientY }); }} />)}
        {ys.slice(1).map((y, i) => <button key={`r${i}`} type="button" tabIndex={-1} className={`lzt-grip y${box && box.r1 <= i && box.r2 >= i ? ' on' : ''}`} style={{ top: ys[i] * z + 2, height: Math.max(4, (y - ys[i]) * z - 4) }} aria-label={`Selecionar linha ${i + 1}`} title="Selecionar a linha" onPointerDown={e => pick(e, 'y', i)} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); setCells({ ...whole(t), r1: i, r2: i }); onMenu({ x: e.clientX, y: e.clientY }); }} />)}
        {C < MAX_COLS && xs.map((x, i) => <button key={`ic${i}`} type="button" tabIndex={-1} className="lzt-ins x" style={{ left: x * z }} aria-label={`Inserir coluna na posição ${i + 1}`} title="Inserir coluna aqui" onPointerDown={stop} onClick={() => { save(); run(now => insertColumn(now, i)); }}><Plus size={11} /></button>)}
        {R < MAX_ROWS && ys.map((y, i) => (i || t.noHead) && !(t.footer && i === R) ? <button key={`ir${i}`} type="button" tabIndex={-1} className="lzt-ins y" style={{ top: y * z }} aria-label={`Inserir linha na posição ${i + 1}`} title="Inserir linha aqui" onPointerDown={stop} onClick={() => { save(); run(now => insertRow(now, i)); }}><Plus size={11} /></button> : null)}
        {C < MAX_COLS && <button type="button" tabIndex={-1} className="lzt-add x" aria-label="Acrescentar coluna" title="Acrescentar coluna" onPointerDown={stop} onClick={() => { save(); run(now => insertColumn(now, now.columns.length)); }}><Plus size={13} /></button>}
        {R < MAX_ROWS && <button type="button" tabIndex={-1} className="lzt-add y" aria-label="Acrescentar linha" title="Acrescentar linha" onPointerDown={stop} onClick={() => { save(); run(now => insertRow(now, gridOf(now).length)); }}><Plus size={13} /></button>}
    </div>;
};
const pasteCells = (run: (change: (t: NodeTable) => TableChange) => void, box: CellRange, text: string) => { const values = parseCells(text); run(now => writeCells(now, box.r1, box.c1, values.length === 1 && values[0].length === 1 ? Array.from({ length: box.r2 - box.r1 + 1 }, () => Array.from({ length: box.c2 - box.c1 + 1 }, () => values[0][0])) : values)); };

// ---------------------------------------------------------------- opções
export interface TableActions { node: CanvasNode; range: CellRange | null; run: (change: (t: NodeTable) => TableChange) => void; patch: (patch: Partial<CanvasNode>) => void; /** Escolha do gráfico pela miniatura. */ gallery: () => void; /** Coluna calculada. */ formula: () => void; sheet: () => void }
const allOf = (a: TableActions) => a.range ? expand(a.node.table!, a.range) : whole(a.node.table!);
const inserts = (a: TableActions): MenuEntry[] => { const b = allOf(a); return [{ icon: BetweenHorizontalStart, label: 'Linha acima', run: () => a.run(t => insertRow(t, b.r1)) }, { icon: BetweenHorizontalEnd, label: 'Linha abaixo', run: () => a.run(t => insertRow(t, b.r2 + 1)) }, { icon: BetweenVerticalStart, label: 'Coluna à esquerda', run: () => a.run(t => insertColumn(t, b.c1)) }, { icon: BetweenVerticalEnd, label: 'Coluna à direita', run: () => a.run(t => insertColumn(t, b.c2 + 1)) }]; };
const deletes = (a: TableActions): MenuEntry[] => { const b = allOf(a), t = a.node.table!, rows = b.r2 - b.r1 + 1, cols = b.c2 - b.c1 + 1; return [{ icon: Rows3, label: rows > 1 ? `Excluir ${rows} linhas` : 'Excluir linha', danger: true, disabled: rows >= gridOf(t).length, run: () => a.run(now => removeRows(now, b.r1, b.r2)) }, { icon: Columns3, label: cols > 1 ? `Excluir ${cols} colunas` : 'Excluir coluna', danger: true, disabled: cols >= t.columns.length, run: () => a.run(now => removeColumns(now, b.c1, b.c2)) }]; };
const fills = (a: TableActions): MenuEntry[] => {
    const b = allOf(a), t = a.node.table!, end = gridOf(t).length - 1 - (t.footer ? 1 : 0), keep = (change: TableChange): TableChange => ({ ...change, range: undefined });
    // Com um intervalo marcado, a primeira linha ou coluna é a origem; com uma célula só, vai até o fim.
    return [{ icon: ArrowDownToLine, label: 'Preencher para baixo', disabled: b.r1 >= end, run: () => a.run(now => keep(fillCells(now, b.r2 > b.r1 ? { ...b, r2: b.r1 } : b, { ...b, r2: b.r2 > b.r1 ? b.r2 : end }))) }, { icon: ArrowRightToLine, label: 'Preencher para a direita', disabled: b.c1 >= t.columns.length - 1, run: () => a.run(now => keep(fillCells(now, b.c2 > b.c1 ? { ...b, c2: b.c1 } : b, { ...b, c2: b.c2 > b.c1 ? b.c2 : t.columns.length - 1 }))) }, { icon: Eraser, label: 'Limpar o conteúdo', run: () => a.run(now => keep(clearCells(now, b))) }];
};
const sorts = (a: TableActions): MenuEntry[] => { const b = allOf(a); return [{ icon: ArrowDownAZ, label: 'Crescente', run: () => a.run(t => sortRows(t, b.c1, true)) }, { icon: ArrowUpAZ, label: 'Decrescente', run: () => a.run(t => sortRows(t, b.c1, false)) }]; };
export const tableMenu = (a: TableActions): (MenuEntry | null)[] => {
    const t = a.node.table!, b = allOf(a), joined = merged(t, b), copy = (cut: boolean) => { void navigator.clipboard?.writeText(cellsText(t, b)).catch(() => undefined); if (cut) a.run(now => ({ ...clearCells(now, b), range: undefined })); };
    return [...(a.range ? [{ icon: Copy, label: 'Copiar células', keys: 'Ctrl C', run: () => copy(false) }, { icon: Scissors, label: 'Recortar células', keys: 'Ctrl X', run: () => copy(true) }, { icon: ClipboardPaste, label: 'Colar nas células', keys: 'Ctrl V', run: () => void navigator.clipboard?.readText().then(text => text && pasteCells(a.run, b, text), () => undefined) }, null] : []),
        { icon: Plus, label: 'Inserir', items: inserts(a) }, ...(a.range ? [{ icon: Trash2, label: 'Excluir linhas ou colunas', items: deletes(a) }, ...(b.r1 !== b.r2 || b.c1 !== b.c2 || joined ? [joined ? { icon: TableCellsSplit, label: 'Separar células', run: () => a.run(now => splitCells(now, b)) } : { icon: TableCellsMerge, label: 'Mesclar células', run: () => a.run(now => mergeCells(now, b)) }] : []), { icon: ArrowDownToLine, label: 'Preencher', items: fills(a) }, { icon: ArrowDownAZ, label: 'Ordenar por esta coluna', items: sorts(a) }] : []),
        { icon: ChartColumn, label: 'Gerar gráfico', run: a.gallery }, { icon: SquareFunction, label: 'Coluna com fórmula', run: a.formula }, { icon: Sheet, label: 'Abrir como planilha', run: a.sheet }, null];
};
const ItemList: React.FC<{ items: MenuEntry[]; close: () => void }> = ({ items, close }) => <div className="menu">{items.map(item => <button key={item.label} type="button" className={`menu-item${item.danger ? ' danger' : ''}`} disabled={item.disabled} onClick={() => { close(); item.run?.(); }}>{item.icon && <item.icon size={16} />}<span className="grow">{item.label}</span></button>)}</div>;
const LookPick: React.FC<{ table: NodeTable; color: string; onPick: (look: NonNullable<NodeTable['look']>) => void }> = ({ table, color, onPick }) => <div className="lzt-looks">{TABLE_LOOKS.map(([id, label]) => <button key={id} type="button" aria-label={label} title={label} className={(table.look || 'lines') === id ? 'on' : ''} onClick={() => onPick(id)}><svg viewBox="0 0 90 56" dangerouslySetInnerHTML={{ __html: nodeSvg({ id, kind: 'table', x: 0, y: 0, w: 90, h: 56, color, textColor: '#334155', fontSize: 9, table: { columns: ['Aa', '12'], rows: [['Bb', '34'], ['Cc', '56'], ['Dd', '78']], look: id } }, { scope: `lk${id}` }) }} /><small>{label}</small></button>)}</div>;
const setHead = (t: NodeTable, on: boolean): TableChange => ({ table: { ...t, noHead: on ? undefined : true } });
export const TableBar: React.FC<{ a: TableActions; palette: { style: DeckStyle; brand?: string[]; used?: string[] }; brandFonts?: string[]; onFont: () => void }> = ({ a, palette, brandFonts, onFont }) => {
    const { node, range } = a, t = node.table!, box = allOf(a), at = range && ownerOf(tableLayout(node).cells, Math.min(range.r1, gridOf(t).length - 1), Math.min(range.c1, t.columns.length - 1)), look = (patch: Partial<CellLook>) => a.run(now => ({ ...lookCells(now, box, patch), range: undefined })), joined = merged(t, box), many = box.r1 !== box.r2 || box.c1 !== box.c2;
    return <>
        {range && at ? <><ColorButton icon={PaintBucket} label="Cor da célula" value={at.bg || 'transparent'} none {...palette} onPick={color => look({ bg: color === 'transparent' ? undefined : color })} alpha={at.bgAlpha} onAlpha={at.bg ? v => look({ bgAlpha: v, bg: at.bg }) : undefined} /><ColorButton icon={Baseline} label="Cor do texto" value={at.color} {...palette} onPick={color => look({ color })} /><FontPicker value={at.font || node.font || 'Nunito'} style={palette.style} brand={brandFonts} onUpload={onFont} onPick={font => look({ font: font === (node.font || 'Nunito') ? undefined : font })} /><SizeBox value={Math.round(at.size)} onChange={size => look({ size })} />
            <Tb icon={Bold} label="Negrito (Ctrl+B)" on={at.bold} onClick={() => look({ bold: !at.bold })} /><Tb icon={Italic} label="Itálico (Ctrl+I)" on={at.italic} onClick={() => look({ italic: !at.italic || undefined })} />
            {([['left', AlignLeft, 'À esquerda'], ['center', AlignCenter, 'Centralizado'], ['right', AlignRight, 'À direita']] as const).map(([id, Icon, label]) => <Tb key={id} icon={Icon} label={label} on={at.align === id} onClick={() => look({ align: id })} />)}<Sep />
            {(many || joined) && <Tb icon={joined ? TableCellsSplit : TableCellsMerge} label={joined ? 'Separar células' : 'Mesclar células'} text={joined ? 'Separar' : 'Mesclar'} onClick={() => a.run(now => (joined ? splitCells(now, box) : mergeCells(now, box)))} />}
            <PopButton label="Inserir linha ou coluna" className="tb wide" content={close => <ItemList items={inserts(a)} close={close} />}><Plus size={16} /><span>Inserir</span></PopButton><PopButton label="Excluir linha ou coluna" className="tb" content={close => <ItemList items={deletes(a)} close={close} />}><Trash2 size={16} /></PopButton>
            <PopButton label="Preencher e ordenar" className="tb wide" content={close => <ItemList items={[...fills(a), ...sorts(a).map(item => ({ ...item, label: `Ordem ${item.label.toLowerCase()}` }))]} close={close} />}><ArrowDownToLine size={16} /><span>Preencher</span></PopButton></>
            : <><ColorButton label="Cor do cabeçalho" value={node.color} {...palette} onPick={color => a.patch({ color, role: undefined })} /><FontPicker value={node.font || 'Nunito'} style={palette.style} brand={brandFonts} onUpload={onFont} onPick={font => a.patch({ font, fontRole: undefined, ...(t.cells ? { table: { ...t, cells: Object.fromEntries(Object.entries(t.cells).map(([key, v]) => [key, { ...v, font: undefined }])) } } : {}) })} /><SizeBox value={node.fontSize || 18} onChange={fontSize => a.patch({ fontSize, table: { ...t, cells: t.cells && Object.fromEntries(Object.entries(t.cells).map(([key, v]) => [key, { ...v, size: undefined }])) } })} /><ColorButton icon={Baseline} label="Cor do texto" value={node.textColor || '#1f2433'} {...palette} onPick={textColor => a.patch({ textColor, textRole: undefined })} /></>}
        <Sep />
        <PopButton label="Estilo da tabela" className="tb wide" content={() => <div className="pad" style={{ width: 270 }}><LookPick table={t} color={node.color} onPick={id => a.run(now => ({ table: { ...now, look: id } }))} />
            <label className="check"><input type="checkbox" checked={!t.noHead} onChange={e => a.run(now => setHead(now, e.target.checked))} />Primeira linha é o cabeçalho</label><label className="check"><input type="checkbox" checked={Boolean(t.footer && t.sum)} onChange={e => a.run(now => setTotal({ ...now, noSum: undefined }, e.target.checked))} />Linha de total, somada sozinha</label>
            <label className="lz-range"><span>Espaço entre as células<b>{Math.round(t.gap || 0)}</b></span><input type="range" min={0} max={40} step={1} value={t.gap || 0} onChange={e => a.run(now => ({ table: { ...now, gap: Number(e.target.value) || undefined } }))} /></label>
            <div className="lz-two"><button type="button" className="menu-item" onClick={() => a.run(now => ({ table: { ...now, widths: now.columns.map(() => 1) } }))}><Columns3 size={15} />Colunas iguais</button><button type="button" className="menu-item" onClick={() => a.run(now => ({ table: { ...now, heights: undefined } }))}><Rows3 size={15} />Linhas iguais</button></div></div>}><TableProperties size={16} /><span>Estilo</span></PopButton>
        <Tb icon={SquareFunction} label="Coluna com fórmula" text="Fórmula" onClick={a.formula} /><Tb icon={ChartColumn} label="Gerar gráfico com estes dados" text="Gerar gráfico" onClick={a.gallery} />
        <Tb icon={Sheet} label="Abrir como planilha" onClick={a.sheet} />
    </>;
};

/** Ações da tabela na pílula junto dela. */
export const TableQuick: React.FC<{ a: TableActions }> = ({ a }) => {
    const t = a.node.table!, box = allOf(a), joined = Boolean(a.range) && merged(t, box), many = Boolean(a.range) && (box.r1 !== box.r2 || box.c1 !== box.c2);
    return <><PopButton label="Inserir linha ou coluna" content={close => <ItemList items={inserts(a)} close={close} />}><BetweenHorizontalEnd size={17} /></PopButton>{(many || joined) && <Tb icon={joined ? TableCellsSplit : TableCellsMerge} label={joined ? 'Separar células' : 'Mesclar células'} onClick={() => a.run(now => (joined ? splitCells(now, box) : mergeCells(now, box)))} />}<Tb icon={SquareFunction} label="Coluna com fórmula" onClick={a.formula} /><Tb icon={ChartColumn} label="Gerar gráfico" onClick={a.gallery} /></>;
};

// ---------------------------------------------------------------- criar e editar em planilha
const Pages: React.FC<{ rows: string[][]; head: boolean; locked: number; /** Colunas calculadas e a fórmula de cada uma. */ auto: Map<number, string>; onFormula: (c: number, text?: string) => void; onChange: (rows: string[][]) => void }> = ({ rows, head, locked, auto, onFormula, onChange }) => {
    const paste = (e: React.ClipboardEvent, r: number, c: number) => { const text = e.clipboardData.getData('text/plain'); if (!/[\t\n]/.test(text.trim())) return; e.preventDefault(); const cells = parseCells(text), width = Math.min(MAX_COLS, Math.max(rows[0].length, c + Math.max(...cells.map(row => row.length)))), height = Math.min(MAX_ROWS, Math.max(rows.length, r + cells.length)); onChange(Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => cells[i - r]?.[j - c] ?? rows[i]?.[j] ?? ''))); };
    const key = (e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => { const by = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!by) return; e.preventDefault(); e.currentTarget.closest('table')?.querySelector<HTMLInputElement>(`[data-cell="${r + by}-${c}"]`)?.focus(); };
    return <div className="lz-grid lzt-sheet"><table aria-label="Conteúdo da tabela"><tbody>{rows.map((row, r) => <tr key={r} className={(!r && head) || r === locked ? 'head' : ''}>{row.map((cell, c) => { const fixed = auto.has(c) && r !== locked && !(head && !r); return <td key={c} className={fixed ? 'fx' : ''}><input readOnly={fixed} title={fixed ? `= ${auto.get(c)}` : undefined} onDoubleClick={() => { if (fixed) onFormula(c); }} onBlur={e => { const text = e.target.value.trim(); if (!fixed && r !== locked && !(head && !r) && text.startsWith('=') && text.length > 1) onFormula(c, text); }} data-cell={`${r}-${c}`} aria-label={`Linha ${r + 1}, coluna ${c + 1}`} placeholder={!r && head ? `Coluna ${c + 1}` : ''} value={cell} onChange={e => onChange(rows.map((line, i) => (i === r ? line.map((v, j) => (j === c ? e.target.value : v)) : line)))} onPaste={e => paste(e, r, c)} onKeyDown={e => key(e, r, c)} /></td>; })}</tr>)}</tbody></table></div>;
};
const Count: React.FC<{ label: string; value: number; min: number; max: number; onChange: (v: number) => void }> = ({ label, value, min, max, onChange }) => <span className="lzt-count"><span>{label}</span><span className="lz-size"><button type="button" aria-label={`Menos ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button><input aria-label={label} inputMode="numeric" value={value} onChange={e => { const v = Number(e.target.value.replace(/\D/g, '')); if (v >= min) onChange(Math.min(max, v)); }} /><button type="button" aria-label={`Mais ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button></span></span>;
export const TableDialog: React.FC<{ node?: CanvasNode; style: DeckStyle; brand?: string[]; onClose: () => void; /** `chart`: abrir a escolha do gráfico em seguida. */ onApply: (node: CanvasNode, chart?: boolean) => void }> = ({ node, style, brand, onClose, onApply }) => {
    const [model, setModel] = useState('blank'), [draft, setDraft] = useState<CanvasNode>(() => node || { id: uid('n'), kind: 'table', x: 0, y: 0, w: 760, h: 240, color: style.accent, role: 'accent', textColor: style.ink, textRole: 'ink', font: style.body, fontRole: 'body', fontSize: 20, table: TABLE_MODELS[0].table });
    const [hover, setHover] = useState<[number, number] | null>(null), t = draft.table!, grid = gridOf(t), body = grid.length - (t.footer ? 1 : 0), set = (table: NodeTable) => setDraft({ ...draft, table });
    /** Muda o tamanho sem perder o que já foi escrito. */
    const size = (rows: number, cols: number) => { let next = t; while (next.columns.length < cols) next = insertColumn(next, next.columns.length).table; if (next.columns.length > cols) next = removeColumns(next, cols, next.columns.length - 1).table; const now = () => gridOf(next).length - (next.footer ? 1 : 0); while (now() < rows) next = insertRow(next, now()).table; if (now() > rows) next = removeRows(next, rows, now() - 1).table; set(next); };
    const host = useCanvasHost(), [formula, setFormulaAt] = useState<number | null>(null), write = (c: number, text?: string) => { if (text === undefined) { setFormulaAt(c); return; } const { expr, error } = parseFormula(text, t.columns), loop = expr && loops((t.auto || []).filter(f => f.c !== c), c, expr); if (error || loop) { host.toast('warning', 'Fórmula não aplicada', error || 'A coluna não pode usar o próprio resultado.'); return; } const clean = grid.map((row, r) => (r ? row.map((v, i) => (i === c && v.startsWith('=') ? '' : v)) : row)); set(setFormula(withGrid(t, clean), c, expr).table); };
    const done = (chart?: boolean) => { const made = node ? withTable(node, t) : { ...draft, w: Math.min(1100, Math.max(420, t.columns.length * 190)), h: Math.min(620, grid.length * 54) }; onClose(); onApply({ ...made, color: draft.color, role: draft.role }, chart); };
    const preview = useMemo(() => nodeSvg({ ...draft, x: 0, y: 0, rot: undefined, w: 420, h: Math.max(90, Math.min(300, grid.length * 34)), fontSize: 14, table: { ...t, heights: undefined, columns: t.noHead ? t.columns : t.columns.map((c, i) => c || `Coluna ${i + 1}`) } }, { scope: 'tbl' }), [draft]), tall = Math.max(90, Math.min(300, grid.length * 34));
    const lit = hover || [body, t.columns.length];
    if (formula !== null) return <FormulaDialog node={draft} column={formula < 0 ? undefined : formula} paper={style.bg} onClose={() => setFormulaAt(null)} onApply={change => set(change(t).table)} />;
    return <Modal open onClose={onClose} width={980} title={node ? 'Tabela em planilha' : 'Nova tabela'} footer={<><span className="grow muted small">Cole direto do Excel ou do Google Planilhas em qualquer célula.</span><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button type="button" className="btn ghost" disabled={!t.rows.some(row => row.some(v => v.trim()))} onClick={() => done(true)}><ChartColumn size={15} />{node ? 'Aplicar e gerar gráfico' : 'Criar com gráfico'}</button><button type="button" className="btn primary" onClick={() => done()}>{node ? 'Aplicar' : 'Criar tabela'}</button></>}>
        <div className="lz-chartbox"><div>
            {!node && <div className="lzt-models" role="group" aria-label="Modelo">{TABLE_MODELS.map(m => <button key={m.id} type="button" className={model === m.id ? 'on' : ''} onClick={() => { setModel(m.id); set({ ...m.table, look: t.look }); }}><Table2 size={14} />{m.label}</button>)}</div>}
            <div className="row wrap" style={{ gap: 14, alignItems: 'flex-start' }}>{!node && <div className="lzt-size" onMouseLeave={() => setHover(null)} role="group" aria-label="Tamanho da tabela">{Array.from({ length: 8 }, (_, r) => Array.from({ length: 10 }, (_, c) => <button key={`${r}-${c}`} type="button" tabIndex={-1} aria-label={`${r + 1} linhas por ${c + 1} colunas`} className={r < lit[0] && c < lit[1] ? 'on' : ''} onMouseEnter={() => setHover([r + 1, c + 1])} onClick={() => size(r + 1, c + 1)} />))}</div>}
                <div className="stack" style={{ gap: 8 }}><Count label="Linhas" value={body} min={1} max={MAX_ROWS - 1} onChange={v => size(v, t.columns.length)} /><Count label="Colunas" value={t.columns.length} min={1} max={MAX_COLS} onChange={v => size(body, v)} /></div>
                <div className="stack" style={{ gap: 8 }}><label className="check"><input type="checkbox" checked={!t.noHead} onChange={e => set(setHead(t, e.target.checked).table)} />Cabeçalho</label><label className="check"><input type="checkbox" checked={Boolean(t.sum && t.footer)} onChange={e => set(setTotal(t, e.target.checked).table)} /><Sigma size={14} />Linha de total</label><button type="button" className="btn ghost sm" disabled={t.columns.length < 2} onClick={() => setFormulaAt(-1)}><SquareFunction size={15} />Coluna com fórmula</button></div></div>
            <Pages rows={grid} head={!t.noHead} locked={t.footer ? grid.length - 1 : -1} auto={new Map((t.auto || []).map(f => [f.c, formulaText(f.expr, t.columns)]))} onFormula={write} onChange={rows => set(withGrid(t, rows))} />
        </div><div><div className="lzt-preview" style={{ background: style.bg }}><svg viewBox={`-10 -10 440 ${tall + 20}`} dangerouslySetInnerHTML={{ __html: preview }} /></div>
            <p className="field-label">Estilo</p><LookPick table={t} color={draft.color} onPick={look => set({ ...t, look })} />
            <p className="field-label">Cor</p><div className="color-row">{[...new Set([style.accent, style.accent2, style.ink, style.muted, ...(brand || [])].map(c => c.toLowerCase()))].map(c => <button key={c} type="button" className={`color-dot${draft.color.toLowerCase() === c ? ' on' : ''}`} style={{ background: c, color: readable(c) }} aria-label={`Cor ${c}`} onClick={() => setDraft({ ...draft, color: c, role: c === style.accent.toLowerCase() ? 'accent' : undefined })} />)}</div></div></div>
    </Modal>;
};
