import { simulate, type McSettings } from './montecarlo';
import type { DealInputs } from './types';

type Req = { id: number; inputs: DealInputs; settings: McSettings };
const ctx = self as unknown as { onmessage: ((e: MessageEvent<Req>) => void) | null; postMessage: (m: unknown) => void };

ctx.onmessage = (e) => {
  const { id, inputs, settings } = e.data;
  try {
    const summary = simulate(inputs, settings, (done, total) => ctx.postMessage({ id, type: 'progress', done, total }));
    ctx.postMessage({ id, type: 'done', summary });
  } catch (err) {
    ctx.postMessage({ id, type: 'error', message: (err as Error).message });
  }
};
