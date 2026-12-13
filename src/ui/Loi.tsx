import { useMemo, useState } from 'react';
import { buildLoi, loiText, type LoiTerms } from '../model/loi';
import type { ModelResult } from '../model/types';
import { NumberField, SelectField, TextField, Toggle } from './fields';
import { Term } from './learn';

export function LoiView({ m, terms, setTerms, onBack, say }: { m: ModelResult; terms: LoiTerms; setTerms: (t: LoiTerms) => void; onBack: () => void; say: (s: string) => void }) {
  const doc = useMemo(() => buildLoi(m, terms), [m, terms]);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof LoiTerms>(k: K) => (v: LoiTerms[K]) => setTerms({ ...terms, [k]: v });

  const docx = async () => {
    setBusy(true);
    try {
      const { loiDocx } = await import('../export/loiDocx');
      const blob = await loiDocx(doc);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'LOI-draft-' + (terms.companyName || m.inputs.name || 'deal').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 50) + '.docx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      say('LOI draft downloaded as Word. Have an attorney review it before sending.');
    } catch (e) {
      say('Could not build the .docx: ' + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="loi-wrap">
      <div className="memo-toolbar no-print">
        <button type="button" className="btn" onClick={onBack}>
          ← Back to model
        </button>
        <button
          type="button"
          className="btn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(loiText(doc));
              say('LOI text copied.');
            } catch {
              say('Copy failed. Use the Word download instead.');
            }
          }}
        >
          Copy text
        </button>
        <button type="button" className="btn" onClick={() => window.print()}>
          Print / save as PDF
        </button>
        <button type="button" className="btn btn--primary" onClick={docx} disabled={busy} aria-busy={busy}>
          {busy ? 'Building…' : 'Download .docx'}
        </button>
      </div>
      <div className="loi-layout">
        <aside className="card loi-form no-print" aria-label="LOI terms">
          <h2>
            LOI terms <Term k="loi" inline />
          </h2>
          <p className="muted small">Price, debt, seller note, standby and transition come from the model. Edit them there. These fields cover the rest.</p>
          <TextField label="Buyer (your name)" value={terms.buyerName} onChange={set('buyerName')} placeholder="Your full legal name" />
          <TextField label="Buying entity (optional)" value={terms.buyerEntity} onChange={set('buyerEntity')} placeholder="e.g. your acquisition LLC" />
          <TextField label="Seller" value={terms.sellerName} onChange={set('sellerName')} placeholder="Owner's full name" />
          <TextField label="Company legal name" value={terms.companyName} onChange={set('companyName')} placeholder="Business legal name" />
          <div className="row2">
            <div className="field">
              <label htmlFor="loi-date">Letter date</label>
              <div className="field__box">
                <input id="loi-date" type="date" value={terms.date} onChange={(e) => e.target.value && set('date')(e.target.value)} />
              </div>
            </div>
            <SelectField<'asset' | 'stock'>
              label="Structure"
              value={terms.structure}
              onChange={set('structure')}
              options={[
                { value: 'asset', label: 'Asset purchase' },
                { value: 'stock', label: 'Stock purchase' },
              ]}
            />
          </div>
          <div className="row2">
            <NumberField label="Exclusivity" kind="int" suffix="days" value={terms.exclusivityDays} onChange={set('exclusivityDays')} min={0} max={365} />
            <NumberField label="Diligence period" kind="int" suffix="days" value={terms.diligenceDays} onChange={set('diligenceDays')} min={0} max={365} />
          </div>
          <div className="row2">
            <NumberField label="Target close" kind="int" suffix="days" value={terms.closeDays} onChange={set('closeDays')} min={0} max={730} />
            <NumberField label="Offer expires" kind="int" suffix="days" value={terms.expiresDays} onChange={set('expiresDays')} min={1} max={90} />
          </div>
          <div className="row2">
            <NumberField label="Non-compete" kind="int" suffix="yrs" value={terms.nonCompeteYears} onChange={set('nonCompeteYears')} min={0} max={10} />
            <NumberField label="Radius" kind="int" suffix="mi" value={terms.nonCompeteMiles} onChange={set('nonCompeteMiles')} min={0} max={1000} />
          </div>
          <TextField label="Governing law (state)" value={terms.governingState} onChange={set('governingState')} placeholder="e.g. California" />
          <Toggle label="Include a working-capital peg" checked={terms.includeWcPeg} onChange={set('includeWcPeg')} />
        </aside>
        <article className="memo loi" aria-label="Letter of intent draft">
          <div className="loi__disclaimer" role="note">
            {doc.disclaimer}
          </div>
          {doc.warnings.length > 0 && (
            <ul className="loi__warn no-print">
              {doc.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <h1 className="loi__title">{doc.title}</h1>
          <p>{doc.dateLine}</p>
          <p className="pre">{doc.addressee}</p>
          <p>
            <b>{doc.reLine}</b>
          </p>
          <p className="pre">{doc.intro}</p>
          <ol className="loi__sections">
            {doc.sections.map((s) => (
              <li key={s.heading}>
                <h2>
                  {s.heading}
                  {s.binding && <span className="loi__binding">binding</span>}
                </h2>
                {s.body.map((b) => (
                  <p key={b} className={/^[a-z]\) /.test(b) ? 'loi__sub' : ''}>
                    {b}
                  </p>
                ))}
              </li>
            ))}
          </ol>
          {doc.closing.map((c) => (
            <p key={c}>{c}</p>
          ))}
          <div className="loi__sigs">
            {doc.signatures.map((s) => (
              <div key={s.party}>
                <div className="loi__party">{s.party}</div>
                <div className="loi__line">By:</div>
                <div>Name: {s.name}</div>
                <div>Date:</div>
              </div>
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}
