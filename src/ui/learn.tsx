import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export const GLOSSARY = {
  sde: {
    term: 'SDE (seller\'s discretionary earnings)',
    body: 'Profit before taxes, interest, depreciation and the owner\'s own pay and perks. It shows what one owner-operator could take home. Small "Main Street" businesses are usually priced as a multiple of SDE.',
  },
  ebitda: {
    term: 'Adjusted EBITDA',
    body: 'SDE minus a market salary for someone to run the business. It is the cash a hands-off owner would earn before interest and taxes, and it is what lenders and investors price larger deals on. A business with $600k SDE that needs a $120k manager has $480k adjusted EBITDA.',
  },
  addbacks: {
    term: 'Addbacks',
    body: 'Expenses the seller says will disappear after the sale, such as the owner\'s salary, a personal truck or a one-time lawsuit. They raise SDE and therefore the price. Every addback needs proof, because a quality-of-earnings review often throws some out.',
  },
  qoe: {
    term: 'Quality of earnings (QoE)',
    body: 'An accountant\'s review that tests whether reported earnings are real and repeatable. The QoE haircut slider shows what happens to the deal if part of the addbacks don\'t survive it.',
  },
  dscr: {
    term: 'DSCR (debt service coverage ratio)',
    body: 'Cash flow available for debt divided by the year\'s loan payments (principal plus interest). At 1.25x, the business earns $1.25 for every $1.00 it owes the bank. SBA requires at least 1.25x for an acquisition (SOP 50 10 8.1). Below 1.0x, the business cannot pay its debt from operations.',
  },
  sba: {
    term: 'SBA 7(a) loan',
    body: 'A bank loan partly guaranteed by the U.S. Small Business Administration. For buying a business it allows up to $5M, a 10-year term with no balloon, and as little as 10% down. In exchange there are strict rules: a personal guaranty, no seller earnouts, and limits on the seller\'s role after closing.',
  },
  fee: {
    term: 'SBA guaranty fee',
    body: 'A one-time fee charged on the guaranteed part of an SBA loan (2% to 3.75% in FY2027, depending on loan size). Buyers usually roll it into the loan, which makes the loan slightly bigger. The model solves for that loop exactly.',
  },
  injection: {
    term: 'Equity injection',
    body: 'The buyer\'s own money in the deal. SBA requires at least 10% of the project cost for a change of ownership. A seller note on full standby can count for up to half of that 10%.',
  },
  sellerNote: {
    term: 'Seller note',
    body: 'Part of the price the seller agrees to receive later, like a loan from the seller to the buyer. It keeps the seller invested in the business\'s success and lowers the cash needed at closing.',
  },
  standby: {
    term: 'Standby',
    body: 'A period when the seller note receives no payments. On "full standby" there are no payments of any kind for the whole SBA loan term, which is what lets the note count toward the SBA equity requirement.',
  },
  earnout: {
    term: 'Earnout',
    body: 'Extra price paid only if the business hits targets after the sale. It bridges a valuation gap but often causes disputes. SBA 7(a) loans prohibit seller earnouts.',
  },
  irr: {
    term: 'IRR (internal rate of return)',
    body: 'The annual return that makes all the cash you put in and take out worth zero in today\'s dollars. It rewards getting money back sooner. Search fund investors often target 25% to 35%.',
  },
  moic: {
    term: 'MOIC (multiple on invested capital)',
    body: 'Total cash returned divided by cash invested. 3.0x means you got back three times your money. Unlike IRR, it ignores timing.',
  },
  searchFund: {
    term: 'Search fund',
    body: 'A path where an entrepreneur raises money from investors to search for and buy one company, then runs it as CEO. Investors fund the search first, and those who also fund the acquisition get a step-up on their search capital.',
  },
  stepUp: {
    term: 'Step-up',
    body: 'Search investors who fund the acquisition get credit for more than they put into the search, often 150%. $400k of search capital with a 1.5x step-up counts as $600k of preferred capital.',
  },
  pref: {
    term: 'Preferred return',
    body: 'Investors get their money back plus a fixed annual return (for example 7% or 8%) before the common equity, including the searcher\'s share, gets anything.',
  },
  carry: {
    term: 'Searcher equity (carry)',
    body: 'The searcher\'s share of the gains, typically 20% to 30% in a traditional search fund. It is earned in three tranches: at closing, over time, and when investors hit return hurdles.',
  },
  exitMultiple: {
    term: 'Exit multiple',
    body: 'The price a future buyer pays, as a multiple of EBITDA. Buying at 4x and selling at 5x creates value on its own (multiple expansion), but it is the least certain assumption in any model.',
  },
  fcfe: {
    term: 'Free cash flow to equity',
    body: 'Cash left after operating costs, taxes, capex, working capital and all debt payments. It is what owners could actually take out of the business.',
  },
  montecarlo: {
    term: 'Monte Carlo simulation',
    body: 'Reruns the model thousands of times with random but realistic growth, margins, exit multiples and rates. Instead of one answer, you see how often the deal works and how often it breaks.',
  },
  pipeline: {
    term: 'Deal stages',
    body: 'NDA: confidentiality agreement to see the numbers. CIM: the confidential information memorandum (the seller\'s pitch book). IOI: a non-binding price range. LOI: a letter of intent with terms and exclusivity. QoE: confirmatory diligence before closing.',
  },
  loi: {
    term: 'Letter of intent (LOI)',
    body: 'A mostly non-binding letter setting out price, structure and key terms, usually with a binding exclusivity period while the buyer does diligence. A lawyer should always review it.',
  },
  walkaway: {
    term: 'Walk-away price',
    body: 'The highest price that still meets a test you choose, such as the lender\'s 1.25x DSCR or a 30% buyer IRR. Above it, the deal stops working on these terms.',
  },
} as const;

