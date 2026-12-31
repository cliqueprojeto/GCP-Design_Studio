/** Endereço de uma página dentro do aplicativo. A casca intercepta e abre em Conteúdos. */
export const pageLinkHref = (docId: string) => `gcpds://app/index.html?pagina=${encodeURIComponent(docId)}`;
