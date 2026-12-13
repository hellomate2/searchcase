import { useEffect, useMemo, useRef, useState } from 'react';
import { dealFromListing, extractListing, FIELD_ORDER, missingForDeal, moneyValue, valuesOf, type FieldKey, type ListingValues } from '../model/listingImport';
import type { DealInputs } from '../model/types';

/** An invented listing, labeled as such, so the import can be tried without a real one. */
export const SAMPLE_LISTING = 'Profitable Residential Cleaning Company with Recurring Clients\nINVENTED SAMPLE LISTING FOR TRYING THE IMPORT. Not a real business.\nLocation: Ridgeline, CO\nAsking Price: $1,450,000\nGross Revenue: $2,300,000\nCash Flow (SDE): $455,000\nEBITDA: $360,000\nInventory: $12,000 (included in asking price)\nFF&E: $85,000 (included in asking price)\nReal Estate: Leased\nCategory: Cleaning & Janitorial Services\nEstablished: 2009';

const PLACEHOLDER = 'Paste the listing text here: a BizBuySell page, a broker teaser or an email. For example:\n\nEstablished Plumbing Company - Recurring Commercial Contracts\nLocation: Austin, TX\nAsking Price: $1,450,000\nGross Revenue: $2,300,000\nCash Flow (SDE): $455,000\nEBITDA: $360,000\nEstablished: 2009';

const TEXT_KEYS: FieldKey[] = ['name', 'industry', 'location'];
const fmt = (v: number | string | null) => (v === null ? '' : typeof v === 'number' ? (v > 1900 && v < 2100 ? String(v) : Math.round(v).toLocaleString('en-US')) : v);

function Badge({ c, edited }: { c: 'high' | 'medium' | 'low' | null; edited: boolean }) {
  if (edited) return <span className="pill pill--good">Edited by you</span>;
  if (c === 'high') return <span className="pill pill--good">High</span>;
  if (c === 'medium') return <span className="pill pill--warn">Check</span>;
  if (c === 'low') return <span className="pill pill--bad">Low: verify</span>;
  return <span className="pill muted">Not found</span>;
}

export function PasteListing({ open, onClose, onApply }: { open: boolean; onClose: () => void; onApply: (deal: DealInputs) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [edits, setEdits] = useState<Partial<Record<FieldKey, string>>>({});
  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
  }, [open]);

  const x = useMemo(() => (text.trim() ? extractListing(text) : null), [text]);
  const values: ListingValues | null = useMemo(() => {
    if (!x) return null;
    const base = valuesOf(x);
    const money = (k: FieldKey, cur: number | null) => (edits[k] === undefined ? cur : edits[k]!.trim() === '' ? null : moneyValue(edits[k]!));
    const txt = (k: FieldKey, cur: string) => (edits[k] === undefined ? cur : edits[k]!);
    const est = edits.established === undefined ? base.established : edits.established.trim() === '' ? null : parseInt(edits.established, 10) || null;
    return {
      ...base,
      name: txt('name', base.name),
      industry: txt('industry', base.industry),
      location: txt('location', base.location),
      askingPrice: money('askingPrice', base.askingPrice),
      revenue: money('revenue', base.revenue),
      sde: money('sde', base.sde),
      ebitda: money('ebitda', base.ebitda),
      inventory: money('inventory', base.inventory),
      ffe: money('ffe', base.ffe),
      realEstate: money('realEstate', base.realEstate),
      established: est,
    };
  }, [x, edits]);
  const missing = values ? missingForDeal(values) : [];
  const close = () => {
    setText('');
    setEdits({});
    onClose();
  };

  return (
    <dialog ref={ref} className="dialog dialog--wide" aria-labelledby="paste-title" onClose={close}>
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (values && missing.length === 0) {
            onApply(dealFromListing(values));
            close();
          }
        }}
      >
        <h2 id="paste-title">Import a broker listing</h2>
        <p className="explain">
          Paste the text of a listing (BizBuySell, a broker teaser, an email). A fixed set of rules reads it in your browser: nothing is uploaded and no AI or website is involved. Review what it found, fix anything, then create the deal.
        </p>
        <label htmlFor="paste-text" className="sr-only">
          Listing text
        </label>
        <textarea
          id="paste-text"
          rows={8}
          value={text}
          placeholder={PLACEHOLDER}
          onChange={(e) => {
            setText(e.target.value);
            setEdits({});
          }}
        />
        {!text.trim() && (
          <button type="button" className="btn btn--sm" onClick={() => setText(SAMPLE_LISTING)}>
            Try an invented sample listing
          </button>
        )}
        {x && values && (
          <div className="parsed" aria-live="polite" data-testid="listing-review">
            <h3 className="parsed__title">Review what was found</h3>
            <div className="scroll-x">
              <table className="tbl listing-review">
                <caption className="sr-only">Fields read from the listing, with confidence</caption>
                <thead>
                  <tr>
                    <th scope="col">Field</th>
                    <th scope="col">Value</th>
                    <th scope="col">Confidence</th>
                    <th scope="col">Found in the listing</th>
                  </tr>
                </thead>
                <tbody>
                  {FIELD_ORDER.map((k) => {
                    const f = x.fields[k];
                    const isText = TEXT_KEYS.includes(k);
                    const shown = edits[k] ?? fmt(f.value);
                    return (
                      <tr key={k} data-field={k}>
                        <th scope="row" className="left">
                          {f.label}
                        </th>
                        <td>
                          <input
                            className="listing-review__in"
                            aria-label={f.label}
                            inputMode={isText ? 'text' : 'numeric'}
                            value={shown}
                            placeholder={isText ? '' : k === 'established' ? 'year' : '$'}
                            onChange={(e) => setEdits({ ...edits, [k]: e.target.value })}
                          />
                          {f.inclusion && f.inclusion !== 'unknown' && <div className="muted small">{{ included: 'Included in the asking price', excluded: 'Not included in the asking price', leased: 'Leased' }[f.inclusion]}</div>}
                        </td>
                        <td>
                          <Badge c={f.confidence} edited={edits[k] !== undefined} />
                        </td>
                        <td className="muted small">
                          {f.source ? f.source.replace(/\s+/g, ' ').slice(0, 90) : '–'}
                          {f.notes.map((n) => (
                            <div key={n}>{n}</div>
                          ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {x.warnings.length > 0 && (
              <ul className="listing-warn" data-testid="listing-warnings">
                {x.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
            {missing.length > 0 && (
              <p className="muted" data-testid="listing-missing">
                Still needed to create a deal: {missing.join(', ')}. Type it into the table above.
              </p>
            )}
          </div>
        )}
        <div className="dialog__actions">
          <button type="button" className="btn" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={!values || missing.length > 0}>
            Create deal from listing
          </button>
        </div>
      </form>
    </dialog>
  );
}
