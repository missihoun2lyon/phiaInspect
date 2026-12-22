/**
 * Référentiels par défaut, repris du prototype validé (grille PHIATEC, terminologie INRS ED 771).
 * Tout ce qui est ici peut être complété par dossier (composants personnalisés, points de contrôle ajoutés).
 */
import type { CheckStatusId, SeverityId } from './types';

/** 17 éléments de structure + compléments rencontrés dans les rapports */
export const COMPONENTS: readonly string[] = [
  'Échelle de rive', 'Échelle intermédiaire', 'Montant', 'Platine / pied de montant', 'Traverse', 'Diagonale',
  'Lisse', 'Connecteur de lisse', 'Goupille de sécurité', 'Entretoise', 'Fixation ou ancrage', 'Cale de mise à niveau',
  'Protection de montant', 'Sabot de protection', "Protection d'échelle de rive", 'Platelage ou panneau filaire', 'Plaque de charges',
  'Butée de palette', 'Grillage ou filet antichute', 'Contreventement', 'Éclairage',
];

export const DEFAULT_QUICK: readonly string[] = ['Montant', 'Lisse', 'Goupille de sécurité', 'Platelage ou panneau filaire'];
export const MAX_QUICK = 6;

export const DEFECTS: readonly string[] = [
  'Déformé', 'Manquant', 'Desserré', 'Déboîté', 'Fissuré', 'Endommagé par choc', 'Corrodé', 'Non conforme', 'Autre',
];

export const SEVERITIES: readonly { id: SeverityId; label: string }[] = [
  { id: 'vert', label: 'Vert' },
  { id: 'orange', label: 'Orange' },
  { id: 'rouge', label: 'Rouge' },
  { id: 'aq', label: 'À qualifier' },
];
export const SEVERITY_LABEL: Record<SeverityId, string> = { vert: 'Vert', orange: 'Orange', rouge: 'Rouge', aq: 'À qualifier' };
export const isSeverity = (v: unknown): v is SeverityId => typeof v === 'string' && v in SEVERITY_LABEL;

export const ACTIONS: readonly string[] = ['À surveiller', 'À corriger', 'À ajouter', 'À remplacer', 'À sécuriser', 'À enlever', 'Autre'];
/** Actions qui alimentent la liste des pièces à prévoir */
export const PART_ACTIONS: readonly string[] = ['À ajouter', 'À remplacer'];

export const SIDES: readonly string[] = ['Avant', 'Arrière', 'Gauche', 'Droite', 'Montant avant', 'Montant arrière'];
export const UNITS: readonly string[] = ['mm', 'cm', 'm', '°', 'kg', '%'];

export const CHECK_STATUSES: readonly { id: CheckStatusId; label: string }[] = [
  { id: 'c', label: 'Oui' },
  { id: 'a', label: 'Non' },
  { id: 'so', label: 'Sans objet' },
  { id: 'nv', label: 'Non vérifié' },
];

/** Grille « Examen d'état général » du rapport PHIATEC (rubriques A à O) */
export const CHECK_FAMILIES: readonly [string, readonly string[]][] = [
  ['A - Adéquation avec les plans', [
    'Diagonalisation des échelles conforme aux plans', "Profondeur d'échelle conforme aux plans", "Largeur d'allée conforme aux plans",
    'Longueur des entretoises de jumelage conforme aux plans', 'Nombre de travées conforme aux plans', 'Longueur des travées conforme aux plans',
    'Nombre de niveaux conforme aux plans', 'Hauteur des niveaux conforme aux plans', 'Contreventements : emplacement',
    'Contreventements : quantité', 'Contreventements : respect des cotes',
  ]],
  ['B - Notices de sécurité et de charges', ['Notices de sécurité et de charges : présence', 'Notices : conformité à la NF EN 15635']],
  ['C - Échelles', [
    'Montants : aplomb transversal correct (< 0,3 % à vide, < 0,8 % chargé)',
    'Montants : aplomb longitudinal correct (< 0,3 % à vide, < 0,8 % chargé)',
    'Échelle de rive : haut des montants au moins au niveau du dessus de la charge la plus haute',
  ]],
  ["D - Protections des pieds d'échelles", [
    "Glissières d'extrémité de palettiers : présence", "Glissières d'extrémité : bien fixées", "Glissières d'extrémité : hauteur minimale 40 cm",
    "Glissières d'extrémité : écart au montant > 20 mm", "Sabots des pieds d'échelles intermédiaires : présence", 'Sabots : bien fixés',
    'Sabots : hauteur minimale 40 cm', 'Sabots : écart au montant > 20 mm',
  ]],
  ['E - Entretoises de jumelage', ['Entretoises : quantité conforme', 'Entretoises : bien fixées', 'Entretoises : position conforme']],
  ['F - Lisses', ['Lisses : assemblages', 'Lisses : connecteurs et tubes', 'Lisses : agrafage correct']],
  ['G - Goupilles de sécurité', ['Goupilles de sécurité : présence']],
  ['H - Platelage, traverses supports', [
    "Platelage ou traverses : présence (si profondeur de charge < profondeur d'échelle, charges spéciales)",
    'Platelage ou traverses : maintien en position',
  ]],
  ['I - Pieds des échelles', [
    'Ancrages : un ancrage par pied', 'Ancrages : écrous serrés (visuel)', "Ancrages : dépassement d'un filet au-dessus de l'écrou",
    'Ancrages : distance suffisante au joint de dilatation', 'Contact sol et échelle : absence de jeu', 'Calage : surface suffisante des cales',
    'Calage : hauteur < 25 mm', 'Calage : maintien en position des cales',
  ]],
  ["J - Portiques d'allée pour rayonnages simple face", ['Portiques : présents', 'Portiques : quantité conforme (selon ratio H/L)']],
  ["K - Allée d'évacuation intermédiaire", ['Distance à parcourir < 20 m', "Protections au-dessus des allées d'évacuation contre la chute de charge"]],
  ["L - Allée de secours en bout d'allée", ['Allée de secours : présence', 'Allée de secours : dimensions conformes (l = 90 cm, h = 2 m)']],
  ['M - Protections arrière', ['Grillage ou filet antichute : présent', 'Grillage ou filet antichute : bien fixé', 'Grillage ou filet antichute : hauteur conforme']],
  ['N - Sol au droit des montants', ['Emplacement des pieds : distance suffisante au joint de dilatation ou au sciage']],
  ['O - Divers', []],
];

