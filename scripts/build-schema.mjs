/**
 * Dessine le schéma de terminologie du rapport (17 éléments, numérotés comme TERMINOLOGY) aux couleurs PHIATEC.
 * Usage : node scripts/build-schema.mjs
 * Écrit src/report/termSchema.ts (SVG intégré au rapport) et /tmp/schema.svg.
 * L'image de l'application, assets/images/schema-terminologie.png, est un rendu de ce SVG.
 *
 * Repère : x = longueur des rangées (s'éloigne), y = largeur (vers la droite), z = hauteur, en mètres.
 */
import fs from 'node:fs';

const S = 74;
const X = [0.66, -0.36], Y = [0.86, 0.2];
const P = (x, y, z) => [(x * X[0] + y * Y[0]) * S, (x * X[1] + y * Y[1] - z) * S];
const f1 = (n) => Math.round(n * 10) / 10;
const pts = (l) => l.map((q) => q.map(f1).join(',')).join(' ');

const BLUE = ['#5250C4', '#1C1894', '#141070'];      // dessus, long pan, pignon
const ORANGE = ['#FF9A66', '#F4601C', '#C94A10'];
const STEEL = ['#E4E4F2', '#C3C3DC', '#A6A6C8'];
const CARTON = ['#FDF1EA', '#FBE0D2', '#F3CDB9'];
const PALLET = ['#E3B79E', '#D09B7E', '#B98266'];
const BIN = ['#8D8BE6', '#5F5DD6', '#4543B8'];
const WALL = ['#EFEFF8', '#E2E2F0', '#D3D3E6'];
const PANEL = ['#FFC3A3', '#F9A177', '#EE8552'];

const items = [];
const add = (b, svg) => items.push({ b, svg });
const poly = (l, fill, extra = '') => `<polygon points="${pts(l)}" fill="${fill}" ${extra}/>`;
const EDGE = 'stroke="#141070" stroke-opacity=".35" stroke-width=".6" stroke-linejoin="round"';

function box(x0, y0, z0, x1, y1, z1, c, edge = EDGE) {
  add([x0, y0, z0, x1, y1, z1],
    poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], c[0], edge) +
    poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], c[1], edge) +
    poly([P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], c[2], edge));
}
/** Barre inclinée entre deux points (diagonales) */
function bar(a, b, w, color) {
  const [p, q] = [P(...a), P(...b)];
  const bb = [0, 1, 2].map((i) => Math.min(a[i], b[i])).concat([0, 1, 2].map((i) => Math.max(a[i], b[i])));
  add(bb, `<line x1="${f1(p[0])}" y1="${f1(p[1])}" x2="${f1(q[0])}" y2="${f1(q[1])}" stroke="#6C6CA0" stroke-width="${w + 1.2}"/><line x1="${f1(p[0])}" y1="${f1(p[1])}" x2="${f1(q[0])}" y2="${f1(q[1])}" stroke="${color}" stroke-width="${w}"/>`);
}
const U = 0.1;
function frame(x, y0, y1, h) {
  box(x, y0, 0, x + U, y0 + U, h, BLUE);
  box(x, y1 - U, 0, x + U, y1, h, BLUE);
  let left = true;
  const n = Math.round((h - 0.35) / 0.75), st = (h - 0.35) / n;
  const xm = x + U / 2;
  bar([xm, y0 + U, 0.15], [xm, y1 - U, 0.15], 2.6, STEEL[1]);
  for (let k = 0; k < n; k++) {
    const a = 0.15 + k * st, b = a + st;
    bar([xm, left ? y0 + U : y1 - U, a], [xm, left ? y1 - U : y0 + U, b], 2.6, STEEL[1]);
    left = !left;
  }
  bar([xm, y0 + U, h - 0.2], [xm, y1 - U, h - 0.2], 2.6, STEEL[1]);
}
const BH = 0.12;
function beams(x0, x1, y0, y1, z) {
  box(x0 + U, y0 + 0.01, z - BH, x1, y0 + 0.08, z, ORANGE);
  box(x0 + U, y1 - 0.08, z - BH, x1, y1 - 0.01, z, ORANGE);
}
function pallet(x, y, z, h, c = CARTON, l = 1.05, d = 0.9) {
  box(x, y, z, x + l, y + d, z + 0.13, PALLET);
  box(x + 0.02, y + 0.02, z + 0.13, x + l - 0.02, y + d - 0.02, z + 0.13 + h, c);
}
/** Surface grillagée horizontale */
function mesh(x0, y0, x1, y1, z, fill, line, step = 0.16) {
  let s = poly([P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)], fill, 'fill-opacity=".85"');
  let d = '';
  for (let x = x0; x <= x1 + 1e-6; x += step) d += `M${P(x, y0, z).map(f1)}L${P(x, y1, z).map(f1)}`;
  for (let y = y0; y <= y1 + 1e-6; y += step) d += `M${P(x0, y, z).map(f1)}L${P(x1, y, z).map(f1)}`;
  add([x0, y0, z, x1, y1, z + 0.01], s + `<path d="${d}" stroke="${line}" stroke-width=".8" fill="none"/>`);
}
function sabot(x, y) { box(x - 0.09, y - 0.05, 0, x - 0.01, y + U + 0.05, 0.42, ORANGE); box(x - 0.09, y + U + 0.01, 0, x + U + 0.05, y + U + 0.08, 0.42, ORANGE); }
/** Plaque verticale face au pignon (visible depuis l'allée) */
function plate(x, y, z, w, h, inner) {
  const [ox, oy] = P(x, y, z + h);
  add([x - 0.02, y, z, x - 0.01, y + w, z + h],
    poly([P(x, y, z), P(x, y + w, z), P(x, y + w, z + h), P(x, y, z + h)], '#fff', 'stroke="#1C1894" stroke-width="1"') +
    `<g transform="matrix(${Y[0]} ${Y[1]} 0 1 ${f1(ox)} ${f1(oy)})">${inner(w * S, h * S)}</g>`);
}
const label = (t) => (w, h) => `<text x="${w / 2}" y="${h * 0.76}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="${h * 0.72}" fill="#1C1894">${t}</text>`;

