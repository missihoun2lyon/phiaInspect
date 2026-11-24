/** Adresses des écrans d'un dossier, construites en un seul endroit. */
export const dossierHref = (id: string, tab = '') => `/dossier/${encodeURIComponent(id)}${tab ? `/${tab}` : ''}`;

export function constatHref(id: string, o: { findingId?: string; favorite?: number } = {}): string {
  const q: string[] = [];
  if (o.findingId) q.push(`findingId=${encodeURIComponent(o.findingId)}`);
  if (o.favorite != null) q.push(`favorite=${o.favorite}`);
  return `${dossierHref(id, 'constat')}${q.length ? `?${q.join('&')}` : ''}`;
}
