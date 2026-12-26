import { PDFArray, PDFRawStream, decodePDFRawStream, degrees, type PDFDocument, type PDFPage } from "pdf-lib";

/**
 * Puts a Meesho label on a 3 x 5 inch thermal roll: the original label, cut above the invoice's price table and
 * enlarged. Nothing on it is moved, redrawn or stretched. It is wider than it is tall, so it lies sideways on the
 * roll, which is what makes it larger.
 */
export const LABEL_WIDTH = (75 / 25.4) * 72;
export const LABEL_HEIGHT = (125 / 25.4) * 72;
/** Marks a finished PDF, so it is recognised when it is chosen again by mistake. */
export const ROLL_SUBJECT = "Sorted labels, 3 x 5 inch roll";

/** Roll printers cannot print to the very edge. */
const EDGE = 4;

/** Where the label ends: before the whole invoice, or before its price table only. */
export type CutAt = "invoice" | "prices";

interface Box {
  left: number;
  bottom: number;
  right: number;
  top: number;
}

/** The part of the page to print, taken from Meesho's own lines. Null when the page is not a label as we know it. */
export function labelArea(page: PDFPage, cutAt: CutAt): Box | null {
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => page.doc.context.lookup(ref)) : [contents];
  let source = "";
  for (const stream of streams) {
    if (!(stream instanceof PDFRawStream)) return null;
    for (const byte of decodePDFRawStream(stream).decode()) source += String.fromCharCode(byte);
    source += "\n";
  }
  const heightOf = (text: string) => {
    const found = [...source.matchAll(new RegExp(`([\\d.]+) ([\\d.]+) Td\\s+(?:[^()]*?)\\(${text}\\)\\s*Tj`, "g"))];
    return found.length === 1 ? Number(found[0][2]) : null;
  };
  // Straight lines, with half of their thickness of 2
  const flat = [...source.matchAll(/([\d.]+) ([\d.]+) m\s+([\d.]+) ([\d.]+) l\s+S/g)]
    .map((m) => m.slice(1).map(Number))
    .filter(([x1, y1, x2, y2]) => Math.abs(y1 - y2) < 0.1 && Math.abs(x2 - x1) > 100)
    .map(([x1, y, x2]) => ({ from: Math.min(x1, x2), to: Math.max(x1, x2), y }));
  const product = heightOf("Product Details");
  if (heightOf("Customer Address") === null || product === null || !flat.length) return null;

  const left = Math.min(...flat.map((l) => l.from));
  const right = Math.max(...flat.map((l) => l.to));
  const top = Math.max(...flat.map((l) => l.y));
  const next = heightOf(cutAt === "invoice" || heightOf("Description") === null ? "TAX INVOICE" : "Description");
  // The line just above the first part that is left out. An exchange label has no invoice and ends with its last line.
  const ends = flat.filter((l) => l.y < product && (next === null || (l.y > next && l.y < next + 25))).map((l) => l.y);
  if (!ends.length) return null;
  const bottom = Math.min(...ends);
  if (right - left < 400 || top - bottom < 200) return null;
  return { left: left - 0.5, right: right + 0.5, top: top + 1.5, bottom: bottom - 1.5 };
}

/** Adds the enlarged label as a 75 x 125 mm page. Returns false, adding nothing, when the page is not a known label. */
export async function addFittedLabel(source: PDFPage, target: PDFDocument, cutAt: CutAt): Promise<boolean> {
  let area: Box | null = null;
  try {
    area = labelArea(source, cutAt);
  } catch {
    // Drawn in a way we do not know
  }
  if (!area) return false;
  const drawn = await target.embedPage(source, area);
  const scale = Math.min((LABEL_HEIGHT - EDGE * 2) / drawn.width, (LABEL_WIDTH - EDGE * 2) / drawn.height);
  const [long, short] = [drawn.width * scale, drawn.height * scale];
  // Turned a quarter to the left: its left edge is at the bottom of the roll
  target.addPage([LABEL_WIDTH, LABEL_HEIGHT]).drawPage(drawn, {
    x: (LABEL_WIDTH + short) / 2,
    y: (LABEL_HEIGHT - long) / 2,
    xScale: scale,
    yScale: scale,
    rotate: degrees(90),
  });
  return true;
}

/** Puts any other page on the roll as it is: whole, centred and as large as it fits. */
export async function addWholePage(source: PDFPage, target: PDFDocument) {
  const drawn = await target.embedPage(source);
  const scale = Math.min(LABEL_WIDTH / drawn.width, LABEL_HEIGHT / drawn.height);
  target.addPage([LABEL_WIDTH, LABEL_HEIGHT]).drawPage(drawn, { x: (LABEL_WIDTH - drawn.width * scale) / 2, y: (LABEL_HEIGHT - drawn.height * scale) / 2, xScale: scale, yScale: scale });
}
