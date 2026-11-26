import { all, one, run, getSettings } from '../store.js';
import { decrypt } from './crypto.js';
import { testConnection } from '../connectors/index.js';

/** Run one health check for a connection and record it (history + last status on the connection). */
export async function checkConnection(conn, trigger = 'schedule') {
  const r = await testConnection(conn.type, decrypt(conn.config_enc));
  run('INSERT INTO health_checks (connection_id, ok, latency_ms, version, error, trigger) VALUES (?, ?, ?, ?, ?, ?)',
    conn.id, r.ok ? 1 : 0, r.durationMs ?? null, r.ok ? String(r.version || '').slice(0, 200) : null, r.ok ? null : String(r.error).slice(0, 1000), trigger);
  run("UPDATE connections SET last_test_status = ?, last_test_at = datetime('now') WHERE id = ?", r.ok ? 'ok' : 'error', conn.id);
  return r;
}

let timer = null;
let busy = false;

/** Periodically check every connection (interval from settings.healthCheckMinutes; 0 disables). */
export function startHealthChecks() {
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      for (const c of all('SELECT * FROM connections')) {
        try { await checkConnection(c, 'schedule'); } catch (e) { console.error('[prism] health check failed', c.id, e.message); }
      }
    } finally {
      busy = false;
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    const minutes = Number(getSettings().healthCheckMinutes);
    if (!minutes) { timer = setTimeout(schedule, 60000); timer.unref(); return; }
    timer = setTimeout(async () => { await tick(); schedule(); }, minutes * 60000);
    timer.unref();
  };
  setTimeout(tick, 5000).unref(); // first round shortly after start
  schedule();
}

export const lastHealth = (connectionId) => one('SELECT * FROM health_checks WHERE connection_id = ? ORDER BY id DESC LIMIT 1', connectionId);
