import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { emptyChecklist, allItems, buildChecklist, checklistCsv } from './model/checklist';
import { DEFAULT_INPUTS } from './model/defaults';
import { redFlags } from './model/flags';
import { sanitizeLoiTerms, type LoiTerms } from './model/loi';
import { runModel } from './model/model';
import { cardSnapshot, exampleCards, localToday, makeBundle, mergeById, parseBundle, sanitizeCards, sanitizeChecklists, type ChecklistState, type PipelineCard } from './model/pipeline';
import { SAMPLES } from './model/samples';
import { SCENARIOS } from './model/scenarios';
import { decodeDeal, encodeDeal } from './model/share';
import { sanitizeProfile, type GuarantorProfile } from './model/loanPackage';
import { sanitizeThesis, type OptimizerPick, type Thesis } from './model/investorOnePager';
import { dealKey, KEYS, loadJSON, newId, sanitizeSaved, saveJSON, type SavedDeal } from './model/storage';
import type { DealInputs, Scenario } from './model/types';
import { SBA } from './model/sba';
import { Segmented } from './ui/fields';
import { irrText, mult, pct, usd } from './ui/format';
import { GlossaryList, LearnProvider, Term, Tour, TOUR } from './ui/learn';
import { ANALYTICS_ON, privacySentence, track, type AnalyticsEvent } from './analytics';
import { FirstRunTour, type TourView } from './ui/FirstRunTour';
import { PasteListing } from './ui/PasteListing';
import { CompareLazy as Compare, FinancialsLazy, StructureLazy, IndustryLazy, LoiLazy as LoiView, MemoLazy as Memo, LoanPackageLazy as LoanPackageView, OptimizerLazy, InvestorLazy, PipelineLazy as Pipeline, CasesLazy as CasesView, OwnLazy, BoardLazy, ResultsLazy, InputsPanelLazy, ChecklistLazy, preloadViews } from './ui/prefetch';
import { Loading } from './ui/states';
import { Welcome } from './ui/Welcome';
import { CASES, findCaseVariant } from './model/cases';
import { applyTheme, readTheme, type Theme } from './ui/theme';



// Returning visitors (a deal in the link or a last deal in storage) go straight to the model, so start fetching its chunks now.
if (window.location.hash.length > 1 || loadLastDealKey()) {
  void ResultsLazy.preload();
  void InputsPanelLazy.preload();
  void ChecklistLazy.preload();
}

type View = 'model' | 'financials' | 'structure' | 'memo' | 'loi' | 'compare' | 'pipeline' | 'own' | 'board' | 'cases' | 'package' | 'optimize' | 'investor';
const VIEWS: View[] = ['model', 'financials', 'structure', 'memo', 'loi', 'compare', 'pipeline', 'own', 'board', 'cases', 'package', 'optimize', 'investor'];

function loadLastDealKey(): boolean {
  try {
    return !!localStorage.getItem(KEYS.last);
  } catch {
    return false;
  }
}