/* ---------- Scène ---------- */
const L = 2.6, H = 5.5, LV = [1.2, 2.4, 3.6, 4.8];
const bays = [0, L, 2 * L, 3 * L];
const A0 = 0, A1 = 1;
const B0 = 3.5, B1 = 4.5, C0 = 4.75, C1 = 5.75;

// Mur, puis grillage antichute au-dessus (7)
box(-0.25, -0.62, 0, 3 * L + 0.3, -0.42, 2.75, WALL);
{
  const y = -0.12, x0 = 0, x1 = 3 * L + U, z0 = 2.75, z1 = 6.35;
  let d = '';
  for (let x = x0; x <= x1 + 1e-6; x += 0.19) d += `M${P(x, y, z0).map(f1)}L${P(x, y, z1).map(f1)}`;
  for (let z = z0; z <= z1 + 1e-6; z += 0.19) d += `M${P(x0, y, z).map(f1)}L${P(x1, y, z).map(f1)}`;
  let posts = '';
  for (let k = 0; k <= 6; k++) { const x = x0 + (k * (x1 - x0)) / 6; posts += `M${P(x, y, z0).map(f1)}L${P(x, y, z1).map(f1)}`; }
  posts += `M${P(x0, y, z1).map(f1)}L${P(x1, y, z1).map(f1)}M${P(x0, y, z0).map(f1)}L${P(x1, y, z0).map(f1)}`;
  add([x0, y - 0.01, z0, x1, y, z1], poly([P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)], '#EAEAFB', 'fill-opacity=".55"') + `<path d="${d}" stroke="#A9A8DC" stroke-width=".55" fill="none"/><path d="${posts}" stroke="#6C6AC4" stroke-width="1.8" fill="none"/>`);
}
// Rangée A, adossée au mur
bays.forEach((x, k) => frame(x, A0, A1, k === 3 ? 6.7 : H));
for (let k = 0; k < 3; k++) LV.forEach((z) => beams(bays[k], bays[k + 1], A0, A1, z));
// Contreventement dorsal (13) : croix au dos de la rangée
for (const k of [0, 1]) { bar([bays[k] + U, -0.03, 1.3], [bays[k + 1], -0.03, 3.5], 3.4, '#4C4AD8'); bar([bays[k] + U, -0.03, 3.5], [bays[k + 1], -0.03, 1.3], 3.4, '#4C4AD8'); }
mesh(U, 0.08, L, 0.92, 1.21, '#D6D5F7', '#6C6AC4');
pallet(0.25, 0.05, LV[3], 0.85); pallet(L + 0.25, 0.05, LV[3], 0.7); pallet(L + 1.4, 0.05, LV[3], 0.7); pallet(2 * L + 0.8, 0.05, LV[3], 0.85);
pallet(1.4, 0.05, 0, 0.55); pallet(L + 0.3, 0.05, LV[2], 0.75); pallet(L + 1.45, 0.05, 0, 0.7);
sabot(0, A1 - U);
// Rangées doubles B et C ; la travée du milieu est un passage
for (const [y0, y1] of [[B0, B1], [C0, C1]]) bays.forEach((x, k) => frame(x, y0, y1, y0 === B0 && k === 3 ? 6.7 : H));
for (let k = 0; k < 3; k++) for (const [y0, y1] of [[B0, B1], [C0, C1]]) LV.forEach((z, n) => { if (!(k === 1 && n === 0)) beams(bays[k], bays[k + 1], y0, y1, z); });
// Entretoises de jumelage (4)
for (const x of bays) for (const z of [1.6, 3.2, 5.1]) box(x + 0.02, B1, z, x + 0.08, C0, z + 0.08, ORANGE);
// Entretoise de portique (5), entre la rangée A et la rangée B, au bout de l'allée
box(3 * L, A1 - U - 0.15, 6.7, 3 * L + U, B0 + U + 0.15, 6.84, BLUE);
// Protection au-dessus de l'allée pont (6)
mesh(L + U, B0 + 0.08, 2 * L, B1 - 0.08, 2.41, '#D6D5F7', '#4C4AD8'); mesh(L + U, C0 + 0.08, 2 * L, C1 - 0.08, 2.41, '#D6D5F7', '#4C4AD8');
// Planchers (8)
box(U, C0 + 0.08, 1.2, L, C1 - 0.08, 1.24, PANEL); mesh(U, B0 + 0.08, L, B1 - 0.08, 1.21, '#D6D5F7', '#6C6AC4');
// Traverses de support de palette (15), niveau 2 de la rangée C, première travée
for (let q = 0; q < 5; q++) box(0.45 + q * 0.44, C0 + 0.02, 2.4, 0.56 + q * 0.44, C1 - 0.02, 2.47, STEEL);
// Supports pour conteneurs et conteneurs (14)
for (const x of [2 * L + 0.25, 2 * L + 1.2, 2 * L + 1.55, 2 * L + 2.45]) box(x, C0 + 0.01, 4.8, x + 0.1, C1 - 0.01, 4.88, STEEL);
box(2 * L + 1.5, C0 + 0.04, 4.89, 2 * L + 2.56, C1 - 0.06, 5.45, BIN);
for (const x of [0.2, 1.4]) pallet(L + x, C0 + 0.05, LV[3], 0.7);
for (const x of [0.2, 1.4]) pallet(L + x, B0 + 0.05, LV[3], 0.7);
for (const x of [0.2, 1.4]) pallet(x, C0 + 0.05, LV[3], 0.7);
for (const x of [0.2, 1.4]) pallet(x, B0 + 0.05, LV[3], 0.7);
pallet(1.4, C0 + 0.05, LV[2], 0.7); pallet(0.2, B0 + 0.05, LV[2], 0.7);
pallet(L + 0.25, C0 + 0.05, LV[2], 0.65);
pallet(2 * L + 0.25, C0 + 0.05, LV[1], 0.7); pallet(2 * L + 1.4, C0 + 0.05, LV[0], 0.75); pallet(2 * L + 0.3, C0 + 0.05, 0, 0.55);
pallet(1.35, C0 + 0.05, 0, 0.5); pallet(2 * L + 1.4, C0 + 0.05, LV[2], 0.6);
// Protection d'extrémité (9)
box(-0.34, B0 - 0.12, 0.26, -0.26, C1 + 0.26, 0.42, ORANGE); box(-0.34, B0 - 0.12, 0.04, -0.26, C1 + 0.26, 0.14, ORANGE);
for (const y of [B0 - 0.12, B1 + 0.08, C1 + 0.18]) box(-0.42, y, 0, -0.34, y + 0.1, 0.52, ORANGE);
// Protections d'allée transversale (10), de part et d'autre du passage
for (const x of [2 * L - 0.14, L + U + 0.06]) box(x, B0, 0, x + 0.07, C1, 0.42, PANEL);
sabot(2 * L - 0.02, C1 - U); sabot(L - 0.02, C1 - U); sabot(3 * L, C1 - U);
// Console de dépose palette (12), en bout de la rangée B
box(-1.0, B0 + 0.02, 2.28, 0, B0 + 0.1, 2.4, ORANGE); box(-1.0, B1 - 0.1, 2.28, 0, B1 - 0.02, 2.4, ORANGE); box(-1.0, B0 + 0.1, 2.28, -0.92, B1 - 0.1, 2.4, ORANGE);
bar([-0.75, B1 - 0.06, 2.28], [-0.01, B1 - 0.06, 1.7], 4, '#F4601C');
pallet(-0.98, B0 + 0.05, 2.4, 0.8, CARTON, 0.95, 0.9);
// Signalétique d'allée (16)
plate(-0.02, A1 - 0.34, 3.05, 0.42, 0.32, label('A1'));
plate(-0.02, B0 - 0.16, 3.75, 0.42, 0.32, label('A2'));
plate(-0.02, C1 - 0.3, 3.05, 0.42, 0.32, label('B1'));
// Notice de charges (17)
plate(-0.02, C0 + 0.02, 1.5, 0.46, 0.5, (w, h) => `<rect width="${w}" height="${h * 0.22}" fill="#1C1894"/>${[0.36, 0.5, 0.64].map((q) => `<rect x="${w * 0.42}" y="${h * q}" width="${w * 0.5}" height="2" fill="#8D8BE6"/>`).join('')}<rect x="${w * 0.1}" y="${h * 0.34}" width="${w * 0.24}" height="${h * 0.2}" fill="#F4601C"/><rect x="${w * 0.1}" y="${h * 0.62}" width="${w * 0.24}" height="${h * 0.2}" fill="#D98A06"/>`);

