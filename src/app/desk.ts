/** Lado da janela do conector do Claude: lê, altera e desenha a apresentação aberta. */
import { commitRoom, readRoom } from '../engine/services/YjsFirebaseProvider';

const answer = (id: string, run: () => unknown) => { void (async () => { try { window.studio.reply(id, { value: await run() }); } catch (error) { window.studio.reply(id, { error: (error as Error).message || 'Não foi possível concluir.' }); } })(); };
export const startDesk = () => {
    window.studio.on('room:read', ({ id, reply }) => answer(reply, () => readRoom(id)));
    window.studio.on('room:commit', ({ id, next, reply }) => answer(reply, () => commitRoom(id, next)));
    window.studio.on('room:render', ({ content, slide, reply }) => answer(reply, async () => {
        const [{ bundle, rasterize }, { slideMarkup }, { framesOf, slideItems }, { readLibrary }, { addCustomFonts }] = await Promise.all([
            import('../engine/components/workspace/Presentations/canvas/draw'), import('../engine/components/workspace/Presentations/canvas/Thumb'), import('../engine/components/workspace/Presentations/canvas/geometry'),
            import('../engine/components/workspace/Presentations/canvas/store'), import('../engine/components/workspace/Presentations/canvas/fonts'),
        ]);
        addCustomFonts((await readLibrary('local')).fonts);
        const frame = framesOf(content.nodes)[slide - 1]; if (!frame) throw new Error('Slide não encontrado.');
        const pack = await bundle([frame, ...slideItems(content.nodes, frame)]), k = Math.min(1, 1600 / Math.max(frame.w, frame.h)), size = { w: Math.round(frame.w * k), h: Math.round(frame.h * k) };
        const canvas = await rasterize(slideMarkup(content.nodes, content.edges || [], frame, pack.ctx, pack.css, size), size.w, size.h);
        return canvas.toDataURL('image/png').split(',')[1];
    }));
};
