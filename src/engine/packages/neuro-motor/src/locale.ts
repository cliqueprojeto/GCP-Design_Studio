/** Idioma dos formatos. O aplicativo que usa o pacote pode trocar; o padrão é português do Brasil. */
let locale = 'pt-BR';

export const appLocale = (): string => locale;
export const setAppLocale = (value: string) => { locale = value || 'pt-BR'; };
