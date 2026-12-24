import { readLabelPage } from "./label-parser.ts";

/** Packing order for a PDF of shipping labels. No file or browser access here. */

type Kind = "Adult" | "Baby";
export interface LabelProduct {
  kind: Kind;
  size: string;
  pack: number;
}

/** Labels are packed courier by courier, in this order. One courier's labels all stay together. */
export const COURIERS = ["Delhivery", "Shadowfax", "Xpress Bees", "Valmo"] as const;
const OTHER_COURIER = "Other courier";

/** The products of one courier, in this order. */
const SEQUENCE: LabelProduct[] = [
  ...["M", "L", "XL", "XXL"].map((size) => ({ kind: "Adult" as const, size, pack: 20 })),
  ...["S", "M"].flatMap((size) => [25, 50, 75].map((pack) => ({ kind: "Baby" as const, size, pack }))),
  { kind: "Baby", size: "L", pack: 25 },
  { kind: "Baby", size: "L", pack: 50 },
];
/** Most orders are this one, so it closes each courier's part, after everything that needs separate packing. */
const LAST: LabelProduct = { kind: "Baby", size: "L", pack: 75 };

const SIZES = ["NB", "S", "M", "L", "XL", "XXL"];
const same = (a: LabelProduct, b: LabelProduct) => a.kind === b.kind && a.size === b.size && a.pack === b.pack;
export const productName = (p: LabelProduct) => `${p.kind === "Adult" ? "Adult Diaper" : "Baby Diaper"} ${p.size}, ${p.pack} Pcs`;

/** Reads "Baby Diapar || L Size || 9 to 14 Kg capacity || 75 Pcs Of 1 Pack" and the wordier product names. */
export function productFromDescription(text: string): LabelProduct | null {
  const kind = /\badult\b/i.test(text) ? "Adult" : /\bbab(?:y|ies)\b/i.test(text) ? "Baby" : null;
  const short = text.match(/\b(XXL|XL|L|M|S|NB)\s*-?\s*size\b/i)?.[1] ?? text.match(/\bsize\s*[:-]?\s*(XXL|XL|L|M|S|NB)\b/i)?.[1];
  const words: [RegExp, string][] = [
    [/\b(?:xx|double extra)[ -]?large\b/i, "XXL"],
    [/\b(?:x|extra)[ -]?large\b/i, "XL"],
    [/\blarge\b/i, "L"],
    [/\bmedium\b/i, "M"],
    [/\bsmall\b/i, "S"],
    [/\bnew ?born\b/i, "NB"],
  ];
  const size = short?.toUpperCase() ?? words.find(([word]) => word.test(text))?.[1];
  const pack = Number(text.match(/\b(\d{1,3})\s*(?:pcs|pc|pieces?)\b/i)?.[1] ?? text.match(/\bpack of (\d{1,3})\b/i)?.[1]);
  return kind && size && pack ? { kind, size, pack } : null;
}

/** Reads SKUs such as R00A_XL_20 and ARUHI_GRN_L_75. Every 20 pack sold is an adult diaper. */
export function productFromSku(sku: string): LabelProduct | null {
  const match = sku.match(/_(NB|XXL|XL|L|M|S)_(\d{1,3})$/i);
  if (!match) return null;
  const pack = Number(match[2]);
  return { kind: /^R00A_/i.test(sku) || pack === 20 ? "Adult" : "Baby", size: match[1].toUpperCase(), pack };
}

export interface PageInfo {
  /** Position in the uploaded files, from 0. */
  index: number;
  subOrderNo: string;
  sku: string;
  description: string;
  courier: string;
  product: LabelProduct | null;
}

export type ReadPage = { kind: "label"; info: PageInfo } | { kind: "attached" } | { kind: "other" } | { kind: "problem"; reason: string };

function courierOf(tokens: string[]) {
  const found = new Set<string>();
  for (const token of tokens) {
    const name = token.toLowerCase().replace(/[^a-z]/g, "");
    // Only a line with nothing but the courier's name: an address may mention a courier's office.
    if (name === "delhivery") found.add("Delhivery");
    else if (name === "shadowfax") found.add("Shadowfax");
    else if (name === "xpressbees") found.add("Xpress Bees");
    else if (name === "valmo" || name === "valmoplus") found.add("Valmo");
  }
  return found.size === 1 ? [...found][0] : OTHER_COURIER;
}