export const TERMINOLOGY: readonly string[] = [
  'Échelle de rive', 'Échelle intermédiaire', 'Lisse', 'Entretoise de jumelage', 'Entretoise de portique',
  'Protection au-dessus des allées ponts et des allées piétonnes', 'Dispositif antichute arrière (grillage ou filet)', 'Plancher ou platelage',
  "Protection latérale d'extrémité", "Protection latérale d'allée transversale", 'Dispositif de protection de montant', 'Console de dépose palette',
  'Contreventement dorsal', 'Support pour conteneur', 'Traverse de support de palette', "Signalétique d'allée", 'Notice mentionnant les charges',
];

export const DEFAULT_GRID =
  "Grille d'évaluation retenue par PHIATEC, par analogie avec les seuils ci-dessus :\n" +
  '– Notice de sécurité et de charges absente ou non affichée : rouge.\n' +
  '– Goupille de sécurité absente ou défectueuse : rouge.\n' +
  '– Faux-aplomb compris entre 0,8 et 1 % : orange ; supérieur à 1 % : rouge.\n' +
  "– Déformation ou choc sur lisse : orange ou rouge selon la gravité estimée par l'intervenant.\n" +
  '– Modification structurelle ou géométrique non approuvée par le fabricant : rouge.';

export const DEFAULT_AVIS =
  "Au regard des observations précitées, nous émettons un avis technique favorable pour les rangées ne faisant l'objet d'aucune observation.\n\n" +
  "Nota : pour les rangées présentant des défauts critiques, leur utilisation est subordonnée à la levée préalable de l'ensemble des réserves formulées.\n\n" +
  'Cet avis est valable dans le cadre des conditions considérées.';

/** Mention légale des rapports PHIATEC, sur trois lignes */
export const DEFAULT_FOOTER =
  'PHIATEC - Société par Actions Simplifiée au capital de 30.000 €\n' +
  '911 152 395 - R.C.S. LYON - APE : 7120B – Analyses Essais et Inspections\n' +
  "Siège Social : 84 Allée du Levant, 69250 Curis-au-Mont-d'Or";

/** Ancienne mention par défaut, sur une ligne : les dossiers qui la portent encore affichent la nouvelle */
export const OLD_DEFAULT_FOOTER =
  "PHIATEC - Société par Actions Simplifiée au capital de 30.000 € - R.C.S. LYON - APE : 7120B - Siège social : 84 Allée du Levant, 69250 Curis-au-Mont-d'Or";

export const DEFAULT_REFERENTIAL =
  'Références proposées par défaut, à adapter au dossier :\n' +
  "– NF EN 15635 : Systèmes de stockage statiques en acier, utilisation et maintenance de l'équipement de stockage.\n" +
  '– INRS ED 771 : Rayonnages métalliques.\n' +
  "– Notices du fabricant et plaques de charges de l'installation.";

export const DEFAULT_METHOD =
  'Inspection visuelle réalisée depuis le sol, allée par allée, sans déchargement des emplacements. ' +
  "Chaque anomalie est localisée (cellule, allée, position, niveau) puis classée par l'inspecteur selon le référentiel retenu pour l'intervention (vert, orange, rouge). " +
  'Les emplacements non accessibles ou contrôlés partiellement sont signalés comme tels et listés dans les limites de contrôle.';

export const DEFAULT_MISSION = 'Inspection des rayonnages métalliques';

export const DEFAULT_FAVORITES = [
  { component: 'Goupille de sécurité', defect: 'Manquant', action: 'À ajouter' },
  { component: 'Lisse', defect: 'Déformé', action: 'À remplacer' },
  { component: 'Protection de montant', defect: 'Manquant', action: 'À ajouter' },
] as const;
export const MAX_FAVORITES = 8;
export const MAX_PHOTOS_PER_FINDING = 8;

/** Seuils de déformation du rapport PHIATEC (règle de 1 m) */
export const DEFORMATION_THRESHOLDS: readonly [string, string, string, string][] = [
  ["Montant, dans le plan du contreventement de l'ossature", 'e < 3 mm', '3 ≤ e < 6 mm', 'e ≥ 6 mm'],
  ['Montant, dans la direction des lisses', 'e < 5 mm', '5 ≤ e < 10 mm', 'e ≥ 10 mm'],
  ["Traverses horizontales et diagonales d'échelle", 'e < 10 mm', '10 ≤ e < 20 mm', 'e ≥ 20 mm'],
];

export const SLOT_LABEL = {
  none: 'Non inspecté',
  ok: 'Inspecté sans anomalie relevée',
  ano: 'Anomalie relevée',
  inc: 'Contrôle incomplet ou non accessible',
} as const;
