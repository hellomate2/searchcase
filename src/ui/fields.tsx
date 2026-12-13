import { useId, useState, type ReactNode } from 'react';
import { Term, type TermKey } from './learn';

type Kind = 'usd' | 'pct' | 'mult' | 'int' | 'num';

function toText(v: number, kind: Kind): string {
  if (!Number.isFinite(v)) return '';
  switch (kind) {
    case 'usd':
      return Math.round(v).toLocaleString('en-US');
    case 'pct':
      return String(+(v * 100).toFixed(3));
    case 'mult':
      return String(+v.toFixed(3));
    case 'int':
      return String(Math.round(v));
    default:
      return String(v);
  }
}

function fromText(s: string, kind: Kind): number | null {
  const t = s.replace(/[$,%x\s]/gi, '');
  if (t === '' || t === '-' || t === '.') return null;
  let n = Number(t.replace(/k$/i, ''));
  if (/k$/i.test(t)) n *= 1000;
  if (/m$/i.test(t)) n = Number(t.slice(0, -1)) * 1e6;
  if (!Number.isFinite(n)) return null;
  if (kind === 'pct') return n / 100;
  if (kind === 'int') return Math.round(n);
  return n;
}

const PREFIX: Partial<Record<Kind, string>> = { usd: '$' };
const SUFFIX: Partial<Record<Kind, string>> = { pct: '%', mult: 'x' };

export function NumberField(props: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  kind?: Kind;
  hint?: ReactNode;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  warn?: string | null;
  term?: TermKey;
}) {
  const { label, value, onChange, kind = 'usd', hint, min, max, warn } = props;
  const id = useId();
  const [text, setText] = useState(toText(value, kind));
  const [focused, setFocused] = useState(false);
  // Re-sync the text from the number when it changes from outside, or when focus leaves (derived state, no effect needed).
  const [seen, setSeen] = useState({ value, kind, focused });
  if (seen.value !== value || seen.kind !== kind || seen.focused !== focused) {
    setSeen({ value, kind, focused });
    if (!focused) setText(toText(value, kind));
  }
  const commit = (s: string) => {
    const n = fromText(s, kind);
    if (n === null) return;
    let v = n;
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    onChange(v);
  };
  const step = props.step ?? (kind === 'usd' ? 10000 : kind === 'pct' ? 0.005 : kind === 'mult' ? 0.25 : 1);
  const nudge = (dir: 1 | -1) => {
    let v = value + dir * step;
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    v = +v.toFixed(6);
    onChange(v);
    setText(toText(v, kind));
  };
  return (
    <div className={'field' + (warn ? ' field--warn' : '')}>
      <div className="field__lbl">
        <label htmlFor={id}>{label}</label>
        {props.term && <Term k={props.term} />}
      </div>
      <div className="field__box">
        {PREFIX[kind] && <span className="field__affix" aria-hidden="true">{PREFIX[kind]}</span>}
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-describedby={hint || warn ? id + '-hint' : undefined}
          aria-invalid={warn ? true : undefined}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            commit(text);
          }}
          onChange={(e) => {
            setText(e.target.value);
            commit(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              nudge(1);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              nudge(-1);
            } else if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
        {(SUFFIX[kind] || props.suffix) && <span className="field__affix field__affix--end" aria-hidden="true">{props.suffix ?? SUFFIX[kind]}</span>}
      </div>
      {(hint || warn) && (
        <div id={id + '-hint'} className={warn ? 'field__warn' : 'field__hint'}>
          {warn || hint}
        </div>
      )}
    </div>
  );
}

export function TextField(props: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <div className="field__box">
        <input id={id} value={props.value} placeholder={props.placeholder} onChange={(e) => props.onChange(e.target.value)} />
      </div>
    </div>
  );
}

export function SelectField<T extends string>(props: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; hint?: ReactNode; term?: TermKey }) {
  const id = useId();
  return (
    <div className="field">
      <div className="field__lbl">
        <label htmlFor={id}>{props.label}</label>
        {props.term && <Term k={props.term} />}
      </div>
      <div className="field__box">
        <select id={id} value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
          {props.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      {props.hint && <div className="field__hint">{props.hint}</div>}
    </div>
  );
}

export function Toggle(props: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode; term?: TermKey }) {
  const id = useId();
  return (
    <div className="toggle">
      <input id={id} type="checkbox" role="switch" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <label htmlFor={id}>
        <span className="toggle__track" aria-hidden="true">
          <span className="toggle__thumb" />
        </span>
        <span>{props.label}</span>
      </label>
      {props.term && <Term k={props.term} inline />}
      {props.hint && <div className="field__hint">{props.hint}</div>}
    </div>
  );
}

export function Segmented<T extends string>(props: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; hideLabel?: boolean; term?: TermKey }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={props.label}>
      {!props.hideLabel && (
        <span className="segmented__label">
          {props.label}
          {props.term && <Term k={props.term} inline />}
        </span>
      )}
      <div className="segmented__opts">
        {props.options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={props.value === o.value}
            className={props.value === o.value ? 'is-on' : ''}
            onClick={() => props.onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Section(props: { title: string; children: ReactNode; defaultOpen?: boolean; badge?: ReactNode; term?: TermKey }) {
  return (
    <details className="section" open={props.defaultOpen}>
      <summary>
        <span>
          {props.title}
          {props.term && <Term k={props.term} inline />}
        </span>
        {props.badge}
      </summary>
      <div className="section__body">{props.children}</div>
    </details>
  );
}
