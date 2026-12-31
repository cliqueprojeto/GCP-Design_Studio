/**
 * Fontes da Lousa servidas pelo próprio sistema (`public/lousa/fonts`, copiadas do pacote da biblioteca), em vez de um
 * servidor externo. Precisa ser importado antes da biblioteca. Ao atualizar o pacote, copie as fontes de novo.
 */
if (typeof window !== 'undefined') (window as any).EXCALIDRAW_ASSET_PATH ||= '/lousa/';
export {};
