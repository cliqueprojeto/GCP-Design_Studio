import type * as Y from 'yjs';
/** Não há histórico remoto: a sala começa sempre pelo documento gravado. */
export const syncFromRemote = async (_docId: string, _ydoc: Y.Doc, _origin: unknown, _ownerId?: string, _compact?: boolean): Promise<boolean> => false;
