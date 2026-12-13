/** Browser storage helpers. Everything stays in this browser; nothing is sent anywhere. */
export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const KEYS = {
  last: 'searchcase:last',
  deals: 'searchcase:deals',
  pipeline: 'searchcase:pipeline',
  checklists: 'searchcase:checklists',
  loi: 'searchcase:loi',
  learn: 'searchcase:learn',
  pro: 'searchcase:pro',
  guarantor: 'searchcase:guarantor',
} as const;

export interface SavedDeal {
  id: string;
  name: string;
  savedAt: number;
  /** lz-string encoded DealInputs (same format as share links). */
  code: string;
}

const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');

export function sanitizeSaved(raw: unknown): SavedDeal[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedDeal[] = [];
  for (const d of raw.slice(0, 200)) {
    if (!d || typeof d !== 'object') continue;
    const r = d as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.code !== 'string' || !r.id) continue;
    out.push({ id: str(r.id, 40), name: str(r.name, 120) || 'Untitled deal', savedAt: typeof r.savedAt === 'number' && Number.isFinite(r.savedAt) ? r.savedAt : 0, code: str(r.code, 20000) });
  }
  return out;
}

/** Stable key for per-deal data (checklist, LOI terms) derived from the deal name. */
export function dealKey(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'untitled'
  );
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