/* ---------- Ordre de peinture : du plus éloigné au plus proche ---------- */
const E = 1e-6;
const screen = (b) => { const c = []; for (const x of [b[0], b[3]]) for (const y of [b[1], b[4]]) for (const z of [b[2], b[5]]) c.push(P(x, y, z)); return [Math.min(...c.map((q) => q[0])), Math.min(...c.map((q) => q[1])), Math.max(...c.map((q) => q[0])), Math.max(...c.map((q) => q[1]))]; };
items.forEach((i) => { i.s = screen(i.b); i.after = []; i.n = 0; });
/** a doit être peint avant b */
const behind = (a, b) => a[0] >= b[3] - E || a[4] <= b[1] + E || a[5] <= b[2] + E;
for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
  const [a, b] = [items[i], items[j]];
  if (a.s[0] > b.s[2] || b.s[0] > a.s[2] || a.s[1] > b.s[3] || b.s[1] > a.s[3]) continue;
  const ab = behind(a.b, b.b), ba = behind(b.b, a.b);
  if (ab === ba) continue;
  const [p, q] = ab ? [a, b] : [b, a];
  p.after.push(q); q.n++;
}
const done = new Set(), order = [];
const depth = (i) => (i.b[0] + i.b[3]) - (i.b[1] + i.b[4]) - (i.b[2] + i.b[5]) * 0.3;
while (order.length < items.length) {
  const free = items.filter((i) => !done.has(i) && i.n <= 0);
  const pick = (free.length ? free : items.filter((i) => !done.has(i)).sort((a, b) => depth(b) - depth(a))).slice(0, free.length || 1);
  for (const i of pick) { done.add(i); order.push(i); i.after.forEach((q) => q.n--); }
}

