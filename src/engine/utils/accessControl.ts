/** No computador todo o conteúdo é da pessoa: não há recorte por perfil. */
export const getAllowedProjectIdsForProducer = (_user: unknown): Set<string> | null => null;
export const getScopedEventIdsForUser = (_user: unknown): Set<string> | null => null;
export const isProducerProfile = (_user: unknown) => false;
