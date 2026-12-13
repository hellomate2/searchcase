import type { ChecklistEntry, ChecklistState } from './pipeline';
import { SBA } from './sba';
import type { ModelResult } from './types';

export interface CheckItem {
  id: string;
  group: string;
  text: string;
  /** Why this item is on the list (shown on demand). */
  why?: string;
  /** Generated from this deal's numbers rather than the standard list. */
  fromModel?: boolean;
  /** Belongs in the lender package. */
  lender?: boolean;
}

export const GROUPS = ['Financials & QoE', 'Tax', 'Customers & revenue', 'Operations', 'People', 'Legal & licensing', 'SBA lender package', 'Transition', 'My items'] as const;

const usd = (x: number) => '$' + Math.round(x).toLocaleString('en-US');
const pct = (x: number) => Math.round(x * 100) + '%';

/** Builds a deal-specific diligence checklist. Ids are stable so saved progress survives edits to the deal. */
export function buildChecklist(m: ModelResult): CheckItem[] {
  const i = m.inputs;
  const sba = i.seniorType === 'sba';
  const L: CheckItem[] = [];
  const add = (group: string, id: string, text: string, why?: string, extra: Partial<CheckItem> = {}) => L.push({ id, group, text, why, ...extra });

  // Financials & QoE
  add('Financials & QoE', 'fin-3yr', 'Three years of P&Ls and balance sheets, plus year-to-date interim statements', 'The base for every number in the model.', { lender: true });
  add('Financials & QoE', 'fin-bank', 'Tie revenue to bank statements for at least 12 months', 'Catches revenue that never reached the bank.');
  add('Financials & QoE', 'fin-qoe', 'Commission a quality-of-earnings (QoE) review', 'An independent accountant tests the SDE/EBITDA the seller claims. The QoE haircut slider models what happens if addbacks do not hold.');
  add('Financials & QoE', 'fin-wc', 'Agree a normalized working-capital peg (the model assumes ' + usd(i.workingCapital) + ' of cash at close)', 'Sellers can drain receivables or delay payables before closing.');
  add('Financials & QoE', 'fin-capex', 'Review the fixed-asset list, equipment age and deferred maintenance (model capex: ' + pct(i.capexPct) + ' of revenue)');
  add('Financials & QoE', 'fin-debt', 'Get a schedule of existing debt, leases and liens to be paid off at close', undefined, { lender: true });
  for (const [k, a] of i.addbacks.entries()) {
    if (!a.amount) continue;
    add('Financials & QoE', 'addback-' + k + '-' + a.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30), 'Document the addback "' + (a.label || 'Unnamed') + '" (' + usd(a.amount) + ') with invoices, payroll or tax records', 'Every addback raises the price you pay. Lenders and QoE providers only accept addbacks with support.', { fromModel: true });
  }
  if (m.sde > 0 && m.addbackTotal / m.sde > 0.25)
    add('Financials & QoE', 'addback-share', 'Addbacks are ' + pct(m.addbackTotal / m.sde) + ' of SDE: stress-test the price with a 25-50% QoE haircut', undefined, { fromModel: true });

  // Tax
  add('Tax', 'tax-returns', 'Three years of business federal tax returns; reconcile them to the P&Ls', 'SBA lenders verify financials against IRS tax transcripts.', { lender: true });
  add('Tax', 'tax-sales', 'Sales-tax, payroll-tax and property-tax filings are current', 'Unpaid taxes can follow the business.');
  add('Tax', 'tax-structure', 'Decide asset vs. stock purchase and the purchase-price allocation with a tax adviser (model: ' + pct(i.intangiblePct) + ' intangible, amortized over 15 years under §197)');

  // Customers
  add('Customers & revenue', 'cust-list', 'Customer list with revenue by customer for 3 years, plus churn', undefined);
  if (i.topCustomerPct >= 0.15)
    add('Customers & revenue', 'cust-top', 'Top customer is ' + pct(i.topCustomerPct) + ' of revenue: review the contract and terms, and ask to speak with the customer before close', 'Losing one relationship this size could break debt coverage.', { fromModel: true });
  add('Customers & revenue', 'cust-contracts', 'Review customer contracts for change-of-control and assignment clauses');
  if (i.recurringRevenuePct > 0) add('Customers & revenue', 'cust-recurring', 'Verify the ' + pct(i.recurringRevenuePct) + ' recurring revenue: contracts, renewal history, cancellations', undefined, { fromModel: true });
  add('Customers & revenue', 'cust-pipeline', 'Backlog, pipeline and pricing history (any recent price increases?)');

  // Operations
  add('Operations', 'ops-vendors', 'Key suppliers and their terms; any single-source risk');
  add('Operations', 'ops-lease', 'Lease: term, renewal options, assignment to the buyer, and landlord consent', undefined, { lender: true });
  add('Operations', 'ops-systems', 'Systems and data: accounting, CRM and scheduling. Who owns the accounts?');
  add('Operations', 'ops-insurance', 'Insurance policies and 5-year claims history');

  // People
  add('People', 'ppl-org', 'Org chart, compensation, tenure, and who holds the key relationships');
  add('People', 'ppl-key', 'Identify key employees, and plan retention bonuses or new agreements');
  add('People', 'ppl-classify', 'Check worker classification (W-2 vs. 1099), overtime and benefit obligations');
  if (i.ownerDependence !== 'low')
    add('People', 'ppl-owner', 'Owner dependence is ' + i.ownerDependence + ': map which customers, licenses and vendors depend on the seller personally', undefined, { fromModel: true });

  // Legal
  add('Legal & licensing', 'legal-entity', 'Entity documents, good standing, and the cap table (who must sign)');
  add('Legal & licensing', 'legal-licenses', 'Licenses and permits: are they transferable, or does the buyer need new ones?');
  add('Legal & licensing', 'legal-litigation', 'Pending or threatened litigation, regulatory issues, and liens (UCC search)');
  add('Legal & licensing', 'legal-ip', 'Ownership of the name, domain, phone numbers, website and social accounts');
  if (/dental|medical|health|clinic|pharm/i.test(i.industry))
    add('Legal & licensing', 'legal-cpom', 'Healthcare: corporate-practice rules, payer contracts and credentialing transfer, HIPAA', 'Many states limit who can own a clinical practice.', { fromModel: true });

  // SBA package
  if (sba) {
    add('SBA lender package', 'sba-1919', 'SBA Form 1919 (Borrower Information Form) for the buyer and each 20%+ owner', undefined, { lender: true });
    add('SBA lender package', 'sba-413', 'SBA Form 413 (Personal Financial Statement) for each guarantor', undefined, { lender: true });
    add('SBA lender package', 'sba-personal-tax', 'Personal tax returns (typically 3 years) and a resume showing management experience', undefined, { lender: true });
    add('SBA lender package', 'sba-equity', 'Proof of equity injection: ' + usd(m.su.totalEquity) + ' (' + pct(m.su.totalEquity / (m.su.totalUses || 1)) + ' of project cost; minimum 10%), with the source of funds documented', 'SOP 50 10 8.1: at least 10% equity for a change of ownership. Lenders verify where the money came from.', { lender: true, fromModel: true });
    add('SBA lender package', 'sba-valuation', 'Independent business valuation by a Qualified Source, ordered by the lender', 'SOP 50 10 8.1 App. 15: if the price exceeds the valuation, the difference must be covered by equity, and total acquisition debt (including seller debt not on full standby) cannot exceed the valuation.', { lender: true });
    if (i.purchasePrice >= SBA.qoeRequiredPurchasePrice)
      add('SBA lender package', 'sba-qoe', 'Lender-ordered quality of earnings report with a cash proof (TTM and last two fiscal years)', 'SOP 50 10 8.1 App. 15, C.1: required when the purchase price is $3M or more. The lender sizes DSCR on the QoE earnings.', { lender: true, fromModel: true });
    add('SBA lender package', 'sba-projections', 'Business plan with monthly year-1 and annual 3-year projections (export the model)', undefined, { lender: true });
    add('SBA lender package', 'sba-loi', 'Signed LOI, and then the purchase agreement', undefined, { lender: true });
    if (m.su.sellerNote > 0)
      add('SBA lender package', 'sba-standby', i.sellerNoteStandbyYears >= 10 ? 'Seller note standby agreement (full standby for the 7(a) term) so it can count toward the equity injection' : 'Seller note terms and subordination/standby agreement for the lender', undefined, { lender: true, fromModel: true });
    if (i.earnoutAmount > 0) add('SBA lender package', 'sba-earnout', 'Remove the earnout: SBA 7(a) does not allow seller earnouts. Restructure as a seller note.', undefined, { fromModel: true });
    if (m.historicalDscr !== null && m.historicalDscr < SBA.minDscrInitialAcquisition)
      add('SBA lender package', 'sba-dscr', 'Historical DSCR is ' + m.historicalDscr.toFixed(2) + 'x, below the 1.25x SBA minimum for an initial acquisition. Restructure before applying.', 'SOP 50 10 8.1 App. 15: measured on the last fiscal year or a two-year average; projections cannot be used to meet it.', { fromModel: true });
  } else {
    add('SBA lender package', 'conv-package', 'Lender package: financials, projections, personal financial statement and guarantor information', undefined, { lender: true });
  }

  // Transition
  add('Transition', 'tr-plan', 'Written transition plan: ' + i.sellerTransitionMonths + ' months of seller support' + (sba ? ' (SBA cap: 24 months as a consultant)' : ''), undefined, { fromModel: true });
  add('Transition', 'tr-noncompete', 'Seller non-compete and non-solicit (scope, years, geography)');
  add('Transition', 'tr-announce', 'Plan for announcing the sale to employees, customers and vendors');
  add('Transition', 'tr-100day', 'First-100-day plan: banking, payroll, insurance and licenses in the new entity');
  return L;
}

