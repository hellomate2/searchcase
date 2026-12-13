import { describe, expect, it } from 'vitest';
import { SAMPLES, runModel } from '../src/model';
import { buildLoi, defaultLoiTerms, loiText, LOI_DISCLAIMER } from '../src/model/loi';

const hvac = SAMPLES.find((s) => s.id === 'hvac')!.inputs;
const m = runModel(hvac);

describe('LOI draft (phase 12)', () => {
  const doc = buildLoi(m, defaultLoiTerms());
  const text = loiText(doc);
  it('opens with the template-not-legal-advice warning', () => {
    expect(LOI_DISCLAIMER.startsWith('A TEMPLATE FOR DISCUSSION, NOT LEGAL ADVICE; HAVE AN ATTORNEY REVIEW IT.')).toBe(true);
    expect(text.split('\n')[0]).toBe(LOI_DISCLAIMER);
  });
  it('leaves every party name and date blank instead of inventing them', () => {
    expect(defaultLoiTerms().date).toBe('');
    expect(doc.dateLine).toBe('[Date]');
    for (const p of ['[Buyer name or acquisition entity]', '[Seller name]', '[Company legal name]', '[State]']) expect(text).toContain(p);
    expect(text).not.toContain('Residential HVAC');
    expect(text).toContain('Date: ____________');
  });
  it('carries the structure from the model: price, SBA loan and its terms, seller note and standby, equity', () => {
    expect(text).toContain('total purchase price of $1,950,000');
    expect(text).toContain('SBA 7(a) loan of about $' + Math.round(m.su.seniorLoan).toLocaleString('en-US') + ' (a 10-year term at a variable rate of Prime plus a spread');
    expect(text).toContain('Seller note: $195,000 (10% of the Purchase Price)');
    expect(text).toContain('Buyer would inject at least $' + Math.round(m.su.totalEquity).toLocaleString('en-US') + ' of equity');
  });
  it('has a working capital peg placeholder, exclusivity, diligence, closing conditions and the non-binding clause', () => {
    const h = doc.sections.map((s) => s.heading);
    for (const s of ['Working capital', 'Financing', 'Conditions to closing', 'Due diligence', 'Exclusivity', 'Non-binding nature']) expect(h).toContain(s);
    expect(text).toContain('[$ amount to be set in due diligence]');
    expect(text).toContain('(1) SBA and lender approval of the 7(a) loan described above');
    expect(text).toContain('sixty (60) days');
    expect(doc.sections.find((s) => s.heading === 'Non-binding nature')!.binding).toBe(true);
  });
});
