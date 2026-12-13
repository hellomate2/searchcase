// Phase 10 screenshots → docs/optimizer.png, docs/optimizer-infeasible.png, docs/listing-import.png (invented example listing). Needs the preview on :4317.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
const BASE = 'http://localhost:4317/app/';
await p.goto(BASE + '#view=optimize&example=hvac');
await p.waitForSelector('[data-testid=frontier]');
await p.waitForTimeout(500);
await p.screenshot({ path: 'docs/optimizer.png', fullPage: true });
// The infeasible case: the HVAC example at a $9M price (hash made by the model's own encoder: the bundled scripts/infeasible-hash.ts)
const hash = (await import('node:child_process')).execSync('npx rolldown scripts/infeasible-hash.ts --format esm --file /tmp/infeasible-hash.mjs >/dev/null && node /tmp/infeasible-hash.mjs').toString().trim();
await p.goto(BASE + '#view=optimize&d=' + hash);
await p.waitForSelector('[data-testid=opt-infeasible]');
await p.waitForTimeout(300);
await p.screenshot({ path: 'docs/optimizer-infeasible.png', fullPage: true });
await p.setViewportSize({ width: 1440, height: 1500 });
await p.goto(BASE + '#example=hvac');
await p.waitForSelector('.kpis');
await p.getByRole('button', { name: 'Paste listing' }).click();
await p.getByRole('button', { name: 'Try an invented sample listing' }).click();
await p.waitForSelector('[data-testid=listing-review]');
await p.waitForTimeout(400);
await p.screenshot({ path: 'docs/listing-import.png' });
await browser.close();
