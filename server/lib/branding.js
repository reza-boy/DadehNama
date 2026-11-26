import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { getSettings } from '../store.js';

/** Colour palettes offered in Settings; the panel holds the actual colours (web/src/lib/branding.ts). */
export const ACCENTS = ['dadehnama', 'amber', 'turquoise', 'lapis', 'emerald', 'pomegranate', 'violet', 'saffron', 'rose'];
export const LOGO_MAX_BYTES = 512 * 1024;
const dir = path.join(config.dataDir, 'branding');
export const LOGO_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' };

/** Identify a logo by its bytes, never by the client's file name or MIME type. */
export function sniffLogo(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  const head = buf.subarray(0, 2048).toString('utf8').replace(/^\uFEFF/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'svg';
  return null;
}

export function saveLogo(buf, ext) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (f.startsWith('logo.')) fs.rmSync(path.join(dir, f));
  fs.writeFileSync(path.join(dir, `logo.${ext}`), buf);
  return { ext, v: Date.now() };
}

export function removeLogo() {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) if (f.startsWith('logo.')) fs.rmSync(path.join(dir, f));
}

export function logoFile() {
  const logo = getSettings().logo;
  if (!logo?.ext || !LOGO_TYPES[logo.ext]) return null;
  const file = path.join(dir, `logo.${logo.ext}`);
  return fs.existsSync(file) ? { file, type: LOGO_TYPES[logo.ext] } : null;
}

/** Everything the login page and panel need to render the brand (public, no secrets). */
export function publicBranding(s = getSettings()) {
  return {
    appName: s.appName, orgName: s.orgName, loginTitle: s.loginTitle, loginText: s.loginText, supportText: s.supportText,
    loginPortalLabel: s.loginPortalLabel, loginHeadline: s.loginHeadline, loginSubheadline: s.loginSubheadline, loginPulseLabel: s.loginPulseLabel, loginFooter: s.loginFooter,
    accent: ACCENTS.includes(s.accent) ? s.accent : 'dadehnama', accentButtons: !!s.accentButtons,
    defaultTheme: s.defaultTheme === 'light' ? 'light' : 'dark',
    loginNews: s.loginNews !== false,
    logoUrl: s.logo?.v ? `/api/auth/logo?v=${s.logo.v}` : null,
  };
}
