/** Sem servidor de tempo real no computador: as salas vivem na memória (ver services/YjsFirebaseProvider). */
export const ref = (_db: unknown, path: string) => ({ path });
export const remove = async (_ref: { path: string }) => undefined;
