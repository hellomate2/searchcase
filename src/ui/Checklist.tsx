import { useId, useMemo, useState } from 'react';
import { EmptyState } from './states';
import { allItems, buildChecklist, entry, GROUPS, progress, statusLabel, type CheckItem } from '../model/checklist';
import type { ChecklistEntry, ChecklistState } from '../model/pipeline';
import { newId } from '../model/storage';
import type { ModelResult } from '../model/types';

type Filter = 'all' | 'open' | 'lender' | 'model';
const STATUSES: ChecklistEntry['status'][] = ['todo', 'doing', 'done', 'na'];

export function Checklist({ m, state, onChange, onCsv, onPackage, packaging }: { m: ModelResult; state: ChecklistState; onChange: (s: ChecklistState) => void; onCsv: () => void; onPackage: () => void; packaging: boolean }) {
  const base = useMemo(() => buildChecklist(m), [m]);
  const items = useMemo(() => allItems(base, state), [base, state]);
  const prog = progress(items, state);
  const [filter, setFilter] = useState<Filter>('all');
  const [newText, setNewText] = useState('');
  const [newGroup, setNewGroup] = useState<string>('My items');
  const [notesOpen, setNotesOpen] = useState<Record<string, boolean>>({});
  const addId = useId();

  const setEntry = (id: string, patch: Partial<ChecklistEntry>) => onChange({ ...state, items: { ...state.items, [id]: { ...entry(state, id), ...patch } } });
  const shown = items.filter((it) => {
    const st = entry(state, it.id).status;
    if (filter === 'open') return st === 'todo' || st === 'doing';
    if (filter === 'lender') return !!it.lender;
    if (filter === 'model') return !!it.fromModel;
    return true;
  });
  const groups = [...GROUPS, ...new Set(state.custom.map((c) => c.group).filter((g) => !(GROUPS as readonly string[]).includes(g)))];

  return (
    <div className="stack">
      <div className="card">
        <div className="cl-head">
          <div>
            <h3>Diligence & QoE checklist</h3>
            <p className="muted small">
              Built from this deal's numbers: addbacks to prove, concentration, SBA paperwork and more. Progress is saved in this browser for "{m.inputs.name || 'Untitled deal'}".
            </p>
          </div>
          <div className="cl-actions">
            <button type="button" className="btn btn--light" onClick={onCsv}>
              Download CSV
            </button>
            <button type="button" className="btn btn--primary" onClick={onPackage} disabled={packaging} aria-busy={packaging}>
              {packaging ? 'Building…' : 'Lender package (.zip)'}
            </button>
          </div>
        </div>
        <div className="cl-progress">
          <div className="cl-bar" role="progressbar" aria-valuemin={0} aria-valuemax={prog.total} aria-valuenow={prog.done} aria-label="Checklist progress">
            <i style={{ width: prog.pct * 100 + '%' }} />
          </div>
          <span>
            {prog.done} of {prog.total} done
          </span>
        </div>
        <div className="segmented segmented--small" role="radiogroup" aria-label="Show">
          <div className="segmented__opts">
            {(
              [
                ['all', 'All ' + items.length],
                ['open', 'Open'],
                ['lender', 'Lender package'],
                ['model', 'From your numbers'],
              ] as [Filter, string][]
            ).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={filter === k} className={filter === k ? 'is-on' : ''} onClick={() => setFilter(k)}>
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>

      {shown.length === 0 && <EmptyState icon="list" title="Nothing here">{filter === 'open' ? 'Every item is done or marked N/A.' : 'No items match this filter.'}</EmptyState>}

      {groups.map((g) => {
        const list = shown.filter((x) => x.group === g);
        if (!list.length) return null;
        const done = list.filter((x) => entry(state, x.id).status === 'done').length;
        return (
          <section key={g} className="card cl-group" aria-label={g}>
            <div className="card__head">
              <h3>{g}</h3>
              <span className="muted small">
                {done}/{list.length}
              </span>
            </div>
            <ul className="cl-list">
              {list.map((it) => (
                <Item key={it.id} it={it} e={entry(state, it.id)} onSet={(p) => setEntry(it.id, p)} noteOpen={!!notesOpen[it.id] || !!entry(state, it.id).note} onToggleNote={() => setNotesOpen((o) => ({ ...o, [it.id]: !o[it.id] }))} onRemove={state.custom.some((c) => c.id === it.id) ? () => onChange({ ...state, custom: state.custom.filter((c) => c.id !== it.id) }) : undefined} />
              ))}
            </ul>
          </section>
        );
      })}

      <form
        className="card cl-add"
        onSubmit={(e) => {
          e.preventDefault();
          const text = newText.trim();
          if (!text) return;
          onChange({ ...state, custom: [...state.custom, { id: 'c-' + newId(), group: newGroup, text: text.slice(0, 300) }] });
          setNewText('');
        }}
      >
        <label htmlFor={addId}>Add your own item</label>
        <div className="cl-add__row">
          <input id={addId} value={newText} onChange={(e) => setNewText(e.target.value)} placeholder="e.g. Ride along with the top technician for a day" />
          <select aria-label="Group" value={newGroup} onChange={(e) => setNewGroup(e.target.value)}>
            {GROUPS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <button type="submit" className="btn btn--primary" disabled={!newText.trim()}>
            Add
          </button>
        </div>
      </form>
    </div>
  );
}

function Item({ it, e, onSet, noteOpen, onToggleNote, onRemove }: { it: CheckItem; e: ChecklistEntry; onSet: (p: Partial<ChecklistEntry>) => void; noteOpen: boolean; onToggleNote: () => void; onRemove?: () => void }) {
  const id = useId();
  return (
    <li className={'cl-item cl-item--' + e.status}>
      <input id={id} type="checkbox" checked={e.status === 'done'} onChange={(ev) => onSet({ status: ev.target.checked ? 'done' : 'todo' })} />
      <div className="cl-item__main">
        <label htmlFor={id}>{it.text}</label>
        <div className="cl-item__meta">
          {it.fromModel && <span className="chip chip--model">From your numbers</span>}
          {it.lender && <span className="chip chip--lender">Lender package</span>}
          {it.why && <span className="muted small">{it.why}</span>}
        </div>
        {noteOpen && <textarea aria-label={'Notes for: ' + it.text} rows={2} value={e.note} placeholder="Notes, who owns it, what you found" onChange={(ev) => onSet({ note: ev.target.value.slice(0, 2000) })} />}
      </div>
      <div className="cl-item__side">
        <select aria-label={'Status of: ' + it.text} value={e.status} onChange={(ev) => onSet({ status: ev.target.value as ChecklistEntry['status'] })}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s)}
            </option>
          ))}
        </select>
        <button type="button" className="link-btn small" aria-expanded={noteOpen} onClick={onToggleNote}>
          {e.note ? 'Note' : '+ Note'}
        </button>
        {onRemove && (
          <button type="button" className="link-btn small" onClick={onRemove}>
            Remove
          </button>
        )}
      </div>
    </li>
  );
}
