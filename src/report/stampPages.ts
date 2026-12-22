/**
 * Logo, décor et pied de page ajoutés directement dans le PDF.
 *
 * Sur iPhone, l'impression d'Apple ignore les cases de marge CSS (@top-left, @bottom-left…) : le rapport sortirait sans
 * logo ni pied de page. On l'imprime avec des marges fixes, puis on écrit l'habillage sur chaque page du PDF obtenu.
 * Le nombre de pages est alors connu : « Page 3 sur 10 » est toujours juste.
 */
import { PDFDocument, rgb, StandardFonts, type PDFFont } from 'pdf-lib';
import { LOGO_DATA_URI, LOGO_RATIO } from './logo';
import { DECOR_COVER, DECOR_FOOT, DECOR_TOP, FOOT_COLOR, FOOT_H, FOOT_SIDE_W, LOGO_COVER, LOGO_PAGE, PAGE, RULE_COLOR } from './pageDecor';
import type { FooterParts } from './reportHtml';

const MM = 72 / 25.4;

/** Marges d'impression sur iPhone, en points : les mêmes que celles du rapport sur Chrome */
export const STAMPED_MARGINS = { top: Math.round(PAGE.top * MM), right: Math.round(PAGE.side * MM), bottom: Math.round(PAGE.bottom * MM), left: Math.round(PAGE.side * MM) };

const SIZE = 6.5;
const LEADING = 8.8;
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

/** Remplace les caractères que la police standard du PDF ne sait pas écrire */
function printable(font: PDFFont, text: string): string {
  const swaps: Record<string, string> = { ' ': ' ', ' ': ' ', '‑': '-', '–': '-', '—': '-', '’': "'" };
  let out = '';
  for (const ch of text) {
    const c = swaps[ch] ?? ch;
    try {
      font.encodeText(c);
      out += c;
    } catch {
      out += '?';
    }
  }
  return out;
}

/** Coupe un texte en lignes qui tiennent dans la largeur donnée */
function wrap(font: PDFFont, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(next, SIZE) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Écrit logo, décor et pied de page sur toutes les pages. La page de garde n'a ni référence ni numéro. */
export async function stampPages(pdf: Uint8Array, parts: FooterParts): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdf);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [logo, top, cover, foot] = await Promise.all([LOGO_DATA_URI, DECOR_TOP.uri, DECOR_COVER.uri, DECOR_FOOT.uri].map((u) => doc.embedJpg(u)));
  const pages = doc.getPages();
  const color = hex(FOOT_COLOR);
  const midW = (210 - 2 * FOOT_SIDE_W) * MM;
  const legal = parts.center.flatMap((t) => wrap(font, printable(font, t), midW)).slice(0, 4);

  pages.forEach((page, i) => {
    const { width, height } = page.getSize();
    const first = i === 0;
    /** Image placée depuis le haut de la feuille, en millimètres */
    const fromTop = (img: typeof logo, x: number, y: number, w: number, h: number) => page.drawImage(img, { x, y: height - (y + h) * MM, width: w * MM, height: h * MM });

    if (first) fromTop(cover, width - DECOR_COVER.w * MM, 0, DECOR_COVER.w, DECOR_COVER.h);
    else fromTop(top, 0, 0, DECOR_TOP.w, DECOR_TOP.h);
    const l = first ? LOGO_COVER : LOGO_PAGE;
    const lw = l.h * LOGO_RATIO;
    fromTop(logo, first ? l.side * MM : width - (l.side + lw) * MM, l.top, lw, l.h);

    page.drawImage(foot, { x: 0, y: 0, width: DECOR_FOOT.w * MM, height: DECOR_FOOT.h * MM });
    page.drawLine({ start: { x: 0, y: FOOT_H * MM }, end: { x: width, y: FOOT_H * MM }, thickness: 1.2, color: hex(RULE_COLOR) });

    const y0 = (FOOT_H - 2.2) * MM - SIZE;
    const draw = (text: string, x: number, line: number) => page.drawText(text, { x, y: y0 - line * LEADING, size: SIZE, font, color });
    legal.forEach((t, k) => draw(t, (width - font.widthOfTextAtSize(t, SIZE)) / 2, k));
    if (first) return;
    wrap(font, printable(font, parts.left), (FOOT_SIDE_W - 8) * MM).slice(0, 3).forEach((t, k) => draw(t, 6 * MM, k));
    const pageText = `Page ${i + 1} sur ${pages.length}`;
    draw(pageText, width - 8 * MM - font.widthOfTextAtSize(pageText, SIZE), 0);
  });

  return doc.save();
}
