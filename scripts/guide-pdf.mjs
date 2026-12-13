// Renders docs/DEV-GUIDE.md to docs/DEV-GUIDE.pdf with the system Chrome (no markdown dependency: the guide uses a small subset).
// Usage: node scripts/guide-pdf.mjs
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const src = readFileSync(new URL('../docs/DEV-GUIDE.md', import.meta.url), 'utf8');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9 -]/g, '').trim().replace(/ /g, '-');

function inline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => (codes.push('<code>' + esc(c) + '</code>'), '\uE000' + (codes.length - 1) + '\uE000'));
  s = esc(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  return s.replace(/\uE000(\d+)\uE000/g, (_, i) => codes[+i]);
}

const lines = src.split('\n');
const out = [];
let i = 0;
while (i < lines.length) {
  const l = lines[i];
  if (!l.trim()) { i++; continue; }
  let m;
  if ((m = l.match(/^(#{1,4}) (.*)$/))) {
    const n = m[1].length;
    out.push('<h' + n + ' id="' + slug(m[2].replace(/[*`]/g, '')) + '">' + inline(m[2]) + '</h' + n + '>');
    i++;
  } else if (/^---+$/.test(l.trim())) { out.push('<hr>'); i++; }
  else if (l.startsWith('|')) {
    const rows = [];
    while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
    const cells = (r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const head = cells(rows[0]);
    const body = rows.slice(2).map(cells);
    out.push('<table><thead><tr>' + head.map((c) => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>' + body.map((r) => '<tr>' + r.map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>');
  } else if (/^(\d+\.|-) /.test(l)) {
    const ordered = /^\d+\./.test(l);
    const items = [];
    while (i < lines.length && /^(\d+\.|-|\s+-) /.test(lines[i])) {
      if (/^\s+-/.test(lines[i])) items[items.length - 1] += '<br>' + inline(lines[i].trim().replace(/^- /, '• '));
      else items.push(inline(lines[i].replace(/^(\d+\.|-) /, '')));
      i++;
      while (i < lines.length && !lines[i].trim() && /^(\d+\.|-|\s+-) /.test(lines[i + 1] || '')) i++;
    }
    out.push((ordered ? '<ol>' : '<ul>') + items.map((t) => '<li>' + t + '</li>').join('') + (ordered ? '</ol>' : '</ul>'));
  } else if (l.startsWith('> ')) {
    out.push('<blockquote>' + inline(l.slice(2)) + '</blockquote>'); i++;
  } else {
    const p = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4} |\||---|\d+\. |- |> )/.test(lines[i])) p.push(lines[i++]);
    out.push('<p>' + inline(p.join(' ')) + '</p>');
  }
}

const css = `
@page { size: Letter; margin: 0.8in 0.75in; }
body { font: 10.5pt/1.5 -apple-system, "Segoe UI", Inter, Helvetica, Arial, sans-serif; color: #17202a; }
h1 { font-size: 26pt; margin: 0 0 6pt; color: #0b3d91; }
h2 { font-size: 16pt; margin: 22pt 0 6pt; padding-top: 6pt; border-top: 2px solid #d5dbe5; color: #0b3d91; page-break-after: avoid; }
h3 { font-size: 12.5pt; margin: 16pt 0 4pt; page-break-after: avoid; }
p, li { orphans: 3; widows: 3; }
table { border-collapse: collapse; width: 100%; margin: 8pt 0 12pt; font-size: 9.5pt; page-break-inside: avoid; }
th, td { border: 1px solid #cfd6e2; padding: 4pt 6pt; text-align: left; vertical-align: top; }
th { background: #eef2f8; }
code { font: 9pt ui-monospace, Menlo, Consolas, monospace; background: #f1f3f6; padding: 0 2pt; border-radius: 2pt; }
blockquote { margin: 8pt 0; padding: 6pt 10pt; border-left: 3px solid #0b3d91; background: #f4f7fc; }
hr { border: 0; border-top: 1px solid #d5dbe5; margin: 14pt 0; }
a { color: #0b3d91; text-decoration: none; }
ul, ol { padding-left: 18pt; }
li { margin-bottom: 3pt; }
`;
const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>SearchCase: Owner\u2019s guide</title><style>' + css + '</style></head><body>' + out.join('\n') + '</body></html>';

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({
  path: new URL('../docs/DEV-GUIDE.pdf', import.meta.url).pathname,
  format: 'Letter',
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#667">SearchCase owner\u2019s guide &middot; page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
  margin: { top: '0.8in', bottom: '0.8in', left: '0.75in', right: '0.75in' },
});
await browser.close();
console.log('wrote docs/DEV-GUIDE.pdf');