function readHash(): { view: View; deal: DealInputs | null; sample: string | null; caseKey: string | null } {
  const h = window.location.hash.replace(/^#/, '');
  let view: View = 'model';
  let deal: DealInputs | null = null;
  let sample: string | null = null;
  let caseKey: string | null = null;
  for (const part of h.split('&')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const k = part.slice(0, eq);
    const v = part.slice(eq + 1);
    if (k === 'view' && (VIEWS as string[]).includes(v)) view = v as View;
    if (k === 'd') deal = decodeDeal(v);
    if (k === 'example') sample = v;
    if (k === 'case') caseKey = v;
  }
  return { view, deal, sample, caseKey };
}

function initialDeal(): DealInputs {
  const { deal, sample, caseKey } = readHash();
  if (deal) return deal;
  const cv = findCaseVariant(caseKey);
  if (cv) return cv.variant.inputs;
  const s = SAMPLES.find((x) => x.id === sample);
  if (s) return s.inputs;
  const last = loadLast();
  const d = last ? decodeDeal(last) : null;
  return d ?? SAMPLES[0].inputs;
}

/** localStorage.getItem for the legacy raw-string "last deal" value. */
function loadLast(): string | null {
  try {
    return localStorage.getItem(KEYS.last);
  } catch {
    return null;
  }
}

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const slug = (name: string) => (name || 'deal').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'deal';

export default function App() {
  const [welcome, setWelcome] = useState<boolean>(() => !window.location.hash.replace(/^#/, '') && !loadLast());
  const [inputs, setInputs] = useState<DealInputs>(initialDeal);
  const [pro, setProState] = useState<boolean>(() => loadJSON<unknown>(KEYS.pro, false) === true);
  const [theme, setThemeState] = useState<Theme>(readTheme);
  const [firstRead, setFirstRead] = useState(false);
  const [view, setView] = useState<View>(() => readHash().view);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [packaging, setPackaging] = useState(false);
  const [showInputs, setShowInputs] = useState(false);
  const [saved, setSaved] = useState<SavedDeal[]>(() => sanitizeSaved(loadJSON(KEYS.deals, [])));
  const [cards, setCardsState] = useState<PipelineCard[]>(() => {
    // A first-time visitor's board starts with the four illustrative examples (labeled); once the board is saved, it is theirs.
    const raw = loadJSON<unknown>(KEYS.pipeline, null);
    return raw === null ? exampleCards(Date.now()) : sanitizeCards(raw);
  });
  const [checklists, setChecklists] = useState<Record<string, ChecklistState>>(() => sanitizeChecklists(loadJSON(KEYS.checklists, {})));
  const [loiAll, setLoiAll] = useState<Record<string, unknown>>(() => loadJSON<Record<string, unknown>>(KEYS.loi, {}));
  const [guarantor, setGuarantorState] = useState<GuarantorProfile>(() => sanitizeProfile(loadJSON<unknown>(KEYS.guarantor, null)));
  const [learn, setLearn] = useState<boolean>(() => loadJSON<unknown>(KEYS.learn, false) === true);
  const [tour, setTour] = useState(false);
  // First-run tour: only for a first visit to the plain app (not a share link or deep link), and never again once dismissed.
  const [firstTour, setFirstTour] = useState<boolean>(() => !loadJSON<boolean>('searchcase:tour-done', false) && !window.location.hash.replace(/^#/, ''));
  const endFirstTour = useCallback(() => {
    setFirstTour(false);
    saveJSON('searchcase:tour-done', true);
  }, []);
  const tourGo = useCallback((v: TourView) => setView(v), []);
  // Usage counts (names only, no deal data; see src/analytics.ts). A link that opens an example counts as "example opened".
  useEffect(() => {
    if (readHash().sample) track('example-opened');
  }, []);
  useEffect(() => {
    if (welcome) return;
    const ev: Partial<Record<View, AnalyticsEvent>> = { optimize: 'optimizer-run', loi: 'loi-generated', package: 'loan-package-generated', investor: 'investor-onepager-opened' };
    const name = ev[view];
    if (name) track(name);
  }, [view, welcome]);
  const [glossary, setGlossary] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const docsRef = useRef<HTMLDivElement>(null);
  const model = useMemo(() => runModel(inputs), [inputs]);
  const flags = useMemo(() => redFlags(model), [model]);
  const enc = useMemo(() => encodeDeal(inputs), [inputs]);
  const key = dealKey(inputs.name);
  const checklist = checklists[key] ?? emptyChecklist();
  const loiTerms = useMemo(() => sanitizeLoiTerms(loiAll[key], localToday()), [loiAll, key]);
  const toastTimer = useRef<number | undefined>(undefined);

  const say = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const setCards = (next: PipelineCard[]) => {
    setCardsState(next);
    if (!saveJSON(KEYS.pipeline, next)) say('Could not save: browser storage is blocked or full.');
  };
  const setChecklist = (st: ChecklistState) => {
    const next = { ...checklists, [key]: st };
    setChecklists(next);
    saveJSON(KEYS.checklists, next);
  };
  // Investor one-pager: the searcher's thesis per deal name (browser only) and the optimizer's last pick this session.
  const [theses, setTheses] = useState<Record<string, unknown>>(() => {
    const raw = loadJSON<unknown>('searchcase:thesis', null);
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  });
  const [optPick, setOptPick] = useState<OptimizerPick | null>(null);
  const setGuarantor = (p: GuarantorProfile) => {
    setGuarantorState(p);
    saveJSON(KEYS.guarantor, p);
  };
  const setLoiTerms = (t: LoiTerms) => {
    const next = { ...loiAll, [key]: t };
    setLoiAll(next);
    saveJSON(KEYS.loi, next);
  };

  // Warm the small secondary-view chunks (industry data, compare, pipeline, LOI, memo) when the browser is idle so the tab opens without a loading flash.
  useEffect(() => {
    // Wait until well after first paint so the warm-up never competes with the first render for bandwidth or CPU.
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    const go = () => preloadViews();
    const t = window.setTimeout(() => (w.requestIdleCallback ? w.requestIdleCallback(go) : go()), 1200);
    return () => window.clearTimeout(t);
  }, []);

  const setPro = (v: boolean) => {
    setProState(v);
    saveJSON(KEYS.pro, v);
  };
  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setThemeState(next);
    applyTheme(next, true);
  };

  useEffect(() => {
    if (welcome) return;
    const t = window.setTimeout(() => {
      const hash = '#' + (view !== 'model' ? 'view=' + view + '&' : '') + 'd=' + enc;
      if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
      try {
        localStorage.setItem(KEYS.last, enc);
      } catch {
        /* ignore */
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [enc, view, welcome]);

  useEffect(() => {
    const onHash = () => {
      const h = readHash();
      setWelcome(false);
      setView(h.view);
      if (h.deal && encodeDeal(h.deal) !== enc) setInputs(h.deal);
      else if (h.caseKey && findCaseVariant(h.caseKey)) setInputs(findCaseVariant(h.caseKey)!.variant.inputs);
      else if (h.sample) {
        const smp = SAMPLES.find((x) => x.id === h.sample);
        if (smp) {
          setInputs(smp.inputs);
          track('example-opened');
        }
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [enc]);

  useEffect(() => {
    const names: Record<View, string> = { model: '', financials: 'Financials · ', structure: 'Structure · ', memo: 'Memo · ', loi: 'LOI draft · ', compare: 'Compare · ', pipeline: 'Pipeline · ', own: 'Own · ', board: 'Board pack · ', cases: 'Case studies · ', package: 'Loan package · ', optimize: 'Optimizer · ', investor: 'Investor summary · ' };
    document.title = names[view] + (view === 'compare' || view === 'pipeline' || view === 'cases' ? '' : (inputs.name || 'Deal') + ' · ') + 'SearchCase';
  }, [inputs.name, view]);

  const firstView = useRef(true);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    // Move focus to the new view so keyboard and screen-reader users land on its content.
    const t = window.setTimeout(() => document.getElementById('main')?.focus({ preventScroll: true }), 30);
    return () => window.clearTimeout(t);
  }, [view]);

  useEffect(() => {
    if (!docsOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === 'Escape') {
          setDocsOpen(false);
          docsRef.current?.querySelector('button')?.focus();
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          const items = [...(docsRef.current?.querySelectorAll<HTMLButtonElement>('.menu__pop button') ?? [])];
          if (!items.length) return;
          e.preventDefault();
          const k = items.indexOf(document.activeElement as HTMLButtonElement);
          items[(k + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
        }
      } else if (!docsRef.current?.contains(e.target as Node)) setDocsOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [docsOpen]);

  const toggleLearn = () => {
    const next = !learn;
    setLearn(next);
    saveJSON(KEYS.learn, next);
    if (next) {
      setView('model');
      setTour(true);
    } else setTour(false);
  };

  const share = async () => {
    const url = window.location.origin + window.location.pathname + '#d=' + enc;
    try {
      await navigator.clipboard.writeText(url);
      track('share-link-copied');
      say('Link copied. It holds the whole deal, so no account is needed.');
    } catch {
      window.prompt('Copy this link', url);
    }
  };

  const exportXlsx = async () => {
    setExporting(true);
    try {
      const { exportXlsx } = await import('./export/xlsx');
      download(await exportXlsx(inputs), slug(inputs.name) + '-SearchCase.xlsx');
      track('excel-export');
      say('Excel model downloaded, with live formulas.');
    } catch (e) {
      say('Export failed: ' + (e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const exportPackage = async () => {
    setPackaging(true);
    setDocsOpen(false);
    try {
      const { lenderPackage } = await import('./export/package');
      download(await lenderPackage(model, checklist, guarantor), slug(inputs.name) + '-lender-package.zip');
      track('lender-package-export');
      say('Lender package downloaded: memo, loan package, Excel model and diligence checklist.');
    } catch (e) {
      say('Package failed: ' + (e as Error).message);
    } finally {
      setPackaging(false);
    }
  };

  const checklistCsvDownload = () => {
    const items = allItems(buildChecklist(model), checklist);
    download(new Blob(['\ufeff' + checklistCsv(items, checklist)], { type: 'text/csv;charset=utf-8' }), slug(inputs.name) + '-diligence-checklist.csv');
  };

  const saveDeal = (quiet = false): SavedDeal | null => {
    const name = (inputs.name || 'Untitled deal').trim();
    const existing = saved.find((d) => d.name === name);
    const entry: SavedDeal = { id: existing?.id ?? newId(), name, savedAt: Date.now(), code: enc };
    const next = [entry, ...saved.filter((d) => d.id !== entry.id)].slice(0, 100);
    if (saveJSON(KEYS.deals, next)) {
      setSaved(next);
      if (!quiet) say((existing ? 'Updated' : 'Saved') + ' "' + name + '" in this browser.');
      return entry;
    }
    say('Could not save: browser storage is blocked. Use Copy share link instead.');
    return null;
  };

  const loadDeal = (id: string) => {
    if (id === 'new') {
      setInputs({ ...DEFAULT_INPUTS });
      say('Started a blank deal. Enter the numbers from your listing.');
      return;
    }
    if (id.startsWith('saved:')) {
      const d = saved.find((x) => x.id === id.slice(6));
      const deal = d && decodeDeal(d.code);
      if (deal) {
        setInputs(deal);
        say('Opened saved deal: ' + d!.name);
      } else say('That saved deal could not be read.');
      return;
    }
    if (id.startsWith('del:')) {
      const d = saved.find((x) => x.id === id.slice(4));
      if (d && window.confirm('Delete saved deal "' + d.name + '" from this browser?')) {
        const next = saved.filter((x) => x.id !== d.id);
        saveJSON(KEYS.deals, next);
        setSaved(next);
        say('Deleted "' + d.name + '".');
      }
      return;
    }
    if (id.startsWith('case:')) {
      const cv = findCaseVariant(id.slice(5));
      if (cv) {
        setInputs(cv.variant.inputs);
        say('Opened case study: ' + cv.study.business + ' (' + cv.variant.label.toLowerCase() + ')');
      }
      return;
    }
    const s = SAMPLES.find((x) => x.id === id);
    if (s) {
      setInputs(s.inputs);
      track('example-opened');
      say('Loaded example: ' + s.title);
    }
  };

  const addCurrentToPipeline = () => {
    const entry = saveDeal(true);
    const name = (inputs.name || 'Untitled deal').trim();
    const snapshot = cardSnapshot(inputs);
    const existing = cards.find((c) => (entry && c.savedId === entry.id) || c.name === name);
    if (existing) {
      setCards(cards.map((c) => (c.id === existing.id ? { ...c, savedId: entry?.id ?? c.savedId, code: enc, snapshot, updatedAt: Date.now() } : c)));
      say('Updated "' + name + '" in the pipeline with the latest model.');
      return;
    }
    const card: PipelineCard = { id: newId(), name, stage: 'sourced', notes: inputs.isExample ? 'Illustrative example, not a real listing.' : '', nextStep: '', nextDate: '', broker: '', passReason: '', example: inputs.isExample || undefined, createdAt: Date.now(), updatedAt: Date.now(), savedId: entry?.id, code: enc, snapshot };
    setCards([...cards, card]);
    say('Added "' + name + '" to the pipeline (Sourced).');
  };

  const openCard = (c: PipelineCard) => {
    const s = c.savedId ? saved.find((d) => d.id === c.savedId) : undefined;
    const deal = (s && decodeDeal(s.code)) || (c.code ? decodeDeal(c.code) : null);
    if (!deal) {
      say('The linked model could not be found. Link a saved deal in Edit.');
      return false;
    }
    setInputs(deal);
    setView('model');
    return true;
  };

  const exportBundle = () => {
    const b = makeBundle(cards, saved, checklists);
    download(new Blob([JSON.stringify(b, null, 2)], { type: 'application/json' }), 'searchcase-pipeline-' + localToday() + '.json');
    say('Exported ' + cards.length + ' cards, ' + saved.length + ' saved deals and your checklists.');
  };

  const importBundle = async (f: File) => {
    if (f.size > 5_000_000) return say('That file is too large to be a SearchCase export.');
    const res = parseBundle(await f.text());
    if (!res.ok) return say(res.error);
    const b = res.bundle;
    setCards(mergeById(cards, b.pipeline));
    const deals = mergeById(saved, b.savedDeals);
    setSaved(deals);
    saveJSON(KEYS.deals, deals);
    const cl = { ...checklists, ...b.checklists };
    setChecklists(cl);
    saveJSON(KEYS.checklists, cl);
    say('Imported ' + b.pipeline.length + ' cards and ' + b.savedDeals.length + ' saved deals. Matching items were updated.');
  };

  const th = model.inputs.seniorType === 'sba' ? SBA.minDscrInitialAcquisition : 1.25;
  const y1 = model.year1Dscr;
  const dscrTone = y1 === null ? '' : y1 < 1.15 ? 'bad' : y1 < th ? 'warn' : 'good';
  const sf = inputs.mode === 'search_fund';
  const high = flags.filter((f) => f.severity === 'high').length;

  const dealActions = (
    <div className="actions" role="group" aria-label="Deal actions">
              <label className="sr-only" htmlFor="deal-picker">
                Load a deal
              </label>
              <select id="deal-picker" className="btn btn--select" value="" onChange={(e) => loadDeal(e.target.value)}>
                <option value="" disabled>
                  Deals & examples…
                </option>
                <option value="new">+ New blank deal</option>
                {saved.length > 0 && (
                  <optgroup label="My saved deals (this browser)">
                    {saved.map((d) => (
                      <option key={d.id} value={'saved:' + d.id}>
                        {d.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Case studies (illustrative)">
                  {CASES.flatMap((c) =>
                    c.variants.map((v) => (
                      <option key={c.id + v.id} value={'case:' + c.id + '.' + v.id}>
                        Case: {c.business}, {v.label.toLowerCase()}
                      </option>
                    )),
                  )}
                </optgroup>
                <optgroup label="Illustrative examples">
                  {SAMPLES.map((s) => (
                    <option key={s.id} value={s.id}>
                      Example: {s.title}
                    </option>
                  ))}
                </optgroup>
                {saved.length > 0 && (
                  <optgroup label="Delete a saved deal">
                    {saved.map((d) => (
                      <option key={d.id} value={'del:' + d.id}>
                        Delete: {d.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button type="button" className="btn" onClick={() => saveDeal()}>
                Save deal
              </button>
              <button type="button" className="btn" onClick={() => setPasteOpen(true)}>
                Paste listing
              </button>
              <button type="button" className="btn" onClick={share}>
                Copy share link
              </button>
              <div className="menu" ref={docsRef}>
                <button type="button" className="btn" aria-haspopup="true" aria-expanded={docsOpen} aria-controls="docs-menu" onClick={() => setDocsOpen((o) => !o)}>
                  Documents ▾
                </button>
                {docsOpen && (
                  <div id="docs-menu" className="menu__pop" role="group" aria-label="Documents">
                    <button type="button" onClick={() => (setDocsOpen(false), setView('memo'))}>
                      <b>One-page memo</b>
                      <span>Printable investment memo</span>
                    </button>
                    <button type="button" onClick={() => (setDocsOpen(false), setView('loi'))}>
                      <b>LOI draft</b>
                      <span>Non-binding letter of intent from the model (.docx or print)</span>
                    </button>
                    <button type="button" onClick={() => (setDocsOpen(false), setView('package'))}>
                      <b>SBA loan package (PDF)</b>
                      <span>Sources &amp; uses, DSCR, global cash flow and personal guaranty summary</span>
                    </button>
                    <button type="button" onClick={() => (setDocsOpen(false), setView('investor'))}>
                      <b>Investor one-pager (PDF)</b>
                      <span>Deal summary for search-fund investors: thesis, sources &amp; uses, returns, DSCR, risks</span>
                    </button>
                    <button type="button" onClick={exportPackage} disabled={packaging}>
                      <b>Lender package (.zip)</b>
                      <span>Memo, loan package, Excel model and diligence checklist</span>
                    </button>
                  </div>
                )}
              </div>
              <button type="button" className="btn btn--primary" onClick={exportXlsx} disabled={exporting} aria-busy={exporting}>
                {exporting ? 'Building…' : 'Export .xlsx'}
              </button>
            </div>
  );

  let body: React.ReactNode;
  if (view === 'financials') body = <FinancialsLazy inputs={inputs} setInputs={setInputs} say={say} onBack={() => setView('model')} />;
  else if (view === 'structure') body = <StructureLazy inputs={inputs} setInputs={setInputs} say={say} onBack={() => setView('model')} />;
  else if (view === 'memo') body = <Memo m={model} flags={flags} onBack={() => setView('model')} onLoi={() => setView('loi')} />;
  else if (view === 'own') body = <OwnLazy inputs={inputs} setInputs={setInputs} say={say} onBack={() => setView('model')} onBoard={() => setView('board')} />;
  else if (view === 'board') body = <BoardLazy inputs={inputs} say={say} onBack={() => setView('own')} />;
  else if (view === 'optimize') body = <OptimizerLazy inputs={inputs} setInputs={setInputs} say={say} onBack={() => setView('model')} onResult={setOptPick} />;
  else if (view === 'investor') {
    const tKey = inputs.name || 'Untitled deal';
    const thesis: Thesis = sanitizeThesis(theses[tKey]);
    body = (
      <InvestorLazy
        m={model}
        thesis={thesis}
        setThesis={(t: Thesis) => {
          const next = { ...theses, [tKey]: t };
          setTheses(next);
          saveJSON('searchcase:thesis', next);
        }}
        pick={optPick}
        setPick={setOptPick}
        onBack={() => setView('model')}
        onOptimizer={() => setView('optimize')}
        say={say}
      />
    );
  } else if (view === 'package') body = <LoanPackageView m={model} profile={guarantor} setProfile={setGuarantor} onBack={() => setView('model')} say={say} />;
  else if (view === 'loi') body = <LoiView m={model} terms={loiTerms} setTerms={setLoiTerms} onBack={() => setView('model')} say={say} />;
  else if (view === 'compare')
    body = (
      <Compare
        current={inputs}
        saved={saved}
        onBack={() => setView('model')}
        onOpen={(d) => {
          setInputs(d);
          setView('model');
        }}
      />
    );
  else if (view === 'cases')
    body = (
      <CasesView
        onBack={() => setView('model')}
        onOpen={(d, label) => {
          setInputs(d);
          setView('model');
          say('Opened case study: ' + label);
        }}
      />
    );
  else if (view === 'pipeline')
    body = (
      <Pipeline
        cards={cards}
        setCards={setCards}
        saved={saved}
        currentName={inputs.name || 'Untitled deal'}
        onAddCurrent={addCurrentToPipeline}
        onOpen={openCard}
        onOwn={(c) => {
          if (openCard(c)) setView('own');
        }}
        onExport={exportBundle}
        onImport={importBundle}
        onBack={() => setView('model')}
      />
    );
  else
    body = (
      <>
        {inputs.isExample && (
          <div className="banner" role="note">
            <b>Illustrative example. Not a real listing.</b> {inputs.exampleNote.replace(/^Illustrative example built for this tool\. Not a real listing; /, '').replace(/^n/, 'N')}
            <button type="button" className="link-btn" onClick={() => setInputs((p) => ({ ...p, isExample: false, exampleNote: '', name: p.name.replace(/^Example: /, 'My ') }))}>
              Use as a template
            </button>
          </div>
        )}
        {learn && (
          <div className="learnbar" role="note">
            <b>Learn mode is on.</b> Click any <span className="term__btn term__btn--demo">?</span> for a plain-English explanation.
            <button type="button" className="link-btn" onClick={() => setTour(true)}>
              Restart the tour
            </button>
            <button type="button" className="link-btn" onClick={() => setGlossary((g) => !g)} aria-expanded={glossary}>
              {glossary ? 'Hide glossary' : 'Show glossary'}
            </button>
          </div>
        )}
        {learn && glossary && (
          <section className="glossary-wrap" aria-label="Glossary">
            <GlossaryList />
          </section>
        )}
        <div className={'layout' + (showInputs ? ' show-inputs' : '')}>
          <aside className="sidebar" aria-label="Deal assumptions">
            <button type="button" className="sidebar__toggle" aria-expanded={showInputs} onClick={() => setShowInputs((s) => !s)}>
              {showInputs ? 'Hide assumptions' : 'Edit assumptions'}
            </button>
            <div className="sidebar__inner">
              <InputsPanelLazy inputs={inputs} setInputs={setInputs} model={model} pro={pro} setPro={setPro} />
            </div>
          </aside>

          <main id="main" className="main" tabIndex={-1}>
            <div className="deal-head">
              <div className="deal-head__title">
                <h1>{inputs.name || 'Untitled deal'}</h1>
                <div className="deal-head__meta">{[inputs.industry, inputs.location, sf ? 'Traditional search fund' : 'Self-funded', inputs.seniorType === 'sba' ? 'SBA 7(a)' : 'Conventional debt'].filter(Boolean).join(' · ')}</div>
              </div>
              {dealActions}
            </div>
            {firstRead && (
              <div className="first-read" role="status" data-testid="first-read">
                <div>
                  <b>Your first read.</b> At {usd(inputs.purchasePrice, { compact: true })} with {usd(model.su.totalEquity, { compact: true })} down, year-1 DSCR is <b>{mult(y1)}</b> (lenders want {th.toFixed(2)}x) and {model.headlineIrr === null ? <>{sf ? 'investors' : 'you'} <b>lose the equity</b></> : <>{sf ? 'investor' : 'your'} IRR is <b>{irrText(model.headlineIrr)}</b></>}.{' '}
                  {y1 !== null && y1 < th ? 'The business does not carry this much debt yet: try a lower price or a bigger seller note.' : 'Next: check the red flags under Risk, then refine the assumptions on the left.'}
                </div>
                <div className="first-read__actions">
                  {!pro && (
                    <button type="button" className="link-btn" onClick={() => setPro(true)}>
                      Show all inputs
                    </button>
                  )}
                  <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setFirstRead(false)}>
                    ×
                  </button>
                </div>
              </div>
            )}
            <div className="scenario-row">
              <Segmented<Scenario>
                label="Scenario"
                value={inputs.scenario}
                onChange={(v) => setInputs((p) => ({ ...p, scenario: v }))}
                options={(Object.keys(SCENARIOS) as Scenario[]).map((k) => ({ value: k, label: SCENARIOS[k].label }))}
              />
            </div>

            <section className="kpis" aria-label="Key numbers">
              <div className="kpi">
                <span>Price</span>
                <b>{usd(inputs.purchasePrice, { compact: true })}</b>
                <em>
                  {mult(model.priceToSde)} SDE · {mult(model.priceToEbitda)} EBITDA
                </em>
              </div>
              <div className="kpi">
                <span>
                  Cash to close <Term k="injection" inline />
                </span>
                <b>{usd(model.su.totalEquity, { compact: true })}</b>
                <em>{pct(model.su.totalEquity / (model.su.totalUses || 1), 0)} of project cost</em>
              </div>
              <div className={'kpi kpi--' + dscrTone}>
                <span>
                  Year-1 DSCR <Term k="dscr" inline />
                </span>
                <b>{mult(y1)}</b>
                <em>
                  min {mult(model.minDscr)} · need {th.toFixed(2)}x
                </em>
              </div>
              <div className="kpi">
                <span>
                  {sf ? 'Investor IRR' : 'Your IRR'} <Term k="irr" inline />
                </span>
                <b>{irrText(model.headlineIrr)}</b>
                <em>{mult(model.headlineMoic, 1)} MOIC</em>
              </div>
              <div className="kpi">
                <span>{sf ? 'Searcher take' : 'Equity at exit'}</span>
                <b>{usd(sf ? model.returns.searcherProceeds : model.returns.equityValue, { compact: true })}</b>
                <em>year {model.returns.exitYear}</em>
              </div>
              <div className={'kpi ' + (high ? 'kpi--bad' : '')}>
                <span>Red flags</span>
                <b>{flags.filter((f) => f.severity === 'high' || f.severity === 'medium').length}</b>
                <em>{high} high risk</em>
              </div>
            </section>

            <ResultsLazy
              m={model}
              flags={flags}
              diligence={<ChecklistLazy m={model} state={checklist} onChange={setChecklist} onCsv={checklistCsvDownload} onPackage={exportPackage} packaging={packaging} />}
              industry={
                <IndustryLazy m={model} onPatch={(p) => setInputs((prev) => ({ ...prev, ...p }))} />
              }
            />
            <footer className="foot">
              SBA rules from SOP 50 10 8.1 (effective Oct 1, 2026) and the FY2027 fee notice. A screening tool, not investment advice. {privacySentence(ANALYTICS_ON)} Deals live only in your link and this browser's storage.
            </footer>
          </main>
        </div>
      </>
    );

  const navDeal: [View, string][] = [
    ['model', 'Model'],
    ['financials', 'Financials'],
    ['structure', 'Structure'],
    ['optimize', 'Optimize'],
    ['own', 'Own'],
  ];
  const navAll: [View, string][] = [
    ['pipeline', 'Pipeline'],
    ['compare', 'Compare'],
  ];
  const navLearn: [View, string][] = [['cases', 'Case studies']];
  const navBtn = ([v, l]: [View, string]) => (
    <button key={v} type="button" aria-current={view === v || (v === 'model' && (view === 'memo' || view === 'loi' || view === 'package' || view === 'investor')) || (v === 'own' && view === 'board') ? 'page' : undefined} onClick={() => (setWelcome(false), setView(v))}>
      {l}
      {v === 'pipeline' && cards.length > 0 && <span className="nav-count">{cards.filter((c) => c.stage !== 'dead' && c.stage !== 'closed').length}</span>}
    </button>
  );

  return (
    <LearnProvider on={learn}>
      <div className={'app app--' + (welcome ? 'welcome' : view)}>
        <a className="skip no-print" href="#main">
          Skip to content
        </a>
        <header className="topbar no-print">
          <a className="brand" href="../" aria-label="SearchCase home">
            <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="8" fill="var(--brand)" />
              <path d="M8 21l5-6 4 3 7-9" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="24" cy="9" r="2.4" fill="#fff" />
            </svg>
            <span className="brand__name">SearchCase</span>
          </a>
          <nav className="primary-nav" aria-label="Workspace">
            <div className="nav-group" role="group" aria-label="This deal">
              {navDeal.map(navBtn)}
            </div>
            <span className="nav-sep" aria-hidden="true" />
            <div className="nav-group" role="group" aria-label="All deals">
              {navAll.map(navBtn)}
            </div>
            <span className="nav-sep" aria-hidden="true" />
            <div className="nav-group" role="group" aria-label="Learn">
              {navLearn.map(navBtn)}
            </div>
          </nav>
          <div className="topbar__right">
            <button type="button" className="tb-btn learn-toggle" aria-pressed={learn} onClick={toggleLearn}>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 9l9-5 9 5-9 5-9-5zM7 11v5c0 1 2.2 2.5 5 2.5s5-1.5 5-2.5v-5" />
              </svg>
              <span className="learn-toggle__txt">Learn</span>
            </button>
            <button type="button" className="tb-btn tb-btn--icon" aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'} onClick={toggleTheme} data-testid="theme-toggle">
              {theme === 'dark' ? (
                <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
                </svg>
              )}
            </button>
          </div>
        </header>

        {welcome ? (
          <Welcome
            onDeal={(d) => {
              track('deal-created');
              setInputs(d);
              setWelcome(false);
              setView('model');
              setFirstRead(true);
            }}
            onExample={(id) => {
              const smp = SAMPLES.find((x) => x.id === id);
              if (smp) {
                setInputs(smp.inputs);
                track('example-opened');
              }
              setWelcome(false);
              setView('model');
            }}
            onPaste={() => setPasteOpen(true)}
            onCases={() => {
              setWelcome(false);
              setView('cases');
            }}
          />
        ) : view === 'model' ? (
          body
        ) : (
          <main id="main" tabIndex={-1} className="view">
            <Suspense fallback={<div className="page"><Loading /></div>}>{body}</Suspense>
          </main>
        )}
        {tour && view === 'model' && <Tour steps={TOUR} onClose={() => setTour(false)} />}
        {firstTour && !welcome && !tour && <FirstRunTour go={tourGo} onDone={endFirstTour} />}
        <PasteListing
          open={pasteOpen}
          onClose={() => setPasteOpen(false)}
          onApply={(deal) => {
            // A new deal: keep the one being worked on in this browser's saved deals first, unless it is a sample.
            if (!welcome && !inputs.isExample) saveDeal(true);
            track('listing-pasted');
            track('deal-created');
            setInputs(deal);
            if (welcome) setWelcome(false);
            setView('model');
            setFirstRead(true);
            say('Created "' + deal.name + '" from the listing. Check the addbacks and the operator salary.');
          }}
        />
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      </div>
    </LearnProvider>
  );
}

