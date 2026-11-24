/** Règles de nommage : codes libres, propositions de codes suivants, contrôle des doublons. */
import { pad } from './utils';

/** Premier code libre de la forme préfixe + numéro (C1, A01, T01…) */
export function freeCode(taken: readonly string[], prefix: string, digits: number, start = 1): string {
  let n = Math.max(1, start);
  let c: string;
  do {
    c = prefix + pad(n, digits);
    n++;
  } while (taken.includes(c));
  return c;
}

/** Code libre le plus proche d'un code existant : D401 → D402, C1 → C2, sinon « X (copie) » */
export function nextFreeLike(code: string, taken: readonly string[]): string {
  const m = code.match(/^(.*?)(\d+)$/);
  if (m) {
    let n = parseInt(m[2], 10);
    let c: string;
    do {
      n++;
      c = m[1] + pad(n, m[2].length);
    } while (taken.includes(c));
    return c;
  }
  let c = `${code} (copie)`;
  let k = 2;
  while (taken.includes(c)) c = `${code} (copie ${k++})`;
  return c;
}

/**
 * Code proposé pour la position suivante : prolonge la dernière référence saisie
 * (T02 → T03, I043 → I044), sinon applique le préfixe de l'allée ou la convention du site.
 */
export function suggestNextPositionCode(existing: readonly string[], prefix: string, digits: number): string {
  const last = existing[existing.length - 1];
  const m = last ? last.match(/^(.*?)(\d+)$/) : null;
  if (m) {
    let n = parseInt(m[2], 10);
    let c: string;
    do {
      n++;
      c = m[1] + pad(n, m[2].length);
    } while (existing.includes(c));
    return c;
  }
  return freeCode(existing, prefix, digits || 2, 1);
}

export type CodeCheck = { ok: true; value: string } | { ok: false; error: string };

/** Vérifie un code saisi : non vide, 20 caractères au plus, unique parmi ses voisins. */
export function checkCode(value: string, siblings: readonly string[], selfCode: string | null, what: string): CodeCheck {
  const v = String(value ?? '').trim();
  if (!v) return { ok: false, error: `Le code ${what} ne peut pas être vide.` };
  if (v.length > 20) return { ok: false, error: 'Code trop long (20 caractères au plus).' };
  if (v !== selfCode && siblings.includes(v)) return { ok: false, error: `Le code « ${v} » existe déjà au même endroit.` };
  return { ok: true, value: v };
}