export type TermKey = keyof typeof GLOSSARY;

const LearnCtx = createContext<{ on: boolean }>({ on: false });
export const LearnProvider = ({ on, children }: { on: boolean; children: ReactNode }) => <LearnCtx.Provider value={{ on }}>{children}</LearnCtx.Provider>;
export const useLearn = () => useContext(LearnCtx);

/** A small "?" button that explains a concept. Renders nothing unless learn mode is on. */
export function Term({ k, inline }: { k: TermKey; inline?: boolean }) {
  const { on } = useLearn();
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDoc);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDoc);
    };
  }, [open]);
  if (!on) return null;
  const g = GLOSSARY[k];
  return (
    <span className={'term' + (inline ? ' term--inline' : '')} ref={ref}>
      <button
        type="button"
        className="term__btn"
        aria-expanded={open}
        aria-controls={id}
        aria-label={'What is ' + g.term.replace(/ \(.*\)$/, '') + '?'}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        ?
      </button>
      {open && (
        <span id={id} role="note" className="term__pop">
          <b>{g.term}</b>
          {g.body}
        </span>
      )}
    </span>
  );
}

export interface TourStep {
  selector: string;
  title: string;
  body: string;
  /** Optional action before showing the step (e.g. switch tab). */
  before?: () => void;
}

