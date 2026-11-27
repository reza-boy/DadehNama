export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
export const badRequest = (m, d) => new HttpError(400, m, d);
export const forbidden = (m = 'دسترسی به این بخش ندارید') => new HttpError(403, m);
export const notFound = (m = 'یافت نشد') => new HttpError(404, m);

export function parseJSON(value, fallback) {
  if (value == null || value === '') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

/**
 * TRUST_PROXY from the environment → Express "trust proxy" value.
 * Empty / false / 0 / off / no → undefined (leave Express default); true / on / yes → true;
 * an integer → hop count; anything else (IP list, subnet, "loopback") is passed through.
 */
export function parseTrustProxy(raw) {
  const v = String(raw ?? '').trim();
  if (!v || /^(false|0|off|no)$/i.test(v)) return undefined;
  if (/^(true|on|yes)$/i.test(v)) return true;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}
