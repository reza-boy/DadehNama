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
