import type { Page } from './types';

/** IDs de páginas citadas por [[links]] dentro de um documento. */
export function outgoingLinks(p: Page): string[] {
  const set = new Set<string>();
  const walk = (n: any) => {
    if (!n) return;
    if (n.type === 'pageLink' && n.attrs?.id) set.add(n.attrs.id);
    if (n.type === 'dbView' && n.attrs?.pageId) set.add(n.attrs.pageId);
    if (n.marks) for (const m of n.marks) if (m.type === 'link' && m.attrs?.href?.startsWith('gcp://page/')) set.add(m.attrs.href.slice(11));
    // Botões e cartões com link para outra página também contam como ligação.
    if ((n.type === 'buttons' || n.type === 'cards') && Array.isArray(n.attrs?.items))
      for (const it of n.attrs.items) if (it?.link?.type === 'page' && it.link.target) set.add(it.link.target);
    n.content?.forEach(walk);
  };
  walk(p.content);
  // tarefas/registros com campo Neuro Links apontam para outras páginas
  if (p.db) for (const pr of p.db.properties) if (pr.type === 'relation') for (const r of p.db.rows) for (const id of r.cells[pr.id] || []) set.add(id);
  if (p.canvas) for (const n of p.canvas.nodes) {
    if (n.pageId) set.add(n.pageId);
    if (n.link?.type === 'page' && n.link.target) set.add(n.link.target);
  }
  return [...set];
}

/** Ligações desenhadas no Quadro entre dois cartões de página: [origem, destino]. */
export function boardLinks(p: Page): [string, string][] {
  if (!p.canvas) return [];
  const byNode = new Map(p.canvas.nodes.filter((n) => n.pageId).map((n) => [n.id, n.pageId!]));
  const out: [string, string][] = [];
  for (const e of p.canvas.edges) {
    const a = byNode.get(e.from), b = byNode.get(e.to);
    if (a && b && a !== b) out.push([a, b]);
  }
  return out;
}

export function backlinks(pages: Page[], id: string): Page[] {
  return pages.filter((p) => p.id !== id && outgoingLinks(p).includes(id));
}

/** Texto sem acentos e em minúsculas, para busca. */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
