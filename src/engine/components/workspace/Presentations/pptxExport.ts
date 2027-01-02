/** Transições no formato do PowerPoint. */
import type { DeckTransition } from './deckModel';

const transitionXml = (kind: DeckTransition, seconds: number) => {
    if (kind === 'none') return '';
    const effect = { fly: '<p:zoom dir="in"/>', smooth: '<p:push dir="l"/>', slide: '<p:push dir="l"/>', fade: '<p:fade/>', up: '<p:push dir="u"/>', cover: '<p:cover dir="l"/>', wipe: '<p:wipe dir="r"/>', dark: '<p:fade thruBlk="1"/>', zoom: '<p:zoom dir="in"/>', iris: '<p:circle/>' }[kind];
    return `<p:transition spd="${seconds < 0.8 ? 'fast' : seconds < 1.4 ? 'med' : 'slow'}">${effect}</p:transition>`;
};
/** A transição vem depois do mapa de cores e antes das animações, como o formato exige. */
export const addTransition = (xml: string, kind: DeckTransition, seconds: number) => {
    const effect = transitionXml(kind, seconds);
    if (!effect) return xml;
    const anchor = xml.match(/<p:clrMapOvr>[\s\S]*?<\/p:clrMapOvr>|<p:clrMapOvr\s*\/>/);
    return anchor ? xml.replace(anchor[0], anchor[0] + effect) : xml.replace('</p:sld>', `${effect}</p:sld>`);
};
