/**
 * Pied de page ajouté directement dans le PDF.
 *
 * Sur iPhone, l'impression d'Apple ignore les zones de marge CSS (@bottom-left…), donc le pied de page
 * du rapport n'apparaît pas. On imprime le rapport avec des marges fixes, puis on écrit le pied de page
 * sur chaque page du PDF obtenu. Le nombre de pages est alors connu : « Page 3 / 10 » est toujours juste.
 */
import { PDFDocument, rgb, StandardFonts, type PDFFont } from 'pdf-lib';
import type { FooterParts } from './reportHtml';

const MM = 72 / 25.4;

/** Marges d'impression sur iPhone, en points : les mêmes que celles du rapport sur Chrome (16, 14, 22, 14 mm) */
export const STAMPED_MARGINS = { top: Math.round(16 * MM), right: Math.round(14 * MM), bottom: Math.round(22 * MM), left: Math.round(14 * MM) };

const SIZE = 7;
const LEADING = 8.6;
const COLOR = rgb(0x5a / 255, 0x5b / 255, 0x79 / 255);
const LEFT_W = 48 * MM;
const RIGHT_W = 28 * MM;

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

/** Écrit le pied de page sur toutes les pages sauf la première (la page de garde a le sien). */
export async function stampFooter(pdf: Uint8Array, parts: FooterParts): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdf);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const left = parts.left.map((t) => printable(font, t));
  const center = printable(font, parts.center);

  pages.forEach((page, i) => {
    if (i === 0) return;
    const { width } = page.getSize();
    const x0 = STAMPED_MARGINS.left;
    const x1 = width - STAMPED_MARGINS.right;
    // Première ligne à 3 mm sous le bas du contenu, comme sur Chrome
    const top = STAMPED_MARGINS.bottom - 3 * MM - SIZE;
    const draw = (text: string, x: number, line: number) => page.drawText(text, { x, y: top - line * LEADING, size: SIZE, font, color: COLOR });

    left.forEach((t, k) => draw(t, x0, k));

    const pageText = `Page ${i + 1} / ${total}`;
    draw(pageText, x1 - font.widthOfTextAtSize(pageText, SIZE), 0);

    const cx0 = x0 + LEFT_W;
    const cw = x1 - RIGHT_W - cx0;
    wrap(font, center, cw).slice(0, 4).forEach((t, k) => draw(t, cx0 + (cw - font.widthOfTextAtSize(t, SIZE)) / 2, k));
  });

  return doc.save();
}
