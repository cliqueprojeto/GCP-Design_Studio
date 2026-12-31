/** Identificador curto e aleatório, no navegador e no servidor. */
export function uid(prefix = ''): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(10));
  return prefix + Array.from(bytes, x => x.toString(36).padStart(2, '0')).join('').slice(0, 16);
}
