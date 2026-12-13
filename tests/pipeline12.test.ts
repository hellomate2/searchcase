import { describe, expect, it } from 'vitest';
import { SAMPLES, runModel } from '../src/model';
import { cardSnapshot, exampleCards, keyboardMove, sanitizeCard, screenResult, STAGES } from '../src/model/pipeline';
import { decodeDeal } from '../src/model/share';

const hvac = SAMPLES.find((s) => s.id === 'hvac')!.inputs;

describe('pipeline board (phase 12)', () => {
  it('uses the searcher stages: Sourced to Closed or Passed', () => {
    expect(STAGES.map((s) => s.label)).toEqual(['Sourced', 'NDA', 'CIM review', 'IOI', 'LOI', 'Diligence', 'Closed', 'Passed']);
  });
  it('quick-screens a deal at its asking price with the lender test', () => {
    const s = cardSnapshot(hvac);
    const atAsk = runModel({ ...hvac, purchasePrice: hvac.askingPrice });
    expect(s.asking).toBe(hvac.askingPrice);
    expect(s.multiple).toBeCloseTo(hvac.askingPrice / atAsk.adjEbitda, 9);
    expect(s.screenDscr).toBeCloseTo(atAsk.historicalDscr!, 9);
    expect(screenResult(s)).toBe(atAsk.historicalDscr! >= 1.25 ? 'pass' : 'fail');
    const pricey = cardSnapshot({ ...hvac, askingPrice: 4_000_000 });
    expect(screenResult(pricey)).toBe('fail');
    expect(screenResult(undefined)).toBeNull();
  });
  it('seeds the four examples, labeled, with no invented notes, brokers or dates, each opening its own model', () => {
    const cards = exampleCards(0);
    expect(cards).toHaveLength(4);
    for (const c of cards) {
      expect(c.example).toBe(true);
      expect(c.name.startsWith('Example: ')).toBe(true);
      expect([c.notes, c.broker, c.nextStep, c.nextDate, c.passReason]).toEqual(['', '', '', '', '']);
      expect(decodeDeal(c.code!)!.name).toBe(SAMPLES.find((s) => 'example-' + s.id === c.id)!.inputs.name);
    }
    expect(cards.map((c) => c.stage)).toEqual(['loi', 'cim', 'ioi', 'sourced']);
  });
  it('moves a card one stage by keyboard and says where it went', () => {
    const cards = exampleCards(0);
    const r = keyboardMove(cards, 'example-hvac', 1, 5);
    expect(r.cards.find((c) => c.id === 'example-hvac')!.stage).toBe('qoe');
    expect(r.message).toBe('Moved Example: Residential HVAC service to Diligence.');
    const back = keyboardMove(r.cards, 'example-hvac', -1, 6);
    expect(back.cards.find((c) => c.id === 'example-hvac')!.stage).toBe('loi');
    const first = keyboardMove(cards, 'example-laundromat', -1);
    expect(first.cards).toBe(cards);
    expect(first.message).toMatch(/already in Sourced/);
  });
  it('keeps the pass reason and example flag through storage, and drops junk', () => {
    const c = sanitizeCard({ id: 'a', name: 'X', stage: 'dead', passReason: 'Fails DSCR at asking', example: true, snapshot: { price: 1, asking: 2, multiple: 3, screenDscr: 1.1, industry: 'i' } })!;
    expect(c.passReason).toBe('Fails DSCR at asking');
    expect(c.example).toBe(true);
    expect(c.snapshot).toMatchObject({ asking: 2, multiple: 3, screenDscr: 1.1 });
    expect(sanitizeCard({ id: 'b', name: 'Y', passReason: 42, example: 'yes' })).toMatchObject({ passReason: '' });
    expect(sanitizeCard({ id: 'b', name: 'Y', example: 'yes' })!.example).toBeUndefined();
  });
});
