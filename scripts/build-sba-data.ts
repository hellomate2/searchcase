/**
 * Builds public/data/sba-7a.json from SBA's 7(a) FOIA loan-level CSVs.
 *
 *   node scripts/build-sba-data.ts [dataDir]
 *
 * Download first (about 445 MB; kept outside the repo):
 *   https://data.sba.gov/sites/default/files/uploaded_resources/FOIA_7a_FY2010_FY2019_asof_260930.csv
 *   https://data.sba.gov/sites/default/files/uploaded_resources/FOIA_7a_FY2020_Present_asof_260930.csv
 * Dataset page: https://data.sba.gov/dataset/7a-504-foia
 */
import { createReadStream, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { SbaAggregator, hasOpenQuote, parseCsvLine, toRow } from './sba/aggregate.ts';

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = process.argv[2] ?? join(here, '..', '..', 'dealscout-data');
const BASE = 'https://data.sba.gov/sites/default/files/uploaded_resources/';
const FILES = ['FOIA_7a_FY2010_FY2019_asof_260930.csv', 'FOIA_7a_FY2020_Present_asof_260930.csv'];

const agg = new SbaAggregator();
const files: { name: string; url: string; rows: number }[] = [];
let asOf = '';
const t0 = Date.now();
for (const name of FILES) {
  const path = join(dataDir, name);
  statSync(path);
  const rl = createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity });
  let header: string[] | null = null;
  let buf = '';
  const before = agg.rows;
  for await (const line of rl) {
    buf = buf ? buf + '\n' + line : line;
    if (hasOpenQuote(buf)) continue;
    const rec = parseCsvLine(buf);
    buf = '';
    if (!header) {
      header = rec.map((h) => h.replace(/^\uFEFF/, ''));
      continue;
    }
    const o: Record<string, string> = {};
    for (let i = 0; i < header.length; i++) o[header[i]] = rec[i] ?? '';
    if (!asOf && o.AsOfDate) asOf = o.AsOfDate;
    agg.add(toRow(o));
  }
  files.push({ name, url: BASE + name, rows: agg.rows - before });
  console.log(name, agg.rows - before, 'rows', ((Date.now() - t0) / 1000).toFixed(1) + 's');
}

const data = agg.finalize({
  source: 'U.S. Small Business Administration, 7(a) & 504 FOIA loan-level data',
  datasetUrl: 'https://data.sba.gov/dataset/7a-504-foia',
  files,
  asOf,
  notes: [
    'Counts and loan-size percentiles cover approved 7(a) loans FY2010 to date, excluding cancelled loans; all processing methods (including SBA Express) are included.',
    'Charge-off rate = charged-off loans / loans resolved (paid in full or charged off) in the seasoned approval cohorts. Loans still outstanding are reported by SBA only as EXEMPT, so the rate of disbursed loans is a floor.',
    'Acquisition stats use loans whose BusinessAge is "Change of Ownership", a value SBA populates from FY2018; their charge-off rate is to date and not fully seasoned.',
    'Lender rankings count loans approved in the lender window by the lender the loan is currently assigned to.',
  ],
});
const out = join(here, '..', 'public', 'data', 'sba-7a.json');
mkdirSync(dirname(out), { recursive: true });
const json = JSON.stringify(data);
writeFileSync(out, json);
console.log('wrote', out, (json.length / 1024).toFixed(0) + ' KB', 'gzip', (gzipSync(json).length / 1024).toFixed(0) + ' KB', 'naics', Object.keys(data.naics).length, 'in', ((Date.now() - t0) / 1000).toFixed(1) + 's');
