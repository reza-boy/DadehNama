import fs from 'node:fs';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { config } from '../config.js';
import { getSettings } from '../store.js';

/**
 * «بسته هوش مصنوعی سازندگان»: everything a team hands to its own AI assistant so the
 * dashboard it writes follows this platform's standard. Each coding assistant reads its
 * own instruction file automatically (CLAUDE.md, AGENTS.md, .cursorrules, Copilot);
 * chat assistants get one combined file to upload.
 */
const read = (...p) => fs.readFileSync(path.join(config.root, ...p), 'utf8');
const nm = (...p) => path.join(config.root, 'node_modules', ...p);

function promptBlock() {
  return read('docs', 'builder', 'ai-prompt.md').split('```text')[1].split('```')[0].trim();
}

function walk(dir, prefix, out, filter = () => true) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, `${prefix}${f.name}/`, out, filter);
    else if (filter(f.name)) out[`${prefix}${f.name}`] = new Uint8Array(fs.readFileSync(p));
  }
}

const MANIFEST_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Dashboard manifest',
  type: 'object',
  required: ['name', 'datasets'],
  properties: {
    name: { type: 'string', description: 'Persian title' },
    description: { type: 'string' },
    version: { type: 'string' },
    author: { type: 'string' },
    refreshInterval: { type: 'integer', minimum: 0, description: 'seconds; 0 = off (minimum effective 30)' },
    filters: {
      type: 'array',
      items: {
        type: 'object', required: ['key', 'type', 'label'],
        properties: {
          key: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,63}$' },
          type: { enum: ['select', 'multiselect', 'text', 'number', 'date', 'daterange', 'jalali_year', 'jalali_quarter', 'jalali_month'] },
          label: { type: 'string' },
          default: {},
          options: { type: 'array', items: { type: 'object', properties: { value: {}, label: { type: 'string' } } } },
          optionsFrom: { type: 'object', required: ['dataset'], properties: { dataset: { type: 'string' }, value: { type: 'string' }, label: { type: 'string' } } },
        },
      },
    },
    datasets: {
      type: 'array', minItems: 1,
      items: {
        type: 'object', required: ['key', 'columns'],
        properties: {
          key: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,63}$' },
          label: { type: 'string' },
          description: { type: 'string' },
          columns: { type: 'array', items: { type: 'string', pattern: '^[a-z][a-z0-9_]*$' } },
          params: { type: 'array', items: { type: 'string' } },
          sample: { type: 'array', maxItems: 200, items: { type: 'object' } },
        },
      },
    },
  },
};

const PREVIEW = `#!/usr/bin/env node
// Local preview with sample data (mock mode). Needs only Node.js 18+:  node preview.mjs [folder]
// Serves the dashboard folder and maps /vendor/* to the bundled SDK, ECharts and Vazirmatn font,
// exactly like the platform does. Open the printed address in your browser.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.argv[2] || path.join(here, 'example'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff' };
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const base = p.startsWith('/vendor/') ? here : root;
  const file = path.join(base, path.normalize(p).replace(/^([/\\\\])+/, ''));
  if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(Number(process.env.PORT) || 5180, '127.0.0.1', function () {
  console.log('Dashboard preview: http://127.0.0.1:' + this.address().port + '/   (folder: ' + root + ')');
});
`;

