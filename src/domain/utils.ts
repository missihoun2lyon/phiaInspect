/** Utilitaires purs, sans dépendance à React Native : testables avec Jest. */

type IdGenerator = () => string;

function fallbackUuid(): string {
  // UUID v4 suffisant hors production ; l'application branche expo-crypto au démarrage (voir src/data/db.ts).
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

let generator: IdGenerator = fallbackUuid;

/** Branche le générateur d'identifiants de la plateforme (expo-crypto sur mobile). */
export function setIdGenerator(fn: IdGenerator): void {
  generator = fn;
}

/** Identifiant interne, préfixé pour rester lisible dans les exports (ce_…, al_…, f_…). */
export const newId = (prefix: string): string => `${prefix}_${generator()}`;

export const pad = (n: number | string, d: number): string => String(n).padStart(d, '0');
export const nowISO = (): string => new Date().toISOString();

export function todayStr(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
}

/** 2026-11-24 → 24/11/2026 */
export function fmtDate(s: string | null | undefined): string {
  if (!s) return '—';
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s);
}

export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad(d.getDate(), 2)}/${pad(d.getMonth() + 1, 2)}/${d.getFullYear()} ${pad(d.getHours(), 2)}:${pad(d.getMinutes(), 2)}`;
}

export const isIsoDate = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s).getTime());

/** Minuscules sans accents, pour la recherche */
export const norm = (s: unknown): string =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

export const plural = (n: number, one: string, many: string): string => `${n} ${n > 1 ? many : one}`;

/** Échappement HTML, pour le rapport */
export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** Nom de fichier sûr : « phiainspect_entrepots-demo-sas_2026-11-24 » */
export const fileBase = (clientName: string, date: string): string =>
  'phiainspect_' + (norm(clientName).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'dossier') + '_' + (date || todayStr());
