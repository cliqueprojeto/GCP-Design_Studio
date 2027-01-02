import React, { useEffect, useMemo, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { pageLinkHref } from '../Docs/page/pageLinks';
import type { PagePreview } from './canvas/draw';
import { addCustomFonts } from './canvas/fonts';
import { Show } from './canvas/Show';
import { canvasOf, pagePreviews, readLibrary } from './canvas/store';
import type { DeckDoc } from './deckStore';

/** Apresenta uma apresentação gravada, ou as molduras de uma Lousa, sem abrir o editor. */
const DeckPresentation: React.FC<{ deck: Pick<DeckDoc, 'title' | 'content' | 'deck' | 'canvas'> & { institutionId?: string }; userId?: string; onClose: () => void }> = ({ deck, userId = '', onClose }) => {
    const { addToast } = useToast();
    // Retrato do momento em que começou: edições de colegas não interrompem quem apresenta.
    const data = useMemo(() => canvasOf(deck), []); // eslint-disable-line react-hooks/exhaustive-deps
    const [pages, setPages] = useState<Map<string, PagePreview> | null>(null);
    useEffect(() => {
        let alive = true;
        const ids = [...new Set(data.nodes.map(n => n.pageId || '').filter(Boolean))];
        const fonts = deck.institutionId ? readLibrary(deck.institutionId).then(library => addCustomFonts(library.fonts)).catch(() => undefined) : undefined;
        addCustomFonts(data.fonts || []);
        void Promise.all([ids.length ? pagePreviews(ids, userId) : new Map<string, PagePreview>(), fonts]).then(([list]) => { if (alive) setPages(list); });
        return () => { alive = false; };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return pages && <Show data={data} title={deck.title || 'Apresentação'} pages={pages} host={{ userId, openPage: id => { window.open(pageLinkHref(id), '_blank', 'noopener'); }, toast: (type, title, message) => addToast({ type, title, message }) }} onClose={onClose} />;
};
export default DeckPresentation;
