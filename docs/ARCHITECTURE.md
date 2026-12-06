# Architecture

## Les couches

| Couche | Dossier | Rôle | Dépend de |
| --- | --- | --- | --- |
| Domaine | `src/domain` | Modèle, règles métier, calculs, formats d'échange | rien |
| Données | `src/data` | SQLite, fichiers photo, import et export | domaine |
| Rapport | `src/report` | HTML du rapport, styles d'impression, logo | domaine |
| État | `src/state` | Dossier ouvert, enregistrement automatique | domaine, données |
| Interface | `src/app`, `src/features`, `src/ui` | Écrans et composants | tout |

Le domaine est écrit en TypeScript pur. On peut le tester sans téléphone, et il pourra servir tel quel
à un futur serveur ou à une version web.

## Le modèle

Un dossier (`Inspection`) contient ses cellules, allées, positions, niveaux, constats, statuts d'emplacement,
grille de contrôle, repères matériel et textes du rapport. La forme est celle du prototype web (schéma 2),
ce qui rend les exports JSON compatibles dans les deux sens.

Deux règles viennent du prototype et ne doivent pas être perdues :

1. Chaque entité a un `id` interne qui ne change jamais, distinct de son `code` affiché (C1, A01, P038…).
   Renommer une allée ne casse aucun constat.
2. Un constat garde un instantané (`snap`) des codes au moment du relevé. Si la nomenclature change ensuite,
   le registre et le rapport affichent « Relevé sous : … ».

Nombre de niveaux : le dossier garde la liste de tous les niveaux jusqu'au plus haut. Une cellule peut en
avoir moins (`Cell.levels`), une allée aussi (`Aisle.levels`). La valeur se lit dans cet ordre : allée, puis
cellule, puis dossier (`aisleLevelCount`). On ne peut pas descendre sous un niveau qui porte déjà un constat.

Plusieurs travées : la sélection garde `posIds` (la travée active en premier). Un même défaut posé sur
trois travées donne trois constats, un par travée, qui partagent les mêmes photos (`addFindings`).

Un emplacement est une position × un niveau. Son état est calculé : « anomalie » dès qu'un constat y est posé,
sinon le statut posé à la main (« sans anomalie » ou « incomplet »), sinon « non inspecté ».

## Comment une modification est enregistrée

```
écran ──mutate(brouillon => règle du domaine)──▶ Immer produit un nouvel état
      ◀──────────── React se met à jour ─────────┘
                                   └─ 250 ms plus tard ─▶ toRows() → diffRows() → SQLite
```

- `mutate` (dans `src/state/dossierStore.ts`) applique une fonction du domaine sur un brouillon Immer.
- Les objets non modifiés gardent la même référence : `toRows` réutilise les lignes déjà calculées
  et `diffRows` compare des empreintes. Ajouter un constat à un dossier de 1 000 constats écrit deux lignes
  (le constat et l'en-tête du dossier), pas tout le dossier.
- Les écritures passent dans une file : deux enregistrements ne se chevauchent jamais.
- Passage en arrière-plan (appel, verrouillage) : enregistrement immédiat.

## Base SQLite

Une table par entité (`inspections`, `cells`, `aisles`, `positions`, `levels`, `slot_marks`, `findings`,
`checklist_items`, `materials`, `part_overrides`, `photos`) et une table `tombstones` qui garde la trace des
suppressions. Chaque ligne porte `inspection_id` et `row_updated_at`.

Ce découpage prépare la synchronisation : deux inspecteurs sur deux cellules d'une même intervention modifient
des lignes différentes, donc il n'y a pas de conflit à arbitrer sur le dossier entier.

Les migrations sont dans `src/data/schema.ts`. On ajoute une migration à la fin de la liste, on ne modifie
jamais une migration publiée.

## Photos

Fichiers JPEG dans le dossier documents de l'application (1 600 px au plus, qualité 0,75), une ligne par photo
en base. L'écran affiche les fichiers par leur adresse locale : aucune photo n'est chargée en mémoire.
Pour le PDF, les photos sont recompressées à 900 px. Les photos qu'aucun constat n'utilise plus, et qui ne servent pas de schéma de terminologie,
sont effacées à l'ouverture du dossier (`usedPhotoIds`).

## Rapport

`buildReportHtml` produit un document HTML autonome (logo intégré, photos en data URI). `expo-print` le
convertit en PDF A4 et `expo-sharing` ouvre la feuille de partage. La fonction est pure et testée.

Pied de page : référence à gauche, mention légale au centre, « Page X / Y » à droite, absent de la page de garde.
Il passe par les marges `@page` du CSS : Chrome (Android, web) les imprime, l'impression d'iOS les ignore.

## Tests

`npm test` couvre :

- les règles de nommage, la création, la duplication et la suppression de structure ;
- les constats (numérotation, instantané, criticité proposée, emplacement sans anomalie) ;
- les statistiques et les pièces à prévoir ;
- l'import d'un export réel du prototype V5 (fixture générée par le code du prototype) ;
- l'aller-retour dossier → lignes SQLite → dossier, et l'écriture des seules lignes modifiées ;
- le CSV, le rapport, et un essai de charge à 1 000 constats sur 1 890 positions.

Ce qui n'est pas testé automatiquement : les écrans eux-mêmes, la caméra, l'impression PDF sur un vrai téléphone.