/** Reads what decides a page's place. `texts` are the page's pieces of text, in order. */
export function readSortPage(texts: string[], index: number): ReadPage {
  const tokens = texts.map((t) => t.trim()).filter(Boolean);
  const page = readLabelPage(texts);
  if (!tokens.some((t) => /^Customer Address/i.test(t))) {
    // The rest of an invoice that did not fit on its label's page has to stay behind that label.
    const list = tokens.some((t) => /^(?:Picklist|Sub Order No\.?|Manifest.*|Courier\s*:.*)$/i.test(t));
    return list || tokens.length === 0 ? { kind: "other" } : { kind: "attached" };
  }
  if (page.kind === "problem") return page;
  if (page.kind === "other") return { kind: "other" };

  const productAt = tokens.findIndex((t) => /^Product Details/i.test(t));
  const orderAt = tokens.findIndex((t, i) => i > productAt && /^Order No\.?$/i.test(t));
  const sku = orderAt >= 0 ? tokens[orderAt + 1] ?? "" : "";

  const descriptionAt = tokens.findIndex((t, i) => i > productAt && /^Description$/i.test(t));
  const totalAt = descriptionAt < 0 ? -1 : tokens.findIndex((t, i) => i > descriptionAt && /^Total$/i.test(t));
  const hsnAt = totalAt < 0 ? -1 : tokens.findIndex((t, i) => i > totalAt && /^\d{4,8}$/.test(t));
  const description = hsnAt < 0 ? "" : tokens.slice(totalAt + 1, hsnAt).join(" ");

  return {
    kind: "label",
    info: {
      index,
      subOrderNo: page.subOrderNos[0],
      sku,
      description,
      courier: courierOf(productAt >= 0 ? tokens.slice(0, productAt) : tokens),
      product: productFromDescription(description),
    },
  };
}

export interface SortGroup {
  name: string;
  /** Main groups follow the packing order. The others need a look. */
  type: "sequence" | "other-product" | "unreadable" | "last" | "other-pages";
  /** Empty for pages that are not labels. */
  courier: string;
  /** Size and pack, when they are known. */
  product: LabelProduct | null;
  labels: number;
  /** Where the group starts and ends in the sorted PDF, from 1. */
  from: number;
  to: number;
}

export interface SortPlan {
  /** Page positions of the original, in their new order. Always every page exactly once. */
  order: number[];
  groups: SortGroup[];
  labels: number;
  /** Labels whose product or courier could not be read, with the page they are now on. */
  attention: { page: number; originalPage: number; reason: string }[];
  repeated: string[];
}

