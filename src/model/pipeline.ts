import { sanitizeSaved, type SavedDeal } from "./storage";
import { runModel } from "./model";
import { SAMPLES } from "./samples";
import { encodeDeal } from "./share";
import { SBA } from "./sba";
import type { DealInputs } from "./types";

export const STAGES = [
  {
    id: "sourced",
    label: "Sourced",
    hint: "Found the listing or got an intro",
  },
  { id: "nda", label: "NDA", hint: "NDA signed, waiting on the CIM" },
  {
    id: "cim",
    label: "CIM review",
    hint: "Reading the confidential information memo",
  },
  { id: "ioi", label: "IOI", hint: "Indication of interest sent" },
  { id: "loi", label: "LOI", hint: "Letter of intent sent or signed" },
  {
    id: "qoe",
    label: "Diligence",
    hint: "Confirmatory diligence and quality of earnings",
  },
  { id: "closed", label: "Closed", hint: "Deal closed" },
  { id: "dead", label: "Passed", hint: "Passed on or lost" },
] as const;

export type StageId = (typeof STAGES)[number]["id"];
const STAGE_IDS = STAGES.map((s) => s.id) as string[];
export const isStage = (s: unknown): s is StageId =>
  typeof s === "string" && STAGE_IDS.includes(s);

export interface CardSnapshot {
  price: number;
  irr: number | null;
  dscr: number | null;
  industry: string;
  /** Quick screen at the asking price: asking price, asking / adj. EBITDA, and the lender's historical DSCR. */
  asking?: number;
  multiple?: number | null;
  screenDscr?: number | null;
}

export interface PipelineCard {
  id: string;
  name: string;
  stage: StageId;
  notes: string;
  nextStep: string;
  /** YYYY-MM-DD or empty. */
  nextDate: string;
  broker: string;
  /** Why the deal was passed on (shown when the card is in Passed). */
  passReason: string;
  /** Seeded from the illustrative examples; labeled as such everywhere. */
  example?: boolean;
  createdAt: number;
  updatedAt: number;
  /** Links to a saved deal in this browser (preferred) ... */
  savedId?: string;
  /** ... or carries the model itself (share-link encoding), so cards survive export/import. */
  code?: string;
  snapshot?: CardSnapshot;
}

export interface ChecklistEntry {
  status: "todo" | "doing" | "done" | "na";
  note: string;
}
export interface ChecklistState {
  items: Record<string, ChecklistEntry>;
  custom: { id: string; group: string; text: string }[];
}

export interface Bundle {
  app: "searchcase";
  version: 1;
  exportedAt: string;
  pipeline: PipelineCard[];
  savedDeals: SavedDeal[];
  checklists: Record<string, ChecklistState>;
}

const str = (v: unknown, max: number) =>
  typeof v === "string" ? v.slice(0, max) : "";
const num = (v: unknown, d = 0) =>
  typeof v === "number" && Number.isFinite(v) ? v : d;
const numOrNull = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const isDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));

export function sanitizeCard(raw: unknown): PipelineCard | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 40);
  const name = str(r.name, 120).trim();
  if (!id || !name) return null;
  const date = str(r.nextDate, 10);
  const card: PipelineCard = {
    id,
    name,
    stage: isStage(r.stage) ? r.stage : "sourced",
    notes: str(r.notes, 5000),
    nextStep: str(r.nextStep, 300),
    nextDate: isDate(date) ? date : "",
    broker: str(r.broker, 200),
    passReason: str(r.passReason, 300),
    createdAt: num(r.createdAt),
    updatedAt: num(r.updatedAt),
  };
  if (typeof r.savedId === "string" && r.savedId)
    card.savedId = r.savedId.slice(0, 40);
  if (typeof r.code === "string" && r.code) card.code = r.code.slice(0, 20000);
  if (r.snapshot && typeof r.snapshot === "object") {
    const s = r.snapshot as Record<string, unknown>;
    card.snapshot = {
      price: num(s.price),
      irr: numOrNull(s.irr),
      dscr: numOrNull(s.dscr),
      industry: str(s.industry, 120),
    };
    if (typeof s.asking === "number" && Number.isFinite(s.asking))
      card.snapshot.asking = s.asking;
    if ("multiple" in s) card.snapshot.multiple = numOrNull(s.multiple);
    if ("screenDscr" in s) card.snapshot.screenDscr = numOrNull(s.screenDscr);
  }
  if (r.example === true) card.example = true;
  return card;
}

