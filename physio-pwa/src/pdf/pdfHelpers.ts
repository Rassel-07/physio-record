import { rgb, type PDFFont, type PDFPage } from 'pdf-lib';

export const A4_WIDTH = 595;
export const A4_HEIGHT = 842;

export const PDF_INK_BLACK = rgb(20 / 255, 20 / 255, 24 / 255);
export const PDF_INK_VALUE = rgb(18 / 255, 28 / 255, 72 / 255);
export const PDF_RULE_GRAY = rgb(160 / 255, 160 / 255, 168 / 255);
export const PDF_WATERMARK_GRAY = rgb(232 / 255, 232 / 255, 234 / 255);
export const PDF_BANNER_DARK = rgb(26 / 255, 28 / 255, 34 / 255);
export const PDF_BRAND_MAGENTA = rgb(176 / 255, 21 / 255, 90 / 255);
export const PDF_BRAND_ORANGE = rgb(217 / 255, 103 / 255, 34 / 255);
export const PDF_WHITE = rgb(1, 1, 1);

/** Convert top-down Y (from top edge of A4 page) to pdf-lib bottom-up Y. */
export function pdfY(topY: number): number {
  return A4_HEIGHT - topY;
}

/**
 * Wraps text into lines that strictly fit within `maxWidth` points using actual font glyph
 * widths, breaking ultra-long unbroken tokens safely so nothing ever overflows horizontally.
 */
export function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const sanitized = text.replace(/\r\n/g, '\n');
  const paragraphs = sanitized.split('\n');
  const allLines: string[] = [];

  for (const rawPara of paragraphs) {
    const para = rawPara.trim();
    if (!para) {
      allLines.push('');
      continue;
    }

    const words = para.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          allLines.push(currentLine);
          currentLine = '';
        }
        // Check if single word itself exceeds maxWidth -> split by character cleanly
        if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
          currentLine = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            const nextChunk = chunk + ch;
            if (font.widthOfTextAtSize(nextChunk, fontSize) <= maxWidth) {
              chunk = nextChunk;
            } else {
              if (chunk) allLines.push(chunk);
              chunk = ch;
            }
          }
          currentLine = chunk;
        }
      }
    }
    if (currentLine) {
      allLines.push(currentLine);
    }
  }

  return allLines.length > 0 ? allLines : [''];
}

export function drawWrappedLines(
  page: PDFPage,
  lines: string[],
  x: number,
  firstBaselineTopY: number,
  lineHeight: number,
  font: PDFFont,
  fontSize: number,
  color = PDF_INK_VALUE
): number {
  let baseline = firstBaselineTopY;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 0) {
      page.drawText(line, {
        x,
        y: pdfY(baseline),
        size: fontSize,
        font,
        color
      });
    }
    if (i < lines.length - 1) {
      baseline += lineHeight;
    }
  }
  return baseline;
}

export function splitLinesToFitHeight(
  lines: string[],
  lineHeight: number,
  maxHeightPt: number
): { fitLines: string[]; remainingLines: string[] } {
  if (lines.length === 0) return { fitLines: [], remainingLines: [] };
  const maxLines = Math.max(1, Math.floor(maxHeightPt / lineHeight));
  if (lines.length <= maxLines) {
    return { fitLines: lines, remainingLines: [] };
  }
  return {
    fitLines: lines.slice(0, maxLines),
    remainingLines: lines.slice(maxLines)
  };
}

export function sanitizeFileSegment(input: string): string {
  const cleaned = input.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned.slice(0, 48) || 'Patient';
}

/**
 * Draws a crisp balancing-person mark scaled onto any PDF page (watermark or badge).
 */
export function drawBalancingPersonMark(
  page: PDFPage,
  centerX: number,
  centerTopY: number,
  scale: number,
  opts: {
    headColor: ReturnType<typeof rgb>;
    torsoColor: ReturnType<typeof rgb>;
    legColor: ReturnType<typeof rgb>;
    opacity?: number;
  }
): void {
  const op = opts.opacity ?? 1;
  // Coordinates relative to (0, 0) center matching our balancing-person mark
  // Head circle above center
  page.drawCircle({
    x: centerX - 1.5 * scale,
    y: pdfY(centerTopY - 21 * scale),
    size: 4.9 * scale,
    color: opts.headColor,
    opacity: op
  });

  // Outstretched horizontal arms bar
  const armWidth = 44 * scale;
  const armHeight = 6.2 * scale;
  page.drawRectangle({
    x: centerX - armWidth / 2,
    y: pdfY(centerTopY - 8 * scale) - armHeight,
    width: armWidth,
    height: armHeight,
    color: opts.torsoColor,
    opacity: op
  });

  // Rounded caps on outstretched arms
  page.drawCircle({
    x: centerX - armWidth / 2,
    y: pdfY(centerTopY - 8 * scale + armHeight / 2),
    size: armHeight / 2,
    color: opts.torsoColor,
    opacity: op
  });
  page.drawCircle({
    x: centerX + armWidth / 2,
    y: pdfY(centerTopY - 8 * scale + armHeight / 2),
    size: armHeight / 2,
    color: opts.torsoColor,
    opacity: op
  });

  // Upper torso vertical trunk
  const trunkW = 6.2 * scale;
  const trunkH = 14 * scale;
  page.drawRectangle({
    x: centerX - trunkW / 2,
    y: pdfY(centerTopY - 5 * scale) - trunkH,
    width: trunkW,
    height: trunkH,
    color: opts.torsoColor,
    opacity: op
  });
  page.drawCircle({
    x: centerX,
    y: pdfY(centerTopY + 9 * scale),
    size: trunkW / 2,
    color: opts.torsoColor,
    opacity: op
  });

  // Horizontal raised thigh leg rightwards
  const thighW = 22 * scale;
  const thighH = 6.0 * scale;
  page.drawRectangle({
    x: centerX - 1 * scale,
    y: pdfY(centerTopY + 11.5 * scale) - thighH,
    width: thighW,
    height: thighH,
    color: opts.legColor,
    opacity: op
  });
  page.drawCircle({
    x: centerX + thighW - 1 * scale,
    y: pdfY(centerTopY + 11.5 * scale + thighH / 2),
    size: thighH / 2,
    color: opts.legColor,
    opacity: op
  });

  // Angled standing leg downward-left using clean thick stroke line
  page.drawLine({
    start: { x: centerX + 1.5 * scale, y: pdfY(centerTopY + 14.5 * scale) },
    end: { x: centerX - 6.8 * scale, y: pdfY(centerTopY + 39 * scale) },
    thickness: 6.0 * scale,
    color: opts.legColor,
    opacity: op
  });
  page.drawCircle({
    x: centerX - 6.8 * scale,
    y: pdfY(centerTopY + 39 * scale),
    size: 3.0 * scale,
    color: opts.legColor,
    opacity: op
  });
  page.drawCircle({
    x: centerX + 1.5 * scale,
    y: pdfY(centerTopY + 14.5 * scale),
    size: 3.0 * scale,
    color: opts.legColor,
    opacity: op
  });
}