/** Decides the new order. Labels of the same product and courier keep the order they had. */
export function planSort(pages: ReadPage[]): SortPlan {
  // An exchange label has no invoice, so its product comes from another label with the same SKU, or from the SKU itself.
  const bySku = new Map<string, LabelProduct>();
  for (const page of pages) if (page.kind === "label" && page.info.product && page.info.sku) bySku.set(page.info.sku, page.info.product);

  interface Item {
    pages: number[];
    group: string;
    type: SortGroup["type"];
    rank: number[];
    courier: string;
    product?: LabelProduct;
    reason?: string;
  }
  const items: Item[] = [];
  const seen = new Set<string>();
  const repeated = new Set<string>();

  pages.forEach((page, index) => {
    if (page.kind === "attached" && items.length) {
      items[items.length - 1].pages.push(index);
      return;
    }
    if (page.kind === "other" || page.kind === "attached") {
      items.push({ pages: [index], group: "Pages that are not labels", type: "other-pages", rank: [5], courier: "" });
      return;
    }
    if (page.kind === "problem") {
      items.push({ pages: [index], group: "Could not be read", type: "unreadable", rank: [3], courier: "", reason: page.reason });
      return;
    }
    const { info } = page;
    if (seen.has(info.subOrderNo)) repeated.add(info.subOrderNo);
    seen.add(info.subOrderNo);

    // The description decides. The SKU only stands in when there is none.
    const product = info.description ? info.product : bySku.get(info.sku) ?? productFromSku(info.sku);
    const at = COURIERS.indexOf(info.courier as (typeof COURIERS)[number]);
    const courierRank = at < 0 ? COURIERS.length : at;
    const reason = at < 0 ? "The courier could not be read" : undefined;
    const base = { pages: [index], courier: info.courier, reason };

    if (!product) {
      const name = info.description.replace(/\s+-\s+(?:Free Size|\w{1,3})$/i, "").slice(0, 80);
      if (name) items.push({ ...base, group: name, type: "other-product", rank: [1, courierRank, SEQUENCE.length, 9, 0, 0] });
      else items.push({ ...base, group: "Could not be read", type: "unreadable", rank: [1, courierRank, SEQUENCE.length + 1], reason: `No product description on the label (SKU ${info.sku || "missing"})` });
      return;
    }
    const step = SEQUENCE.findIndex((s) => same(s, product));
    if (same(product, LAST)) items.push({ ...base, product, group: productName(product), type: "last", rank: [1, courierRank, SEQUENCE.length + 2] });
    else if (step >= 0) items.push({ ...base, product, group: productName(product), type: "sequence", rank: [1, courierRank, step] });
    else items.push({ ...base, product, group: productName(product), type: "other-product", rank: [1, courierRank, SEQUENCE.length, product.kind === "Adult" ? 0 : 1, SIZES.indexOf(product.size), product.pack] });
  });

  const compare = (a: Item, b: Item) => {
    for (let i = 0; i < Math.max(a.rank.length, b.rank.length); i++) {
      const difference = (a.rank[i] ?? 0) - (b.rank[i] ?? 0);
      if (difference) return difference;
    }
    // Unlisted products without a known size are kept together by name
    if (a.type === "other-product" && a.group !== b.group) return a.group.localeCompare(b.group);
    return a.pages[0] - b.pages[0];
  };
  items.sort(compare);

  const plan: SortPlan = { order: [], groups: [], labels: 0, attention: [], repeated: [...repeated] };
  for (const item of items) {
    const from = plan.order.length + 1;
    plan.order.push(...item.pages);
    const isLabel = item.type !== "other-pages";
    if (isLabel) plan.labels++;
    if (item.reason) plan.attention.push({ page: from, originalPage: item.pages[0] + 1, reason: item.reason });

    let group = plan.groups[plan.groups.length - 1];
    if (!group || group.name !== item.group || group.type !== item.type || group.courier !== item.courier) {
      group = { name: item.group, type: item.type, courier: item.courier, product: item.product ?? null, labels: 0, from, to: from };
      plan.groups.push(group);
    }
    group.to = plan.order.length;
    group.labels++;
  }
  // A lost or repeated page would mean a lost order, so stop instead of making a wrong PDF.
  if (plan.order.length !== pages.length || new Set(plan.order).size !== pages.length) throw new Error("The pages do not add up, so no PDF was made.");
  return plan;
}

/** How many of each product there are over all couriers, in packing order. */
export function countProducts(groups: SortGroup[]) {
  const totals = new Map<string, { name: string; type: SortGroup["type"]; product: LabelProduct | null; labels: number }>();
  for (const { name, type, product, labels } of groups) {
    if (type === "other-pages") continue;
    const total = totals.get(name) ?? { name, type, product, labels: 0 };
    total.labels += labels;
    totals.set(name, total);
  }
  const place = ({ type, product }: { type: SortGroup["type"]; product: LabelProduct | null }) => {
    if (type === "sequence") return [0, SEQUENCE.findIndex((s) => same(s, product!)), 0, 0];
    if (type === "other-product") return product ? [1, product.kind === "Adult" ? 0 : 1, SIZES.indexOf(product.size), product.pack] : [2, 0, 0, 0];
    return [type === "unreadable" ? 3 : 4, 0, 0, 0];
  };
  return [...totals.values()].sort((a, b) => {
    const [x, y] = [place(a), place(b)];
    const i = x.findIndex((value, at) => value !== y[at]);
    return i < 0 ? a.name.localeCompare(b.name) : x[i] - y[i];
  });
}