export function sanitizeCards(raw: unknown): PipelineCard[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 500)
    .map(sanitizeCard)
    .filter((c): c is PipelineCard => c !== null);
}

const UNSAFE_KEY = /^(__proto__|constructor|prototype)$/;

export function sanitizeChecklists(
  raw: unknown,
): Record<string, ChecklistState> {
  const out: Record<string, ChecklistState> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(
    0,
    300,
  )) {
    // A JSON key named __proto__ would replace the object's prototype instead of adding a deal.
    if (!v || typeof v !== "object" || UNSAFE_KEY.test(k)) continue;
    const r = v as Record<string, unknown>;
    const items: Record<string, ChecklistEntry> = {};
    if (r.items && typeof r.items === "object") {
      for (const [id, e] of Object.entries(
        r.items as Record<string, unknown>,
      ).slice(0, 500)) {
        if (!e || typeof e !== "object" || UNSAFE_KEY.test(id)) continue;
        const er = e as Record<string, unknown>;
        const status = ["todo", "doing", "done", "na"].includes(
          er.status as string,
        )
          ? (er.status as ChecklistEntry["status"])
          : "todo";
        items[id.slice(0, 80)] = { status, note: str(er.note, 2000) };
      }
    }
    const custom = Array.isArray(r.custom)
      ? r.custom
          .slice(0, 200)
          .filter(
            (c) =>
              c &&
              typeof c === "object" &&
              typeof (c as { text?: unknown }).text === "string",
          )
          .map((c) => {
            const cr = c as Record<string, unknown>;
            return {
              id:
                str(cr.id, 40) || "c" + Math.random().toString(36).slice(2, 8),
              group: str(cr.group, 60) || "My items",
              text: str(cr.text, 300),
            };
          })
      : [];
    out[k.slice(0, 80)] = { items, custom };
  }
  return out;
}

export function makeBundle(
  pipeline: PipelineCard[],
  savedDeals: SavedDeal[],
  checklists: Record<string, ChecklistState>,
  now = new Date(),
): Bundle {
  return {
    app: "searchcase",
    version: 1,
    exportedAt: now.toISOString(),
    pipeline,
    savedDeals,
    checklists,
  };
}

/** Parses an exported JSON file. Untrusted: every field is validated. */
export function parseBundle(
  text: string,
): { ok: true; bundle: Bundle } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  if (!raw || typeof raw !== "object")
    return { ok: false, error: "That file is not a SearchCase export." };
  const r = raw as Record<string, unknown>;
  // Accept a bare array of cards too.
  if (Array.isArray(raw))
    return { ok: true, bundle: makeBundle(sanitizeCards(raw), [], {}) };
  if (r.app !== "searchcase")
    return { ok: false, error: "That file is not a SearchCase export." };
  if (r.version !== 1)
    return {
      ok: false,
      error: "This export comes from a newer version of SearchCase.",
    };
  return {
    ok: true,
    bundle: {
      app: "searchcase",
      version: 1,
      exportedAt: str(r.exportedAt, 40),
      pipeline: sanitizeCards(r.pipeline),
      savedDeals: sanitizeSaved(r.savedDeals),
      checklists: sanitizeChecklists(r.checklists),
    },
  };
}

/** Merge by id; incoming items replace existing ones with the same id. Order: existing first, then new. */
export function mergeById<T extends { id: string }>(
  existing: T[],
  incoming: T[],
): T[] {
  const inc = new Map(incoming.map((x) => [x.id, x]));
  const out = existing.map((x) => inc.get(x.id) ?? x);
  const have = new Set(existing.map((x) => x.id));
  for (const x of incoming) if (!have.has(x.id)) out.push(x);
  return out;
}

