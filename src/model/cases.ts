import { DEFAULT_INPUTS } from './defaults';
import type { DealInputs } from './types';

/**
 * In-app case studies: three deal teardowns of INVENTED businesses. The businesses, owners and numbers are made up;
 * the industry statistics next to them (charge-off rates, loan sizes) are real SBA 7(a) FOIA figures, and a unit test
 * checks the constants below against public/data/sba-7a.json so they cannot drift.
 */

export interface CaseVariant {
  id: string;
  /** Short button/column label, e.g. "As the seller presents it". */
  label: string;
  inputs: DealInputs;
}

export interface CaseIndustryStats {
  naics: string;
  name: string;
  /** Charged-off / resolved, FY2010-16 approval cohorts (all 7(a) loans in this NAICS). */
  chargeOffRate: number;
  /** Loans that were paid in full or charged off (the rate's denominator). */
  resolved: number;
  /** Median approved loan size of change-of-ownership loans (FY2018 on). */
  acqMedianLoan: number;
  /** How many change-of-ownership loans that median is based on. */
  acqLoans: number;
  /** 75th percentile of the same change-of-ownership loan sizes. */
  acqP75Loan: number;
  /** Charge-off rate across all 7(a) loans, same cohorts (the benchmark). */
  allLoansRate: number;
}

export interface CaseStudy {
  id: 'pest' | 'grill' | 'collision';
  kind: 'good' | 'trap' | 'rescue';
  title: string;
  business: string;
  tagline: string;
  stats: CaseIndustryStats;
  variants: CaseVariant[];
}

const EX = 'Case study: an invented business with invented numbers, built to teach one lesson. Industry statistics in the case write-up are real SBA 7(a) data.';

const base = (o: Partial<DealInputs>): DealInputs => ({ ...DEFAULT_INPUTS, isExample: true, exampleNote: EX, ...o });

const pest = base({
  name: 'Case 1: Cedar Valley Pest Control',
  industry: 'Pest control (residential and light commercial)',
  naicsCode: '561710',
  histChargeOffRate: 0.031,
  location: 'Mid-size metro (invented)',
  askingPrice: 1_350_000,
  purchasePrice: 1_250_000,
  revenue: 1_900_000,
  reportedEarnings: 300_000,
  addbacks: [
    { label: 'Owner salary & payroll taxes', amount: 100_000 },
    { label: "Owner's truck, phone and fuel", amount: 14_000 },
    { label: 'One-time website rebuild', amount: 8_000 },
  ],
  operatorSalary: 90_000,
  workingCapital: 80_000,
  closingCosts: 55_000,
  sellerNotePct: 0.1,
  sellerNoteStandbyYears: 10,
  revenueGrowth: 0.04,
  marginChange: 0.0025,
  exitMultiple: 4.0,
  topCustomerPct: 0.03,
  ownerDependence: 'low',
  recurringRevenuePct: 0.7,
  sellerTransitionMonths: 6,
  yearsInBusiness: 17,
});

const grillAsListed = base({
  name: 'Case 2: Harborside Grill (as listed)',
  industry: 'Full-service restaurant',
  naicsCode: '722511',
  histChargeOffRate: 0.1015,
  location: 'Waterfront district (invented)',
  askingPrice: 1_250_000,
  purchasePrice: 1_100_000,
  revenue: 2_400_000,
  reportedEarnings: 150_000,
  addbacks: [
    { label: 'Owner works 60 hrs/week (salary added back)', amount: 70_000 },
    { label: 'Family members on payroll', amount: 45_000 },
    { label: 'Personal meals, car and travel', amount: 25_000 },
    { label: 'One-time kitchen renovation', amount: 20_000 },
  ],
  operatorSalary: 75_000,
  workingCapital: 60_000,
  closingCosts: 55_000,
  sellerNotePct: 0.1,
  sellerNoteStandbyYears: 10,
  revenueGrowth: 0.03,
  marginChange: 0.0025,
  capexPct: 0.03,
  exitMultiple: 3.5,
  topCustomerPct: 0.02,
  ownerDependence: 'high',
  recurringRevenuePct: 0,
  sellerTransitionMonths: 3,
  yearsInBusiness: 9,
});