export function emptyChecklist(): ChecklistState {
  return { items: {}, custom: [] };
}

export function allItems(base: CheckItem[], st: ChecklistState): CheckItem[] {
  return [...base, ...st.custom.map((c) => ({ id: c.id, group: c.group || 'My items', text: c.text }))];
}

export function entry(st: ChecklistState, id: string): ChecklistEntry {
  return st.items[id] ?? { status: 'todo', note: '' };
}

export function progress(items: CheckItem[], st: ChecklistState): { done: number; total: number; pct: number } {
  const live = items.filter((x) => entry(st, x.id).status !== 'na');
  const done = live.filter((x) => entry(st, x.id).status === 'done').length;
  return { done, total: live.length, pct: live.length ? done / live.length : 0 };
}

const STATUS_LABEL = { todo: 'To do', doing: 'In progress', done: 'Done', na: 'N/A' } as const;
export const statusLabel = (s: ChecklistEntry['status']) => STATUS_LABEL[s];

const csvCell = (s: string) => {
  const t = /^[=+\-@]/.test(s) ? "'" + s : s; // block spreadsheet formula injection
  return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
};

export function checklistCsv(items: CheckItem[], st: ChecklistState): string {
  const rows = [['Group', 'Item', 'Status', 'Notes', 'Lender package', 'From this deal\'s numbers']];
  for (const it of items) {
    const e = entry(st, it.id);
    rows.push([it.group, it.text, statusLabel(e.status), e.note, it.lender ? 'Yes' : '', it.fromModel ? 'Yes' : '']);
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