export function moveCard(
  cards: PipelineCard[],
  id: string,
  stage: StageId,
  now = Date.now(),
): PipelineCard[] {
  return cards.map((c) => (c.id === id ? { ...c, stage, updatedAt: now } : c));
}

export function shiftStage(stage: StageId, dir: -1 | 1): StageId {
  const k = STAGE_IDS.indexOf(stage);
  return STAGE_IDS[
    Math.min(STAGE_IDS.length - 1, Math.max(0, k + dir))
  ] as StageId;
}

export type Due = "overdue" | "today" | "soon" | "later" | null;

/** today is YYYY-MM-DD in the user's local time. "soon" = within 7 days. */
export function dueStatus(date: string, today: string): Due {
  if (!date || !isDate(date) || !isDate(today)) return null;
  const d =
    (Date.parse(date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) /
    86400000;
  if (d < 0) return "overdue";
  if (d === 0) return "today";
  if (d <= 7) return "soon";
  return "later";
}

export function localToday(d = new Date()): string {
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
}

export function stageCounts(cards: PipelineCard[]): Record<StageId, number> {
  const out = Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Record<
    StageId,
    number
  >;
  for (const c of cards) out[c.stage]++;
  return out;
}

/** The card's numbers: the model as structured, plus a quick screen at the asking price (the lender's 1.25x historical DSCR test). */
export function cardSnapshot(i: DealInputs): CardSnapshot {
  const m = runModel(i);
  const asking = i.askingPrice > 0 ? i.askingPrice : i.purchasePrice;
  const atAsk =
    asking === i.purchasePrice ? m : runModel({ ...i, purchasePrice: asking });
  return {
    price: i.purchasePrice,
    irr: m.headlineIrr,
    dscr: m.year1Dscr,
    industry: i.industry,
    asking,
    multiple: atAsk.adjEbitda > 0 ? asking / atAsk.adjEbitda : null,
    screenDscr: atAsk.historicalDscr,
  };
}

export type Screen = "pass" | "fail" | null;
export function screenResult(s: CardSnapshot | undefined): Screen {
  if (!s || s.screenDscr === undefined) return null;
  return s.screenDscr !== null && s.screenDscr >= SBA.minDscrInitialAcquisition
    ? "pass"
    : "fail";
}

/** Where each illustrative example starts on a new visitor's board. Nothing is invented: no notes, brokers or dates. */
const EXAMPLE_STAGES: Record<string, StageId> = {
  hvac: "loi",
  dental: "cim",
  b2b: "ioi",
  laundromat: "sourced",
};

/** The board a first-time visitor sees: the four illustrative examples, labeled as examples. */
export function exampleCards(now = 0): PipelineCard[] {
  return SAMPLES.map((s) => ({
    id: "example-" + s.id,
    name: "Example: " + s.title,
    stage: EXAMPLE_STAGES[s.id] ?? "sourced",
    notes: "",
    nextStep: "",
    nextDate: "",
    broker: "",
    passReason: "",
    example: true,
    createdAt: now,
    updatedAt: now,
    code: encodeDeal(s.inputs),
    snapshot: cardSnapshot(s.inputs),
  }));
}

/** Moves a card one stage by keyboard or button; returns the new list and a sentence for the live region. */
export function keyboardMove(
  cards: PipelineCard[],
  id: string,
  dir: -1 | 1,
  now = Date.now(),
): { cards: PipelineCard[]; message: string } {
  const c = cards.find((x) => x.id === id);
  if (!c) return { cards, message: "" };
  const to = shiftStage(c.stage, dir);
  if (to === c.stage)
    return {
      cards,
      message:
        c.name +
        " is already in " +
        STAGES.find((s) => s.id === to)!.label +
        ".",
    };
  return {
    cards: moveCard(cards, id, to, now),
    message:
      "Moved " + c.name + " to " + STAGES.find((s) => s.id === to)!.label + ".",
  };
}