const collisionBase = base({
  name: 'Case 3: Metro Auto Collision (bank says no)',
  industry: 'Auto body and collision repair',
  naicsCode: '811121',
  histChargeOffRate: 0.0525,
  location: 'Suburban corridor (invented)',
  askingPrice: 1_750_000,
  purchasePrice: 1_600_000,
  revenue: 2_900_000,
  reportedEarnings: 235_000,
  addbacks: [
    { label: 'Owner salary & payroll taxes', amount: 120_000 },
    { label: 'Owner personal vehicle and insurance', amount: 18_000 },
    { label: 'One-time lawsuit settlement', amount: 22_000 },
  ],
  operatorSalary: 95_000,
  workingCapital: 90_000,
  closingCosts: 65_000,
  sellerNotePct: 0,
  equityPct: 0.105,
  revenueGrowth: 0.03,
  marginChange: 0.0025,
  capexPct: 0.025,
  exitMultiple: 4.0,
  topCustomerPct: 0.18,
  ownerDependence: 'medium',
  recurringRevenuePct: 0.1,
  sellerTransitionMonths: 6,
  yearsInBusiness: 21,
});

export const CASES: CaseStudy[] = [
  {
    id: 'pest',
    kind: 'good',
    title: 'The clean deal',
    business: 'Cedar Valley Pest Control',
    tagline: 'Recurring revenue, a fair price and room to spare: what a bankable SBA deal looks like.',
    stats: { naics: '561710', name: 'Exterminating and Pest Control Services', chargeOffRate: 0.031, resolved: 451, acqMedianLoan: 405_900, acqLoans: 100, acqP75Loan: 898_100, allLoansRate: 0.073 },
    variants: [{ id: 'listed', label: 'The deal as structured', inputs: pest }],
  },
  {
    id: 'grill',
    kind: 'trap',
    title: 'Looks good, fails the bank',
    business: 'Harborside Grill',
    tagline: 'A cheap multiple on seller-adjusted earnings that falls apart after quality of earnings.',
    stats: { naics: '722511', name: 'Full-Service Restaurants', chargeOffRate: 0.1015, resolved: 8918, acqMedianLoan: 411_700, acqLoans: 2797, acqP75Loan: 819_000, allLoansRate: 0.073 },
    variants: [
      { id: 'listed', label: "As the seller's numbers present it", inputs: grillAsListed },
      {
        id: 'qoe',
        label: 'After a quality-of-earnings review',
        inputs: {
          ...grillAsListed,
          name: 'Case 2: Harborside Grill (after QoE)',
          // What a quality-of-earnings review typically finds: the family members really work (replace them, do not add them back),
          // only the documented part of the personal spending survives, and the renovation invoice checks out.
          addbacks: [
            { label: 'Owner works 60 hrs/week (salary added back)', amount: 70_000 },
            { label: 'Family members on payroll (they work: not an addback)', amount: 0 },
            { label: 'Personal meals, car and travel (documented part only)', amount: 10_000 },
            { label: 'One-time kitchen renovation (invoice verified)', amount: 20_000 },
          ],
        },
      },
    ],
  },
  {
    id: 'collision',
    kind: 'rescue',
    title: 'Saved by the structure',
    business: 'Metro Auto Collision',
    tagline: 'The bank says no at 90% leverage. A seller note on full standby fixes the coverage without changing the price.',
    stats: { naics: '811121', name: 'Automotive Body, Paint, and Interior Repair and Maintenance', chargeOffRate: 0.0525, resolved: 1542, acqMedianLoan: 604_000, acqLoans: 297, acqP75Loan: 1_400_400, allLoansRate: 0.073 },
    variants: [
      { id: 'bank-no', label: 'Original structure (10% down, no seller note)', inputs: collisionBase },
      {
        id: 'restructured',
        label: 'Restructured (20% seller note, full standby)',
        inputs: { ...collisionBase, name: 'Case 3: Metro Auto Collision (restructured)', sellerNotePct: 0.2, sellerNoteStandbyYears: 10 },
      },
    ],
  },
];

export const caseById = (id: string | null | undefined) => CASES.find((c) => c.id === id);

/** Finds a case variant from a key like "pest" (first variant) or "grill.qoe". Used by share links (#case=…) and the deal picker. */
export function findCaseVariant(key: string | null | undefined): { study: CaseStudy; variant: CaseVariant } | null {
  if (!key) return null;
  const [id, vid] = key.split('.');
  const study = caseById(id);
  if (!study) return null;
  const variant = vid ? study.variants.find((v) => v.id === vid) : study.variants[0];
  return variant ? { study, variant } : null;
}