export function aiPackZip() {
  const s = getSettings();
  const app = s.appName || 'داده‌نما';
  const rules = promptBlock();
  const docs = ['guide', 'manifest', 'sdk', 'checklist'].map((n) => read('docs', 'builder', `${n}.md`)).join('\n\n---\n\n');
  const example = read('sdk', 'examples', 'sales-dashboard', 'index.html');
  const agentFile = (tool) => `# Dashboard standard for ${app} (${tool})

You are writing a dashboard for the "${app}" enterprise dashboard platform (technical name: Prism).
These rules are mandatory. The full Persian standard is in STANDARD-FA.md, the manifest JSON Schema in
manifest.schema.json, and a complete working example in example/index.html — read them before writing code.
To preview locally with sample data run:  node preview.mjs path/to/your-dashboard-folder

${rules}

ORGANISATION COLOUR
- The platform passes the organisation accent colour: use var(--prism-accent) in CSS or Prism.accent() in JS
  for the main highlight (e.g. the primary series), with a fallback colour for mock mode.

BEFORE YOU FINISH
- Validate the manifest against manifest.schema.json.
- Walk through the checklist at the end of STANDARD-FA.md.
- Print the list of datasets (key, columns, params) for the data team.
`;
  const combined = `# بسته استاندارد ساخت داشبورد برای ${app}

> این فایل را **کامل** به دستیار هوش مصنوعی خود (ChatGPT، Claude، Gemini، …) بدهید یا در ابتدای گفت‌وگو بچسبانید، سپس داشبوردی را که می‌خواهید توصیف کنید.

## بخش ۱ — دستورالعمل برای هوش مصنوعی (انگلیسی، عیناً)

\`\`\`text
${agentFile('chat').replace(/```/g, "'''")}
\`\`\`

## بخش ۲ — استاندارد کامل (فارسی)

${docs}

## بخش ۳ — نمونه کامل یک داشبورد مطابق استاندارد

\`\`\`html
${example}
\`\`\`
`;
  const readme = `# بسته هوش مصنوعی سازندگان داشبورد — ${app}

این بسته را به هوش مصنوعی‌ای که با آن داشبورد می‌سازید بدهید تا خروجی **دقیقاً مطابق استاندارد سامانه** باشد و بدون اصلاح آپلود شود.

## کدام فایل برای کدام ابزار؟

| ابزار | چه کنید |
|---|---|
| ChatGPT، Claude.ai، Gemini و سایر چت‌ها | فایل \`AI-INSTRUCTIONS.md\` را آپلود کنید (یا متنش را در ابتدای گفت‌وگو بچسبانید). |
| Claude Code | پوشه را در پروژه بگذارید؛ \`CLAUDE.md\` خودکار خوانده می‌شود. |
| Cursor | فایل \`.cursorrules\` خودکار خوانده می‌شود. |
| GitHub Copilot | فایل \`.github/copilot-instructions.md\` خودکار خوانده می‌شود. |
| Codex و سایر عامل‌ها | فایل \`AGENTS.md\` خودکار خوانده می‌شود. |

## محتوای بسته

- \`STANDARD-FA.md\` — استاندارد کامل به فارسی (راهنما، Manifest، SDK، چک‌لیست)
- \`manifest.schema.json\` — اسکیمای JSON برای بررسی خودکار Manifest
- \`example/index.html\` — داشبورد نمونه کامل
- \`vendor/\` — SDK، ECharts و فونت وزیرمتن برای پیش‌نمایش محلی
- \`preview.mjs\` — پیش‌نمایش محلی با داده نمونه (فقط Node.js لازم است)

## پیش‌نمایش محلی

\`\`\`bash
node preview.mjs example
\`\`\`

سپس آدرس چاپ‌شده را در مرورگر باز کنید. برای داشبورد خودتان مسیر پوشه آن را بدهید. SDK در این حالت داده \`sample\` داخل Manifest را نمایش می‌دهد.

## روند کار

1. داشبورد را با هوش مصنوعی بسازید و با \`preview.mjs\` امتحان کنید.
2. چک‌لیست انتهای \`STANDARD-FA.md\` را مرور کنید.
3. در سامانه: داشبوردها ← «آپلود داشبورد». سپس هر دیتاست Manifest را به دیتاست واقعی وصل کنید.
4. فهرست دیتاست‌هایی که هوش مصنوعی در پایان اعلام کرد را برای تیم داده بفرستید.

> اگر به «استودیو داشبورد» دسترسی دارید، می‌توانید داشبورد را مستقیم داخل سامانه هم بسازید.
`;
  const files = {
    'README.md': strToU8(readme),
    'AI-INSTRUCTIONS.md': strToU8(combined),
    'CLAUDE.md': strToU8(agentFile('Claude Code')),
    'AGENTS.md': strToU8(agentFile('coding agents')),
    '.cursorrules': strToU8(agentFile('Cursor')),
    '.github/copilot-instructions.md': strToU8(agentFile('GitHub Copilot')),
    'STANDARD-FA.md': strToU8(docs),
    'manifest.schema.json': strToU8(JSON.stringify(MANIFEST_SCHEMA, null, 2)),
    'preview.mjs': strToU8(PREVIEW),
    'vendor/prism-sdk.js': new Uint8Array(fs.readFileSync(path.join(config.root, 'sdk', 'prism-sdk.js'))),
    'vendor/echarts.min.js': new Uint8Array(fs.readFileSync(nm('echarts', 'dist', 'echarts.min.js'))),
  };
  walk(path.join(config.root, 'sdk', 'examples', 'sales-dashboard'), 'example/', files);
  const weights = ['300', '400', '500', '600', '700'];
  const css = weights.map((w) => fs.readFileSync(nm('@fontsource', 'vazirmatn', `${w}.css`), 'utf8')).join('\n')
    .replace(/url\(\.\/files\//g, 'url(/vendor/fonts/vazirmatn/files/');
  files['vendor/fonts/vazirmatn.css'] = strToU8(css);
  walk(nm('@fontsource', 'vazirmatn', 'files'), 'vendor/fonts/vazirmatn/files/', files,
    (n) => weights.some((w) => n.includes(`-${w}-normal`)) && /(arabic|latin)-/.test(n));
  return Buffer.from(zipSync(files, { level: 6 }));
}

