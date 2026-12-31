/** Preenche o fundo sem travar a tela. */
import { fillHole } from './retouch';
self.onmessage = (e: MessageEvent<{ w: number; h: number; d: Uint8ClampedArray; mask: Uint8Array }>) => {
    const { w, h, d, mask } = e.data, area = fillHole({ w, h, d }, mask, done => self.postMessage({ done }));
    (self as unknown as Worker).postMessage({ area, d }, [d.buffer]);
};
