/** Adresses des écrans d'un dossier, construites en un seul endroit. */
export const dossierHref = (id: string, tab = '') => `/dossier/${encodeURIComponent(id)}${tab ? `/${tab}` : ''}`;

/**
 * Fiche constat. `findingId` : modification. `favorite` : nouveau constat prérempli par un favori.
 * `copyOf` : nouveau constat repris d'un autre, placé à l'emplacement sélectionné (`from: 'here'`, « Même défaut ici »)
 * ou au départ à l'emplacement du constat d'origine (`from: 'source'`, « Copier vers… »).
 */
export function constatHref(id: string, o: { findingId?: string; favorite?: number; copyOf?: string; from?: 'here' | 'source' } = {}): string {
  const q: string[] = [];
  if (o.findingId) q.push(`findingId=${encodeURIComponent(o.findingId)}`);
  if (o.favorite != null) q.push(`favorite=${o.favorite}`);
  if (o.copyOf) q.push(`copyOf=${encodeURIComponent(o.copyOf)}`, `from=${o.from ?? 'source'}`);
  return `${dossierHref(id, 'constat')}${q.length ? `?${q.join('&')}` : ''}`;
}
