// Builds the landing page's hero screenshots (public/landing/app-{light,dark}.webp). Needs: npx vite preview --port 4317
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:4317/';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const theme of ['light', 'dark']) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, colorScheme: theme });
  const p = await ctx.newPage();
  await p.goto(BASE + 'app/#example=hvac');
  await p.locator('.kpis').waitFor();
  await p.waitForTimeout(900);
  const png = '/tmp/landing-' + theme + '.png';
  // Crop to the results column (no sidebar) so the numbers stay legible at hero size.
  const head = await p.locator('.deal-head').boundingBox();
  const x = Math.round(head.x - 24), y = Math.round(head.y - 18);
  await p.screenshot({ path: png, clip: { x, y, width: 1060, height: 700 } });
  execFileSync('python3', ['-c', 'import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert("RGB");im=im.resize((1060,700),Image.LANCZOS);im.save(sys.argv[2],"WEBP",quality=86,method=6)', png, 'public/landing/app-' + theme + '.webp']);
  await ctx.close();
}
await b.close();
console.log('wrote public/landing/app-light.webp, app-dark.webp');
