import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSettings } from '../store.js';
import { decrypt } from '../lib/crypto.js';
import { badRequest } from '../lib/http.js';
import { templateDashboard } from './template.js';

/**
 * AI provider layer for the dashboard studio.
 *  - 'template': built-in generator, no external service (default; works offline).
 *  - 'openai_compatible': any Chat Completions API (OpenAI, Azure OpenAI, a local
 *    vLLM / Ollama / LiteLLM gateway, …) configured by the admin in Settings.
 * Adding another provider = one more entry in PROVIDERS.
 */
export const AI_PROVIDERS = ['template', 'openai_compatible'];
const here = path.dirname(fileURLToPath(import.meta.url));
const GUIDE = path.resolve(here, '../../docs/builder/ai-prompt.md');

export function aiStatus(s = getSettings()) {
  const provider = AI_PROVIDERS.includes(s.aiProvider) ? s.aiProvider : 'template';
  const ready = provider === 'template' || !!(s.aiBaseUrl && s.aiModel && s.aiApiKey);
  return { provider, ready, model: provider === 'template' ? null : s.aiModel || null, sendSamples: !!s.aiSendSamples };
}

/** What the model is told about each dataset: key, name, columns, params, and (only if allowed) a few sample rows. */
function describeDatasets(datasets, withSamples) {
  return datasets.map((d) => ({
    key: d.key, name: d.name, description: d.description || undefined,
    columns: (d.columns || []).map((c) => ({ name: c.name, type: c.type || undefined })),
    params: (d.params || []).map((p) => ({ name: p.name, type: p.type, label: p.label })),
    rowCount: d.rowCount,
    sample: withSamples ? (d.sample || []).slice(0, 5) : undefined,
  }));
}

function extractHtml(text) {
  const fenced = text.match(/```(?:html)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.search(/<!doctype html|<html[\s>]/i);
  if (start < 0) throw badRequest('پاسخ هوش مصنوعی شامل یک فایل HTML کامل نبود؛ درخواست را دقیق‌تر بنویسید و دوباره تلاش کنید.');
  return body.slice(start);
}

async function openAiCompatible(s, { title, prompt, datasets, currentHtml }) {
  const guide = fs.existsSync(GUIDE) ? fs.readFileSync(GUIDE, 'utf8') : '';
  const system = [
    'You build dashboards for an enterprise dashboard platform. Reply with ONE complete index.html file only (no explanations).',
    'Follow this platform standard exactly:', guide,
    `Use EXACTLY these dataset keys in the manifest and in Prism.data(): ${datasets.map((d) => d.key).join(', ')}.`,
    'All UI text must be Persian (fa, RTL). Never call fetch/XHR or load anything from the internet; use /vendor/ assets only.',
    s.aiInstructions ? `Organisation instructions: ${s.aiInstructions}` : '',
  ].filter(Boolean).join('\n\n');
  const user = [
    `Dashboard title: ${title}`,
    `Datasets (JSON): ${JSON.stringify(describeDatasets(datasets, s.aiSendSamples))}`,
    currentHtml ? `Current index.html to modify:\n${currentHtml}` : 'Create a new dashboard.',
    `Request from the user: ${prompt || 'یک داشبورد مدیریتی تمیز و خوانا با شاخص‌ها و نمودارهای مناسب بساز.'}`,
  ].join('\n\n');
  const { apiKey } = decrypt(s.aiApiKey);
  const url = `${String(s.aiBaseUrl).replace(/\/+$/, '')}/chat/completions`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), (s.aiTimeoutSec || 120) * 1000);
  let r;
  try {
    r = await fetch(url, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: s.aiModel, temperature: 0.2, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    });
  } catch (e) {
    throw badRequest(e.name === 'AbortError' ? 'سرویس هوش مصنوعی در زمان مقرر پاسخ نداد' : `اتصال به سرویس هوش مصنوعی ممکن نشد: ${e.message}`);
  } finally { clearTimeout(timer); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw badRequest(`سرویس هوش مصنوعی خطا داد (${r.status}): ${j?.error?.message || 'پاسخ نامعتبر'}`);
  const text = j?.choices?.[0]?.message?.content;
  if (!text) throw badRequest('سرویس هوش مصنوعی پاسخ خالی برگرداند');
  return { html: extractHtml(String(text)), usage: j.usage || null };
}

/** Generate (or revise) a dashboard. Returns { html, provider, note }. */
export async function generateDashboard(input) {
  const s = getSettings();
  const st = aiStatus(s);
  if (st.provider === 'openai_compatible') {
    if (!st.ready) throw badRequest('سرویس هوش مصنوعی کامل تنظیم نشده است؛ مدیر سامانه باید آدرس، مدل و کلید را در تنظیمات وارد کند.');
    const r = await openAiCompatible(s, input);
    return { html: r.html, provider: st.provider, note: `ساخته‌شده با ${s.aiModel}`, usage: r.usage };
  }
  return {
    html: templateDashboard(input),
    provider: 'template',
    note: input.prompt ? 'هوش مصنوعی هنوز به سامانه وصل نشده؛ قالب پایه از روی داده‌های انتخابی ساخته شد. درخواست شما ذخیره شد.' : 'قالب پایه از روی داده‌های انتخابی ساخته شد',
  };
}
