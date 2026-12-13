import { SAMPLES, encodeDeal } from '../src/model';
const hvac = SAMPLES.find((x) => x.id === 'hvac')!.inputs;
console.log(encodeDeal({ ...hvac, purchasePrice: 9_000_000, askingPrice: 9_000_000 }));
