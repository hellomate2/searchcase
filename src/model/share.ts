import LZString from 'lz-string';
import { DEFAULT_INPUTS } from './defaults';
import type { DealInputs } from './types';
import { sanitizeFinancials } from './qoe';
import { sanitizeNwc } from './nwc';
import { normalizeInputs } from './limits';
import { sanitizeOwn } from './own';

export function encodeDeal(i: DealInputs): string {
  return LZString.compressToEncodedURIComponent(JSON.stringify(i));
}

/** Decode a shared deal, keeping only known keys with the right types, clamped to INPUT_LIMITS (untrusted input). */
export function decodeDeal(s: string): DealInputs | null {
  try {
    if (typeof s !== 'string' || !s || s.length > 200_000) return null;
    const json = LZString.decompressFromEncodedURIComponent(s);
    if (!json) return null;
    const raw = JSON.parse(json) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out: Record<string, unknown> = { ...DEFAULT_INPUTS };
    for (const k of Object.keys(DEFAULT_INPUTS)) if (Object.prototype.hasOwnProperty.call(raw, k)) out[k] = raw[k];
    const d = normalizeInputs(out as unknown as DealInputs);
    d.financials = raw.financials === undefined ? null : sanitizeFinancials(raw.financials);
    d.nwc = raw.nwc === undefined ? null : sanitizeNwc(raw.nwc);
    d.own = raw.own === undefined ? null : sanitizeOwn(raw.own);
    return d;
  } catch {
    return null;
  }
}
