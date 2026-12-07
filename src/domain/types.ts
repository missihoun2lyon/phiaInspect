/**
 * Modèle de données de Phiainspect.
 *
 * Ce modèle reprend volontairement la structure des dossiers du prototype web (format « schema 2 ») :
 * un export JSON du prototype s'importe tel quel dans l'application, et inversement.
 *
 * Règle centrale : chaque entité a un identifiant interne (`id`) distinct de son code visible (`code`).
 * Un constat référence des id et garde un instantané (`snap`) des codes affichés au moment du relevé.
 */

export type SeverityId = 'vert' | 'orange' | 'rouge' | 'aq';
export type CheckStatusId = 'c' | 'a' | 'so' | 'nv';
export type SlotStatus = 'ok' | 'inc';
/** État calculé d'un emplacement (position × niveau) */
export type SlotState = 'none' | 'ok' | 'ano' | 'inc';

export interface Position {
  id: string;
  code: string;
  /** Niveaux hors sol propres à la travée ; null = ceux de son allée */
  levels: number | null;
}

export interface Aisle {
  id: string;
  code: string;
  /** Préfixe propre à l'allée pour proposer les positions (P, I…) ; vide = convention du site */
  posPrefix: string;
  /** Déclarée terminée par l'inspecteur */
  done: boolean;
  /** Nombre de niveaux hors sol propre à l'allée ; null = celui de la cellule */
  levels: number | null;
  positions: Position[];
}

export interface Cell {
  id: string;
  code: string;
  /** Nombre de niveaux hors sol de la cellule ; null = tous les niveaux du dossier */
  levels: number | null;
  aisles: Aisle[];
}

export interface Level {
  id: string;
  /** Rang : 0 = sol, 1 = premier niveau de lisses… */
  n: number;
  ground: boolean;
  /** Libellé libre ; vide = libellé déduit de la convention (Sol, L1, L2…) */
  label: string;
}

export interface SlotMark {
  st: SlotStatus;
  note: string;
  at: string;
}

export interface LocationCodes {
  cell: string;
  aisle: string;
  pos: string;
  levels: string[];
}

export interface Finding {
  id: string;
  /** Numéro d'ordre du constat dans le dossier, jamais réattribué */
  num: number;
  cellId: string;
  aisleId: string;
  posId: string;
  levelIds: string[];
  /** Repère complémentaire libre (00A, D1…) */
  marker: string;
  sides: string[];
  component: string;
  defect: string;
  defectText: string;
  severity: SeverityId;
  action: string;
  actionText: string;
  desc: string;
  measure: string;
  unit: string;
  qty: number;
  partRef: string;
  materialId: string;
  notes: string;
  photoIds: string[];
  /** Codes affichés au moment du relevé */
  snap?: LocationCodes;
  at: string;
  updatedAt: string;
}

export interface ChecklistItem {
  id: string;
  fam: string;
  label: string;
  st: CheckStatusId;
  note: string;
}

export interface Material {
  id: string;
  code: string;
  label: string;
  section: string;
  dims: string;
  finish: string;
}

export interface PartOverride {
  qty?: number | '';
  charac?: string;
  ok?: boolean;
}

export interface Favorite {
  component: string;
  defect: string;
  action: string;
}

export interface Conventions {
  cellPrefix: string;
  aislePrefix: string;
  posPrefix: string;
  posDigits: number;
  levelPrefix: string;
  groundLabel: string;
}

export interface ReportTexts {
  scope: string;
  limits: string;
  conditions: string;
  grid: string;
  referential: string;
  method: string;
  conclusion: string;
  validated: boolean;
  validatedBy: string;
  validatedAt: string;
  /** Photo du schéma de terminologie (section 3), choisie par l'inspecteur ; vide = aucun schéma */
  termImageId: string;
}

export interface InstallInfo {
  manufacturer: string;
  model: string;
  config: string;
  components: string;
  notes: string;
}

export interface ReportMeta {
  recipient: string;
  recipientRole: string;
  reportRef: string;
  offerRef: string;
  escort: string;
  dateEnd: string;
  footer: string;
}

/** Dernière sélection de l'inspecteur : permet de reprendre exactement où il en était */
export interface Selection {
  cellId: string | null;
  aisleId: string | null;
  /** Position active (celle du schéma et des constats affichés) */
  posId: string | null;
  /** Sélection de plusieurs travées de la même allée ; vide = seulement posId */
  posIds: string[];
  levelIds: string[];
  marker: string;
  sides: string[];
}

export interface RenameLog {
  at: string;
  kind: string;
  from: string;
  to: string;
}

/** Anomalie d'une intervention précédente, à revérifier sur place */
export interface RecheckItem {
  /** Numéro du constat dans l'intervention précédente */
  num: number;
  /** Emplacement dans ce dossier (identifiants de ce dossier) */
  posId: string;
  levelIds: string[];
  /** Localisation en clair au moment du relevé : C1 / A01 / T03 / L2 */
  loc: string;
  component: string;
  defect: string;
  severity: SeverityId;
  action: string;
}

/** Dossier repris d'une intervention précédente sur le même site */
export interface PreviousIntervention {
  fromId: string;
  date: string;
  reportRef: string;
  items: RecheckItem[];
}

/** Type d'intervention : seul « rayonnages statiques » existe aujourd'hui. */
export type InspectionKind = 'static_racking';

export interface Inspection {
  id: string;
  schema: number;
  kind?: InspectionKind;
  isDemo: boolean;
  meta: ReportMeta;
  materials: Material[];
  ref: string;
  mission: string;
  client: { name: string };
  site: { name: string; address: string };
  /** Date de début, AAAA-MM-JJ */
  date: string;
  /** Intervenants, en clair */
  inspector: string;
  conv: Conventions;
  cells: Cell[];
  levels: Level[];
  /** Statuts posés à la main, clé `posId|levelId` */
  slots: Record<string, SlotMark>;
  findings: Finding[];
  /** Dernier numéro de constat attribué */
  seq: number;
  checklist: ChecklistItem[];
  install: InstallInfo;
  report: ReportTexts;
  /** Corrections de la liste des pièces, clé = PartLine.key */
  parts: Record<string, PartOverride>;
  /** Composants affichés en premier dans la saisie */
  quick: string[];
  customComponents: string[];
  favorites: Favorite[];
  renames: RenameLog[];
  /** Intervention précédente dont ce dossier reprend la structure ; null si dossier neuf */
  previous: PreviousIntervention | null;
  last: Selection;
  createdAt: string;
  updatedAt: string;
}

/** Résumé utilisé par la liste des dossiers (sans charger tout le dossier) */
export interface InspectionSummary {
  id: string;
  clientName: string;
  siteName: string;
  date: string;
  ref: string;
  isDemo: boolean;
  findingsCount: number;
  updatedAt: string;
}

export interface Photo {
  id: string;
  /** URI locale du fichier JPEG */
  uri: string;
  name: string;
}
