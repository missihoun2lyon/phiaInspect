/**
 * Annuler et rétablir.
 *
 * Chaque modification produit un nouvel état du dossier (Immer) ; les parties non modifiées sont partagées
 * avec l'état précédent. Garder les 40 derniers états coûte donc très peu de mémoire.
 *
 * Changer la sélection (toucher une case, changer d'allée) n'est pas une action à annuler : seuls les
 * changements du contenu du dossier comptent.
 */
import { findingRef } from './findings';
import type { Finding, Inspection } from './types';
import { plural } from './utils';

export const MAX_UNDO = 40;

/** Champs qui ne comptent pas comme une modification du dossier */
const IGNORED = new Set<keyof Inspection>(['last', 'updatedAt']);

export function isUndoable(prev: Inspection, next: Inspection): boolean {
  if (prev === next) return false;
  return (Object.keys(next) as (keyof Inspection)[]).some((k) => !IGNORED.has(k) && prev[k] !== next[k]);
}

const refs = (list: Finding[]) => (list.length > 3 ? `${findingRef(list[0])} à ${findingRef(list[list.length - 1])}` : list.map(findingRef).join(', '));

const positionsOf = (insp: Inspection) => new Map(insp.cells.flatMap((c) => c.aisles.flatMap((a) => a.positions.map((p) => [p.id, p.code] as const))));

/** Ce que la modification a changé, en quelques mots : affiché sur le bouton et dans le message « Annulé : … » */
export function describeChange(prev: Inspection, next: Inspection): string {
  if (prev.findings !== next.findings) {
    const before = new Map(prev.findings.map((f) => [f.id, f]));
    const after = new Map(next.findings.map((f) => [f.id, f]));
    const added = next.findings.filter((f) => !before.has(f.id));
    const removed = prev.findings.filter((f) => !after.has(f.id));
    const changed = next.findings.filter((f) => before.has(f.id) && before.get(f.id) !== f);
    if (added.length && !removed.length) return added.length > 1 ? `${plural(added.length, 'constat', 'constats')} ajoutés (${refs(added)})` : `constat ${refs(added)} ajouté`;
    if (removed.length && !added.length) {
      const what = removed.length > 1 ? `constats ${refs(removed)} supprimés` : `constat ${refs(removed)} supprimé`;
      return prev.cells !== next.cells ? `suppression dans le site (${what})` : what;
    }
    if (changed.length && !added.length && !removed.length) return changed.length > 1 ? `constats ${refs(changed)} modifiés` : `constat ${refs(changed)} modifié`;
  }
  if (prev.cells !== next.cells) {
    const before = positionsOf(prev);
    const after = positionsOf(next);
    const added = [...after].filter(([id]) => !before.has(id)).map(([, code]) => code);
    const removed = [...before].filter(([id]) => !after.has(id)).map(([, code]) => code);
    if (added.length === 1 && !removed.length) return `position ${added[0]} créée`;
    if (removed.length === 1 && !added.length) return `position ${removed[0]} supprimée`;
    if (prev.cells.length !== next.cells.length) return next.cells.length > prev.cells.length ? 'cellule ajoutée' : 'cellule supprimée';
    return 'modification du site';
  }
  if (prev.slots !== next.slots) return "statut d'emplacement";
  if (prev.levels !== next.levels) return 'niveaux du dossier';
  if (prev.checklist !== next.checklist) return 'grille de contrôle';
  if (prev.parts !== next.parts) return 'pièces à prévoir';
  if (prev.report !== next.report || prev.meta !== next.meta || prev.install !== next.install) return 'texte du rapport';
  if (prev.materials !== next.materials) return 'repères matériel';
  return 'dernière modification';
}

/**
 * État à remettre en place, tel qu'il était, compteur de constats compris : annuler l'ajout du N°012
 * rend le numéro 12, pour éviter un trou dans le registre. Sans risque de doublon : toute nouvelle
 * action vide la pile « rétablir », donc le N°012 annulé ne peut plus revenir à côté d'un nouveau N°012.
 * (Supprimer un constat, lui, ne rend pas son numéro : voir removeFinding.)
 */
export function restoredState(target: Inspection, _current: Inspection): Inspection {
  return target;
}