export const TOUR: TourStep[] = [
  {
    selector: '.sidebar',
    title: '1. Start with earnings',
    body: 'Enter what the seller reports, then the addbacks. SearchCase turns that into SDE (what an owner-operator takes home) and adjusted EBITDA (after paying a manager). Every price multiple and loan test starts here.',
  },
  {
    selector: '.tbl--su',
    title: '2. How the deal is paid for',
    body: 'Sources & uses: the price plus working capital, closing costs and the SBA fee, funded by the bank loan, a seller note and your equity. SBA requires at least 10% equity.',
  },
  {
    selector: '.chart',
    title: '3. Can the business carry the debt?',
    body: 'Bars compare yearly EBITDA with loan payments. The line is DSCR. Lenders want at least 1.25x, so if the line drops below the red dashed line, the bank says no.',
  },
  {
    selector: '.kpis',
    title: '4. The scoreboard',
    body: 'Cash to close is your check. IRR and MOIC are your return: IRR cares about timing, and MOIC is simply money out over money in. Red flags count what could break the deal.',
  },
  {
    selector: '.walkaway',
    title: '5. Know your walk-away price',
    body: 'The highest price that still passes the lender\'s 1.25x test, and the highest that still earns a 30% IRR. Negotiate from here, not from the asking price.',
  },
  {
    selector: '.tabs',
    title: '6. Go deeper',
    body: 'Five groups: Cash flow (projections and debt), Returns (who gets what, the value-creation bridge, sensitivity grids), Risk (red flags, a Monte Carlo simulation, real SBA industry history) and Diligence (your checklist). Switch the inputs to Pro for every assumption.',
  },
  {
    selector: '.primary-nav',
    title: '7. Run a real search',
    body: 'This deal: Financials (the seller\'s P&L), Structure (taxes) and Own (after close). All deals: Compare side by side and track them from NDA to close in the Pipeline. Draft the memo or LOI from Documents. Everything stays in this browser.',
  },
];

export function Tour({ steps, onClose }: { steps: TourStep[]; onClose: () => void }) {
  const [k, setK] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const step = steps[k];
  const measure = useCallback(() => {
    const el = document.querySelector(step.selector);
    setBox(el ? el.getBoundingClientRect() : null);
  }, [step.selector]);
  useLayoutEffect(() => {
    step.before?.();
    const el = document.querySelector(step.selector);
    el?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
    // Measuring the DOM element is synchronizing with an external system, which is what a layout effect is for.
    // oxlint-disable-next-line react/set-state-in-effect
    measure();
    const t = window.setTimeout(measure, 60);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step, measure]);
  useEffect(() => {
    panel.current?.focus();
  }, [k]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && k < steps.length - 1) setK(k + 1);
      if (e.key === 'ArrowLeft' && k > 0) setK(k - 1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [k, steps.length, onClose]);
  return (
    <>
      {box && <Ring box={box} />}
      <div className="tour" role="dialog" aria-modal="false" aria-labelledby="tour-title" tabIndex={-1} ref={panel}>
        <div className="tour__count">
          Guided tour · {k + 1} of {steps.length}
        </div>
        <h2 id="tour-title">{step.title}</h2>
        <p>{step.body}</p>
        <div className="tour__nav">
          <button type="button" className="link-btn" onClick={onClose}>
            End tour
          </button>
          <span>
            <button type="button" className="btn btn--light" disabled={k === 0} onClick={() => setK(k - 1)}>
              Back
            </button>
            {k < steps.length - 1 ? (
              <button type="button" className="btn btn--primary" onClick={() => setK(k + 1)}>
                Next
              </button>
            ) : (
              <button type="button" className="btn btn--primary" onClick={onClose}>
                Done
              </button>
            )}
          </span>
        </div>
      </div>
    </>
  );
}

function Ring({ box }: { box: DOMRect }) {
  // Keep the highlight inside the visible area below the sticky top bar.
  const bar = document.querySelector('.topbar');
  const minTop = bar && getComputedStyle(bar).position === 'sticky' ? bar.getBoundingClientRect().bottom + 4 : 4;
  const top = Math.max(box.top - 6, minTop);
  const bottom = Math.min(box.bottom + 6, window.innerHeight - 4);
  return <div className="tour__ring" aria-hidden="true" style={{ top, left: box.left - 6, width: box.width + 12, height: Math.max(24, bottom - top) }} />;
}

export function GlossaryList() {
  return (
    <dl className="glossary">
      {(Object.keys(GLOSSARY) as TermKey[]).map((k) => (
        <div key={k}>
          <dt>{GLOSSARY[k].term}</dt>
          <dd>{GLOSSARY[k].body}</dd>
        </div>
      ))}
    </dl>
  );
}
