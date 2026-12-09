/**
 * Rapport d'inspection au plan PHIATEC, en HTML autonome (converti en PDF par expo-print).
 * Fonction pure : elle reçoit le dossier et les photos déjà encodées, et ne lit rien d'autre.
 */
import { DEFAULT_MISSION, DEFORMATION_THRESHOLDS, SEVERITIES, SEVERITY_LABEL, TERMINOLOGY } from '../domain/catalogues';
import { actionText, codesToParts, defectText, findingRef, locAtCapture, locCodes, locText } from '../domain/findings';
import { levelLabel, materialOf, sortedLevels } from '../domain/inspection';
import { cellLevelsText, computeStats, partsList, synthesis, type SynthRow } from '../domain/stats';
import type { Finding, Inspection } from '../domain/types';
import { esc, fmtDate, fmtDateTime, pad, plural, todayStr } from '../domain/utils';
import { LOGO_DATA_URI } from './logo';
import { REPORT_CSS } from './reportStyles';

export interface ReportOptions {
  /** Photos encodées (data URI) par identifiant */
  photos: Record<string, string>;
  /** Date d'édition, AAAA-MM-JJ (par défaut aujourd'hui) */
  issuedOn?: string;
  /**
   * Pied de page : 'css' (Chrome sur Android et ordinateur l'imprime lui-même) ou 'stamped' (iPhone :
   * marges données à l'impression, pied de page ajouté ensuite dans le PDF par stampFooter).
   */
  footer?: 'css' | 'stamped';
}

/** Textes du pied de page, partagés par le rapport, le tampon PDF de l'iPhone et l'aperçu de l'onglet Rapport */
export interface FooterParts {
  /** Deux lignes : PHIATEC et la référence */
  left: string[];
  center: string;
}

export function footerParts(insp: Inspection): FooterParts {
  const left = insp.meta.reportRef ? ['PHIATEC · N/Réf.', insp.meta.reportRef] : insp.ref ? ['PHIATEC · Affaire', insp.ref] : ['PHIATEC'];
  return { left, center: insp.meta.footer || '' };
}

const p = (t: string | undefined) => (t && t.trim() ? `<p>${esc(t.trim())}</p>` : '');

/** Texte placé dans une règle CSS content: "…" */
const cssString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\A ')}"`;

/**
 * Pied de page répété sur chaque page (sauf la page de garde, qui a déjà le sien) :
 * référence du rapport à gauche, mention légale au centre, numéro de page à droite.
 * Rendu par Chrome (Android, version web) ; l'impression d'iOS ignore ces zones de marge.
 */
/*
 * Page de garde : marges du bas vides, mais présentes (content: "" et non none). Sans aucune case de marge,
 * Chrome remet ses propres en-tête et pied de page (adresse du site, date, titre) sur cette page.
 */
function pageFooterCss(insp: Inspection, mode: 'css' | 'stamped'): string {
  // iPhone : les marges sont fixées par l'impression elle-même, le CSS ne doit pas les ajouter une seconde fois
  if (mode === 'stamped') return '@page{margin:0}';
  const parts = footerParts(insp);
  const left = parts.left.join('\n');
  const box = 'font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:7pt;color:#5A5B79;';
  return `@page{
    @bottom-left{content:${cssString(left)};white-space:pre;${box}text-align:left;vertical-align:top;padding-top:3mm;width:48mm}
    @bottom-center{content:${cssString(parts.center)};${box}text-align:center;vertical-align:top;padding-top:3mm}
    @bottom-right{content:"Page " counter(page) " / " counter(pages);${box}text-align:right;vertical-align:top;padding-top:3mm;width:28mm}
  }
  @page:first{@bottom-left{content:""}@bottom-center{content:""}@bottom-right{content:""}}`;
}

