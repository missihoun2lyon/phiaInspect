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
avoir moins (`Cell.levels`), une allée aussi (`Aisle.levels`), une travée aussi (`Position.levels`). La valeur
se lit dans cet ordre : travée, allée, cellule, dossier (`posLevelCount`). Au-dessus de sa hauteur, une travée
n'a pas d'emplacement (`slotExists`) : case grise dans la grille, absente des comptes, sautée par les statuts
et les constats posés sur plusieurs travées. Pour refuser une réduction, on applique le changement sur une copie
Immer et on cherche les constats qui tomberaient dans le vide (`findingsOutsideSlots`).

Reprendre un constat : `draftCopyOf` prépare un nouveau constat avec la même description, criticité, action et
quantité, sans mesure, notes, repère ni photos. « Même défaut ici » le place sur la sélection, « Copier vers… »
part de l'emplacement d'origine.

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

Annuler / rétablir (`src/domain/history.ts`) : `mutate` garde l'état précédent (40 au plus) quand le contenu
du dossier change ; un simple changement de sélection ne compte pas. Les états partagent leurs parties communes
(Immer), la mémoire reste faible. Annuler l'ajout d'un constat rend son numéro (pas de trou) ; toute nouvelle
action vidant la pile « rétablir », un même numéro ne peut pas désigner deux constats. Une photo encore présente dans un état
annulable n'est pas effacée ; les photos devenues inutiles partent à la prochaine ouverture du dossier.
Une ligne rendue par « Annuler » perd sa trace dans `tombstones`, pour que la synchronisation ne l'efface pas.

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

Habillage de chaque page, repris des rapports PHIATEC : logo et dégradé bleu en haut, courbes du logo, référence,
mention légale et « Page X sur Y » en bas. La page de garde a le même pied de page, sans référence ni numéro.
Images et dimensions sont dans `pageDecor.ts`. Chrome (Android, web) imprime le tout à partir des cases de marge
`@page` du CSS. L'impression d'iOS les ignore : sur iPhone, le rapport est imprimé avec des marges fixes
(`STAMPED_MARGINS`), puis `stampPages` (pdf-lib, JavaScript pur) écrit l'habillage sur chaque page du PDF.
Les textes viennent de `footerParts`, partagé avec l'aperçu de l'onglet Rapport.

Schéma de terminologie : dessin fixe, commun à tous les rapports, généré par `scripts/build-schema.mjs`
(repères dans `scripts/schema-reperes.json`) dans `src/report/termSchema.ts`. L'image de l'onglet Rapport,
`assets/images/schema-terminologie.png`, est un rendu du même dessin. Le champ `termImageId` des anciens dossiers
est conservé mais n'est plus affiché.

Une photo partagée par plusieurs constats n'est imprimée qu'une fois dans l'annexe, sous le numéro du premier.

## Tests

`npm test` couvre :

- les règles de nommage, la création, la duplication et la suppression de structure ;
- les constats (numérotation, instantané, criticité proposée, emplacement sans anomalie) ;
- les statistiques et les pièces à prévoir ;
- l'import d'un export réel du prototype V5 (fixture générée par le code du prototype) ;
- l'aller-retour dossier → lignes SQLite → dossier, et l'écriture des seules lignes modifiées ;
- le CSV, le rapport, et un essai de charge à 1 000 constats sur 1 890 positions.

Ce qui n'est pas testé automatiquement : les écrans eux-mêmes, la caméra, l'impression PDF sur un vrai téléphone.

## Comptes et synchronisation

- `src/sync/client.ts` : client Supabase (adresse et clé publique ; jamais la clé secrète).
- `src/state/authStore.ts` : session gardée sur l'appareil (connexion par adresse et mot de passe, comptes créés
  par le responsable dans Supabase), profil et rôle.
- `src/data/syncRepository.ts` : file d'envoi `outbox` (remplie par `saveInspection` à chaque enregistrement),
  curseurs `sync_state`, écriture des lignes reçues sans repasser par la file.
- `src/sync/engine.ts` : un passage = envoi, réception, photos. Testé de bout en bout entre deux appareils
  (`src/sync/__tests__/engine.test.ts`, bases SQLite réelles et faux serveur).
- `src/state/syncStore.ts` : déclenche les passages (connexion, ouverture, retour au premier plan, 4 s après
  un enregistrement, bouton) et recharge le dossier ouvert si un autre appareil l'a modifié.

L'application marche sans compte et sans réseau, comme avant : la synchronisation s'ajoute quand on est connecté.