/* ---------- Repères : [numéro, position du cartouche, points visés] ---------- */
const CALLOUTS = JSON.parse(fs.readFileSync(new URL('./schema-reperes.json', import.meta.url)));
const lead = CALLOUTS.map(({ n, at, to }) => to.map((t) => {
  const [tx, ty] = P(...t).map(f1);
  return `<path d="M${at[0]},${at[1]}L${tx},${ty}" stroke="#fff" stroke-width="3.4" stroke-opacity=".75" fill="none"/><path d="M${at[0]},${at[1]}L${tx},${ty}" stroke="#141070" stroke-width="1.3" fill="none"/><circle cx="${tx}" cy="${ty}" r="4" fill="#F4601C" stroke="#fff" stroke-width="1.3"/>`;
}).join('')).join('');
const tags = CALLOUTS.map(({ n, at }) => `<rect x="${at[0] - 19}" y="${at[1] - 16}" width="38" height="32" rx="4" fill="#fff" stroke="#1C1894" stroke-width="2"/><text x="${at[0]}" y="${at[1] + 7}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="20" fill="#1C1894">${n}</text>`).join('');

const xs = items.flatMap((i) => [i.s[0], i.s[2]]).concat(CALLOUTS.flatMap((c) => [c.at[0] - 24, c.at[0] + 24]));
const ys = items.flatMap((i) => [i.s[1], i.s[3]]).concat(CALLOUTS.flatMap((c) => [c.at[1] - 22, c.at[1] + 22]));
const vb = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].map((v) => Math.round(v));
const floor = `<polygon points="${pts([P(-1.6, -0.6, 0), P(3 * L + 0.8, -0.6, 0), P(3 * L + 0.8, C1 + 0.9, 0), P(-1.6, C1 + 0.9, 0)])}" fill="#F1F1FA"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}" role="img" aria-label="Schéma des éléments d'un rayonnage à palettes, repérés de 1 à 17">${floor}${order.map((i) => i.svg).join('')}${lead}${tags}</svg>`;
fs.writeFileSync('/tmp/schema.svg', svg);
fs.writeFileSync(new URL('../src/report/termSchema.ts', import.meta.url),
  `/** Schéma de terminologie du rapport. Fichier généré par scripts/build-schema.mjs : ne pas modifier à la main. */\nexport const TERM_SCHEMA_SVG =\n  '${svg.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}';\n`);
console.log('viewBox', vb.join(' '), '|', Math.round(svg.length / 1024), 'Ko |', items.length, 'pièces');