/** Localisation commune de plusieurs constats d'une même photo : « C1 / A01 / T01, T02, T03 / L1 » si seule la travée change */
function sharedLocText(insp: Inspection, list: Finding[]): string {
  const parts = list.map((f) => codesToParts(locCodes(insp, f), f));
  const first = parts[0];
  const varying = first.map((_, i) => parts.some((p) => p[i] !== first[i]));
  if (varying.filter(Boolean).length !== 1 || parts.some((p) => p.length !== first.length)) return parts.map((p) => p.join(' / ')).join(' ; ');
  const k = varying.indexOf(true);
  return first.map((x, i) => (i === k ? Array.from(new Set(parts.map((p) => p[k]))).join(', ') : x)).join(' / ');
}

function countTable(rows: SynthRow[]): string {
  return `<table class="rp-t"><thead><tr><th></th>${SEVERITIES.map((v) => `<th class="num">${v.label}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>${rows
    .map((x) => `<tr><td>${esc(x.label)}</td>${SEVERITIES.map((v) => `<td class="num">${x.list.filter((f) => f.severity === v.id).length || '–'}</td>`).join('')}<td class="num"><b>${x.list.length}</b></td></tr>`)
    .join('')}</tbody></table>`;
}

export function buildReportHtml(insp: Inspection, opts: ReportOptions): string {
  const s = computeStats(insp);
  const sy = synthesis(insp);
  const parts = partsList(insp);
  const fs = insp.findings.slice().sort((a, b) => a.num - b.num);
  const r = insp.report;
  const inst = insp.install;
  const mt = insp.meta;
  const fams = Array.from(new Set(insp.checklist.map((x) => x.fam)));
  const has = (id: string) => !!opts.photos[id];
  // Une photo partagée par plusieurs constats (même défaut sur plusieurs travées) n'est imprimée qu'une fois.
  // Son numéro vient du premier constat qui l'utilise.
  const photoCode = new Map<string, string>();
  const photoUsers = new Map<string, Finding[]>();
  const photos: { f: Finding; id: string; code: string }[] = [];
  fs.forEach((f) => f.photoIds.forEach((id, i) => {
    if (!photoUsers.has(id)) {
      photoUsers.set(id, []);
      photoCode.set(id, `P${pad(f.num, 3)}-${i + 1}`);
      if (has(id)) photos.push({ f, id, code: photoCode.get(id)! });
    }
    photoUsers.get(id)!.push(f);
  }));
  const missing = Array.from(photoUsers.keys()).filter((id) => !has(id)).length;
  const dates = mt.dateEnd && mt.dateEnd !== insp.date ? `du ${fmtDate(insp.date)} au ${fmtDate(mt.dateEnd)}` : `du ${fmtDate(insp.date)}`;
  const x = (on: boolean) => (on ? '<b>X</b>' : '');

  const row = (f: Finding) => {
    const was = locAtCapture(insp, f);
    const ph = f.photoIds.filter(has);
    const mat = materialOf(insp, f.materialId);
    return `<tr><td><b>${findingRef(f)}</b></td><td>${esc(f.component)}, ${esc(defectText(f).toLowerCase())}${f.desc ? `<div>${esc(f.desc)}</div>` : ''}${f.measure !== '' ? `<div>Mesure : ${esc(f.measure)} ${esc(f.unit)}</div>` : ''}${f.notes ? `<div>${esc(f.notes)}</div>` : ''}</td>
      <td>${esc(locText(insp, f))}${was ? `<div class="rp-small">Relevé sous : ${esc(was)}</div>` : ''}</td>
      <td>${esc(mat ? `${mat.code} ${mat.label}` : f.component)}${!mat && f.partRef ? `<div class="rp-small">${esc(f.partRef)}</div>` : ''}</td>
      <td><span class="rp-sev ${f.severity}">${SEVERITY_LABEL[f.severity]}</span></td><td>${esc(actionText(f) || '—')}</td><td class="num">${esc(f.qty)}</td>
      <td>${ph.length ? ph.map((id) => `<span class="nw">${photoCode.get(id)}</span>`).join(', ') : '–'}</td></tr>`;
  };

  const cellTables = insp.cells
    .map((c) => {
      const list = fs.filter((f) => f.cellId === c.id);
      const codes = c.aisles.map((a) => a.code);
      const range = codes.length ? ` : allées ${esc(codes[0])}${codes.length > 1 ? ` à ${esc(codes[codes.length - 1])}` : ''}` : '';
      return `<h3>Cellule ${esc(c.code)}${range} (${plural(list.length, 'élément défectueux', 'éléments défectueux')})</h3>${
        list.length
          ? `<table class="rp-t"><thead><tr><th>Réf.</th><th style="width:27%">Observations</th><th style="width:21%">Localisation</th><th>Nature de l'élément</th><th>Criticité</th><th>Action</th><th class="num">Qté</th><th>Photos</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>`
          : '<p class="rp-small">Aucun élément défectueux relevé dans cette cellule.</p>'
      }`;
    })
    .join('');

  const body = `
  <article class="report">
    <section class="rp-cover">
      <div class="rp-top"><div class="rp-logo"><img src="${LOGO_DATA_URI}" alt="PHIATEC"><small>Inspections techniques et génie civil</small></div>
        <div class="rp-to"><b>${esc(insp.client.name || 'Client à renseigner')}</b>${insp.site.address ? '<br>' + esc(insp.site.address) : ''}${mt.recipient ? `<br>À l'attention de ${esc(mt.recipient)}${mt.recipientRole ? ', ' + esc(mt.recipientRole) : ''}` : ''}<br><br>Le ${fmtDate(opts.issuedOn ?? todayStr())}</div></div>
      <div class="rp-refs">${mt.reportRef ? `N/Réf. : <b>${esc(mt.reportRef)}</b><br>` : ''}Affaire : <b>${esc(insp.ref || '—')}</b></div>
      <div class="rp-title"><h1>Rapport d'inspection</h1><p>${esc(insp.mission || DEFAULT_MISSION)}</p><p><b>${esc(insp.site.name || '')}</b><br>Interventions ${dates}</p></div>
      <dl class="rp-meta">
        <div><dt>Adresse du site</dt><dd>${esc(insp.site.address || '—')}</dd></div><div><dt>Référence de l'offre</dt><dd>${esc(mt.offerRef || '—')}</dd></div>
        <div><dt>Accompagnateur</dt><dd>${esc(mt.escort || '—')}</dd></div><div><dt>Intervenants PHIATEC</dt><dd>${esc(insp.inspector || '—')}</dd></div>
      </dl>
      ${insp.isDemo ? '<div class="rp-stamp">Document de démonstration : client, constats et criticités fictifs, sans valeur de diagnostic.</div>' : ''}
      ${mt.footer ? `<div class="rp-legal">${esc(mt.footer)}</div>` : ''}
    </section>

    <section class="rp-section"><h2><span>1</span>Objet et contexte</h2>${p(r.scope) || '<p class="rp-small">Objet de la mission à rédiger.</p>'}</section>
    <section class="rp-section flow"><h2><span>2</span>Référentiel</h2>${p(r.referential)}</section>
    <section class="rp-section flow"><h2><span>3</span>Terminologie</h2><p class="rp-small">Désignations d'après les recommandations INRS ED 771.</p>${
      r.termImageId && opts.photos[r.termImageId] ? `<figure class="rp-termfig"><img src="${opts.photos[r.termImageId]}" alt="Schéma de terminologie des rayonnages"></figure>` : ''
    }<ol class="rp-terms">${TERMINOLOGY.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></section>

    <section class="rp-section"><h2><span>4</span>Contenu et périmètre de la prestation</h2>
      <table class="rp-t"><thead><tr><th>Cellule</th><th>Allées</th><th class="num">Niveaux hors sol</th><th class="num">Allées terminées</th><th class="num">Positions relevées</th><th class="num">Éléments défectueux</th></tr></thead><tbody>
      ${insp.cells.map((c) => `<tr><td>${esc(c.code)}</td><td>${c.aisles.length ? `${esc(c.aisles[0].code)}${c.aisles.length > 1 ? ' à ' + esc(c.aisles[c.aisles.length - 1].code) : ''} (${c.aisles.length})` : '—'}</td><td class="num">${esc(cellLevelsText(insp, c))}</td><td class="num">${c.aisles.filter((a) => a.done).length} / ${c.aisles.length}</td><td class="num">${c.aisles.reduce((n, a) => n + a.positions.length, 0)}</td><td class="num">${insp.findings.filter((f) => f.cellId === c.id).length}</td></tr>`).join('')}</tbody></table>
      <p class="rp-small">Niveaux du dossier : ${sortedLevels(insp).map((l) => esc(levelLabel(insp, l))).join(', ')}. Une allée est dite terminée lorsque l'intervenant l'a déclarée comme telle.</p>
      <h3>Identification des rayonnages vérifiés</h3>
      <dl class="rp-kv"><dt>Fabricant</dt><dd>${esc(inst.manufacturer || '—')}</dd><dt>Modèle ou type</dt><dd>${esc(inst.model || '—')}</dd><dt>Configuration</dt><dd>${esc(inst.config || '—')}</dd>${inst.components ? `<dt>Caractéristiques</dt><dd>${esc(inst.components)}</dd>` : ''}</dl>
      ${insp.materials.length ? `<table class="rp-t" style="margin-top:8px"><thead><tr><th>Repère</th><th>Désignation du matériel</th><th>Section des profils</th><th>Dimensions</th><th>Finition</th></tr></thead><tbody>${insp.materials.map((m) => `<tr><td><b>${esc(m.code)}</b></td><td>${esc(m.label)}</td><td>${esc(m.section || '—')}</td><td>${esc(m.dims || '—')}</td><td>${esc(m.finish || '—')}</td></tr>`).join('')}</tbody></table>` : ''}
      <h3>Conditions d'inspection</h3>${p(r.conditions) || "<p class=\"rp-small\">Conditions d'inspection à préciser.</p>"}
      <h3>Limites de contrôle</h3>${p(r.limits)}
      ${s.incList.length ? `<table class="rp-t"><thead><tr><th>Emplacement incomplet ou non accessible</th><th>Motif</th></tr></thead><tbody>${s.incList.map((q) => `<tr><td>${esc([q.cell.code, q.aisle.code, q.pos.code, levelLabel(insp, q.lv)].join(' / '))}</td><td>${esc(q.note || 'Non précisé')}</td></tr>`).join('')}</tbody></table>` : r.limits?.trim() ? '' : '<p class="rp-small">Aucune limite de contrôle signalée.</p>'}
    </section>

    <section class="rp-section"><h2><span>5</span>Méthodologie</h2>${p(r.method)}
      <h3>Criticités et seuils</h3>
      <table class="rp-t"><thead><tr><th>Déformation mesurée à la règle de 1 m (espace e)</th><th>Vert</th><th>Orange</th><th>Rouge</th></tr></thead><tbody>
        ${DEFORMATION_THRESHOLDS.map((t) => `<tr>${t.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      ${p(r.grid)}
    </section>

    <section class="rp-section"><h2><span>6</span>Observations</h2>
      <h3>Examen d'état général</h3>
      <table class="rp-t rp-check"><thead><tr><th style="width:50%">Points vérifiés</th><th class="ctr">Oui</th><th class="ctr">Non</th><th class="ctr">Sans objet</th><th>Observations, suites à donner</th></tr></thead><tbody>
      ${fams.map((fam) => {
        const pts = insp.checklist.filter((q) => q.fam === fam);
        return pts.length
          ? `<tr class="fam"><td colspan="5">${esc(fam)}</td></tr>` +
              pts.map((q) => `<tr><td>${esc(q.label)}</td><td class="ctr">${x(q.st === 'c')}</td><td class="ctr">${x(q.st === 'a')}</td><td class="ctr">${x(q.st === 'so')}</td><td>${q.st === 'nv' ? `<i>Non vérifié</i>${q.note ? ' : ' : ''}` : ''}${esc(q.note)}</td></tr>`).join('')
          : '';
      }).join('')}</tbody></table>
      <h3 style="margin-top:18px">Liste des éléments défectueux recensés</h3>
      ${fs.length ? cellTables : "<p>Aucun élément défectueux n'a été enregistré dans ce dossier.</p>"}
      <h3 style="margin-top:18px">Synthèse</h3>
      <p class="rp-small">Décompte des constats enregistrés. Ces totaux ne constituent pas un avis sur l'installation.</p>
      ${countTable(sy.byCell)}
      <table class="rp-t"><thead><tr><th>Criticité</th><th class="num">Constats</th></tr></thead><tbody>${sy.bySev.map((q) => `<tr><td><span class="rp-sev ${q.sev}">${q.label}</span></td><td class="num"><b>${q.list.length}</b></td></tr>`).join('')}</tbody></table>
      ${countTable(sy.byComp)}
      <h3 style="margin-top:18px">Pièces à prévoir</h3>
      ${parts.length
        ? `<table class="rp-t"><thead><tr><th>Matériel</th><th>Action</th><th>Référence</th><th>Caractéristiques</th><th class="num">Quantité</th><th>État</th><th>Constats liés</th></tr></thead><tbody>
      ${parts.map((q) => `<tr><td>${esc(q.component)}</td><td>${esc(q.action)}</td><td>${esc(q.ref || '—')}</td><td>${esc(q.charac || '—')}</td><td class="num"><b>${esc(q.qty)}</b></td><td>${q.ok ? 'Confirmée' : 'À confirmer'}</td><td>${q.refs.length > 12 ? `${q.refs.slice(0, 12).join(', ')} et ${q.refs.length - 12} autres` : q.refs.join(', ')}</td></tr>`).join('')}</tbody></table>
      <p class="rp-small">Quantités issues des constats « à ajouter » et « à remplacer ». Le nombre de pièces ne se déduit pas du nombre d'anomalies : chaque ligne doit être confirmée par l'intervenant.</p>`
        : "<p>Aucune pièce à ajouter ou à remplacer n'a été relevée.</p>"}
    </section>

    <section class="rp-section flow"><h2><span>7</span>Conclusion</h2>
      ${r.validated ? '' : "<div class=\"rp-draft\">Conclusion non validée par l'intervenant : ce document est un projet de rapport.</div>"}
      <div class="rp-concl">${p(r.conclusion) || "<p class=\"rp-small\">Conclusion technique à rédiger par l'intervenant.</p>"}</div>
      <div class="rp-sign"><div>Rapport établi par : ${esc(r.validated ? r.validatedBy : insp.inspector || '')}<br>${r.validated ? 'Conclusion validée le ' + fmtDateTime(r.validatedAt) : 'Validation en attente'}</div><div>Visa du client</div></div>
    </section>

    <section class="rp-section"><h2>Annexe : reportage photographique</h2>
      ${photos.length ? `<div class="rp-photos">${photos.map((q) => {
        const users = photoUsers.get(q.id) ?? [q.f];
        const refs = users.length > 1 ? `constats ${users.map(findingRef).join(', ')}` : `constat ${findingRef(q.f)}`;
        const where = users.length > 1 ? sharedLocText(insp, users) : locText(insp, q.f);
        return `<figure><img src="${opts.photos[q.id]}" alt=""><figcaption><b>${q.code}</b>, ${refs}<br>${esc(where)}<br>${esc(q.f.component)}, ${esc(defectText(q.f).toLowerCase())}</figcaption></figure>`;
      }).join('')}</div>` : '<p>Aucune photographie associée aux constats.</p>'}
      ${missing ? `<p class="rp-small">${plural(missing, 'photographie référencée est absente', 'photographies référencées sont absentes')} de cet appareil et ne figure${missing > 1 ? 'nt' : ''} pas dans l'annexe.</p>` : ''}
    </section>
  </article>`;

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Rapport ${esc(insp.client.name)}</title><style>${REPORT_CSS}${pageFooterCss(insp, opts.footer ?? 'css')}</style></head><body>${body}</body></html>`;
}
