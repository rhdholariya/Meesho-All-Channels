import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { addFittedLabel, labelArea, LABEL_HEIGHT, LABEL_WIDTH } from "../src/lib/label-fit.ts";

/** A made-up label, drawn with the same commands as Meesho's. */
async function original({ invoice = true, product = 535, rename = (s) => s } = {}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = doc.context.register(doc.context.obj({ Type: "Font", Subtype: "Type1", BaseFont: "Helvetica" }));
  page.node.set(PDFName.of("Resources"), doc.context.obj({ Font: { F: font } }));
  const t = (x, y, text) => `q\nBT\n/F 10 Tf\n${x} ${y} Td\n(${text})Tj\nET\nQ`;
  const line = (x1, y1, x2, y2) => `q\n0 0 0 RG\n2 w\n${x1} ${y1} m\n${x2} ${y2} l\nS\nQ`;
  const body = [
    t(19, 812, "Customer Address"), line(12, 829, 582, 829), line(14, 734, 257, 734), t(19, 718, "If undelivered, return to:"), line(12, product + 15, 583, product + 15),
    t(20, product, "Product Details"), t(19, product - 34, "SKU_L_75"), line(14, product - 40, 156, product - 40), line(156, product - 40, 439, product - 40), line(439, product - 40, 581, product - 40),
    ...(invoice ? [t(265, product - 53, "TAX INVOICE"), line(12, product - 61, 583, product - 61), t(18, product - 70, "BILL TO / SHIP TO"), line(14, product - 148, 224, product - 148), line(222, product - 148, 581, product - 148), t(19, product - 162, "Description"), line(12, product - 264, 583, product - 264)] : []),
  ];
  page.node.set(PDFName.of("Contents"), doc.context.register(doc.context.flateStream(rename(body.join("\n")))));
  return PDFDocument.load(await doc.save());
}

test("the label is cut on Meesho's line before the tax invoice, or before the prices", async () => {
  for (const product of [535, 512]) {
    const page = (await original({ product })).getPage(0);
    assert.deepEqual(labelArea(page, "invoice"), { left: 11.5, right: 583.5, top: 830.5, bottom: product - 41.5 });
    assert.deepEqual(labelArea(page, "prices"), { left: 11.5, right: 583.5, top: 830.5, bottom: product - 149.5 });
  }
});

test("an exchange label has no invoice and ends with its last line", async () => {
  const page = (await original({ invoice: false })).getPage(0);
  assert.equal(labelArea(page, "invoice").bottom, 535 - 41.5);
  assert.equal(labelArea(page, "prices").bottom, 535 - 41.5);
});

test("the label fills the roll without being stretched, and its drawing is copied unchanged", async () => {
  const source = await original();
  const target = await PDFDocument.create();
  assert.equal(await addFittedLabel(source.getPage(0), target, "invoice"), true);
  const saved = await PDFDocument.load(await target.save());
  const page = saved.getPage(0);
  assert.deepEqual([page.getWidth(), page.getHeight()].map(Math.round), [LABEL_WIDTH, LABEL_HEIGHT].map(Math.round));
  const forms = saved.context.enumerateIndirectObjects().map(([, o]) => o).filter((o) => o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype"))?.toString() === "/Form");
  assert.equal(forms.length, 1);
  const area = labelArea(source.getPage(0), "invoice");
  assert.deepEqual(forms[0].dict.get(PDFName.of("BBox")).asArray().map((n) => n.asNumber()), [area.left, area.bottom, area.right, area.top]);
  // As long as the roll allows, less the edge the printer cannot reach
  assert.ok(((LABEL_HEIGHT - 8) / (area.right - area.left)) * (area.top - area.bottom) <= LABEL_WIDTH - 8 + 3);
});

test("a page that is not a known label is refused, so it is printed whole instead", async () => {
  const pages = [await PDFDocument.create().then((d) => (d.addPage(), d.save())).then((b) => PDFDocument.load(b)), await original({ rename: (s) => s.replace("Product Details", "Something else") }), await original({ rename: (s) => `${s}\n${s}` })];
  for (const source of pages) {
    const target = await PDFDocument.create();
    assert.equal(await addFittedLabel(source.getPage(0), target, "invoice"), false);
    assert.equal(target.getPages().length, 0);
  }
});
