import { useEffect, useState, type ComponentType, type JSX } from 'react';
import { Loading } from './states';
import { loadSbaData } from '../model/industry';

/**
 * Like React.lazy, but once the chunk has loaded (e.g. preloaded while the browser is idle) the
 * component renders synchronously, with no Suspense fallback and no ~300 ms reveal throttle.
 */
export function preloadable<P extends object>(load: () => Promise<ComponentType<P>>) {
  let C: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const preload = () => {
    if (!pending) {
      pending = load().then((c) => (C = c));
      pending.catch(() => (pending = null));
    }
    return pending;
  };
  function Preloadable(props: P): JSX.Element {
    const [Comp, setComp] = useState<ComponentType<P> | null>(() => C);
    useEffect(() => {
      let live = true;
      if (!Comp) preload().then((c) => live && setComp(() => c));
      return () => {
        live = false;
      };
    }, [Comp]);
    return Comp ? <Comp {...props} /> : <Loading />;
  }
  return Object.assign(Preloadable, { preload });
}

// The model workspace itself is split out too: a first-time visitor sees only the welcome screen, so the results tabs,
// charts, inputs panel and checklist stay out of the first download and are fetched while the browser is idle.
export const ResultsLazy = preloadable(() => import('./Results').then((m) => m.Results));
export const InputsPanelLazy = preloadable(() => import('./InputsPanel').then((m) => m.InputsPanel));
export const ChecklistLazy = preloadable(() => import('./Checklist').then((m) => m.Checklist));
export const IndustryLazy = preloadable(() => import('./Industry').then((m) => m.IndustryData));
export const CompareLazy = preloadable(() => import('./Compare').then((m) => m.Compare));
export const CasesLazy = preloadable(() => import('./Cases').then((m) => m.Cases));
export const PipelineLazy = preloadable(() => import('./Pipeline').then((m) => m.Pipeline));
export const LoiLazy = preloadable(() => import('./Loi').then((m) => m.LoiView));
export const OptimizerLazy = preloadable(() => import('./Optimizer').then((m) => m.OptimizerView));
export const InvestorLazy = preloadable(() => import('./InvestorOnePager').then((m) => m.InvestorOnePager));
export const LoanPackageLazy = preloadable(() => import('./LoanPackage').then((m) => m.LoanPackageView));
export const MemoLazy = preloadable(() => import('./Memo').then((m) => m.Memo));
export const FinancialsLazy = preloadable(() => import('./Financials').then((m) => m.FinancialsView));
export const StructureLazy = preloadable(() => import('./Structure').then((m) => m.StructureView));
export const OwnLazy = preloadable(() => import('./Own').then((m) => m.OwnView));
export const BoardLazy = preloadable(() => import('./Own').then((m) => m.BoardView));

/** Preloads the secondary views when the browser is idle. */
export function preloadViews() {
  for (const c of [ResultsLazy, InputsPanelLazy, ChecklistLazy, IndustryLazy, CompareLazy, CasesLazy, PipelineLazy, LoiLazy, OptimizerLazy, InvestorLazy, LoanPackageLazy, MemoLazy, FinancialsLazy, StructureLazy, OwnLazy, BoardLazy]) void c.preload();
}

let dataStarted = false;
/** Warms the SBA snapshot (called on Industry tab hover/focus so the tab opens instantly). */
export function prefetchIndustry() {
  void IndustryLazy.preload();
  if (dataStarted) return;
  dataStarted = true;
  loadSbaData().catch(() => (dataStarted = false));
}
