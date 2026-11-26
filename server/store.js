import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

export const db = new DatabaseSync(config.metaDb);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

const migrations = [
  `CREATE TABLE users (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     username TEXT NOT NULL UNIQUE COLLATE NOCASE,
     email TEXT NOT NULL UNIQUE COLLATE NOCASE,
     full_name TEXT NOT NULL,
     department TEXT,
     attributes TEXT NOT NULL DEFAULT '{}',
     password_hash TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'active',
     must_change_password INTEGER NOT NULL DEFAULT 0,
     failed_attempts INTEGER NOT NULL DEFAULT 0,
     locked_until TEXT,
     token_version INTEGER NOT NULL DEFAULT 0,
     locale TEXT NOT NULL DEFAULT 'fa',
     theme TEXT NOT NULL DEFAULT 'dark',
     last_login_at TEXT,
     password_changed_at TEXT,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE roles (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL UNIQUE,
     description TEXT,
     permissions TEXT NOT NULL DEFAULT '[]',
     is_system INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE user_roles (
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
     PRIMARY KEY (user_id, role_id)
   );
   CREATE TABLE connections (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     type TEXT NOT NULL,
     description TEXT,
     config_enc TEXT NOT NULL,
     read_only INTEGER NOT NULL DEFAULT 1,
     is_system INTEGER NOT NULL DEFAULT 0,
     last_test_status TEXT,
     last_test_at TEXT,
     created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE datasets (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     description TEXT,
     connection_id INTEGER NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
     query TEXT NOT NULL,
     params TEXT NOT NULL DEFAULT '[]',
     columns TEXT NOT NULL DEFAULT '[]',
     rls_filter TEXT,
     cache_ttl INTEGER NOT NULL DEFAULT 60,
     source_pipeline_id INTEGER,
     created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE resource_access (
     resource_type TEXT NOT NULL,
     resource_id INTEGER NOT NULL,
     principal_type TEXT NOT NULL,
     principal_id INTEGER NOT NULL,
     level TEXT NOT NULL DEFAULT 'view',
     PRIMARY KEY (resource_type, resource_id, principal_type, principal_id)
   );
   CREATE TABLE dashboards (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     title TEXT NOT NULL,
     description TEXT,
     category TEXT,
     tags TEXT NOT NULL DEFAULT '[]',
     owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
     status TEXT NOT NULL DEFAULT 'draft',
     visibility TEXT NOT NULL DEFAULT 'private',
     current_version INTEGER,
     refresh_interval INTEGER NOT NULL DEFAULT 0,
     view_count INTEGER NOT NULL DEFAULT 0,
     published_at TEXT,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE dashboard_versions (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
     version INTEGER NOT NULL,
     manifest TEXT NOT NULL,
     entry TEXT NOT NULL DEFAULT 'index.html',
     files TEXT NOT NULL DEFAULT '[]',
     size INTEGER NOT NULL DEFAULT 0,
     warnings TEXT NOT NULL DEFAULT '[]',
     has_thumbnail INTEGER NOT NULL DEFAULT 0,
     notes TEXT,
     uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     UNIQUE (dashboard_id, version)
   );
   CREATE TABLE dashboard_bindings (
     dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
     dataset_key TEXT NOT NULL,
     dataset_id INTEGER NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
     PRIMARY KEY (dashboard_id, dataset_key)
   );
   CREATE TABLE favorites (
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
     PRIMARY KEY (user_id, dashboard_id)
   );
   CREATE TABLE files (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     stored_name TEXT NOT NULL,
     kind TEXT NOT NULL,
     size INTEGER NOT NULL,
     uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE pipelines (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     description TEXT,
     definition TEXT NOT NULL,
     schedule TEXT,
     enabled INTEGER NOT NULL DEFAULT 1,
     depends_on TEXT NOT NULL DEFAULT '[]',
     retries INTEGER NOT NULL DEFAULT 0,
     state TEXT NOT NULL DEFAULT '{}',
     last_status TEXT,
     last_run_at TEXT,
     created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE pipeline_runs (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     pipeline_id INTEGER NOT NULL REFERENCES pipelines(id) ON DELETE CASCADE,
     status TEXT NOT NULL,
     trigger TEXT NOT NULL,
     attempt INTEGER NOT NULL DEFAULT 1,
     rows_extracted INTEGER,
     rows_loaded INTEGER,
     step_stats TEXT NOT NULL DEFAULT '[]',
     log TEXT NOT NULL DEFAULT '',
     error TEXT,
     triggered_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
     started_at TEXT NOT NULL DEFAULT (datetime('now')),
     finished_at TEXT
   );
   CREATE INDEX idx_runs_pipeline ON pipeline_runs(pipeline_id, id DESC);
   CREATE TABLE notifications (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
     level TEXT NOT NULL DEFAULT 'info',
     title TEXT NOT NULL,
     body TEXT,
     link TEXT,
     read_at TEXT,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE audit_log (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id INTEGER,
     username TEXT,
     action TEXT NOT NULL,
     target_type TEXT,
     target_id TEXT,
     details TEXT,
     ip TEXT,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX idx_audit_created ON audit_log(id DESC);
   CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  // 2: monitoring & troubleshooting
  `CREATE TABLE run_events (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     run_id INTEGER NOT NULL REFERENCES pipeline_runs(id) ON DELETE CASCADE,
     pipeline_id INTEGER NOT NULL,
     ts TEXT NOT NULL,
     level TEXT NOT NULL,
     stage TEXT NOT NULL,
     step INTEGER,
     message TEXT NOT NULL,
     data TEXT
   );
   CREATE INDEX idx_run_events_run ON run_events(run_id, id);
   ALTER TABLE pipeline_runs ADD COLUMN definition TEXT;
   ALTER TABLE pipeline_runs ADD COLUMN duration_ms INTEGER;
   ALTER TABLE pipeline_runs ADD COLUMN error_stage TEXT;
   ALTER TABLE pipeline_runs ADD COLUMN error_step INTEGER;
   CREATE TABLE query_log (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     request_id TEXT,
     connection_id INTEGER,
     dataset_id INTEGER,
     dashboard_id INTEGER,
     dataset_key TEXT,
     pipeline_id INTEGER,
     run_id INTEGER,
     user_id INTEGER,
     username TEXT,
     source TEXT NOT NULL,
     status TEXT NOT NULL,
     duration_ms INTEGER,
     rows INTEGER,
     truncated INTEGER NOT NULL DEFAULT 0,
     error TEXT,
     sql_text TEXT,
     params TEXT
   );
   CREATE INDEX idx_query_log_ts ON query_log(id DESC);
   CREATE INDEX idx_query_log_conn ON query_log(connection_id, id DESC);
   CREATE INDEX idx_query_log_dash ON query_log(dashboard_id, id DESC);
   CREATE INDEX idx_query_log_req ON query_log(request_id);
   CREATE TABLE error_log (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     kind TEXT NOT NULL,
     request_id TEXT,
     method TEXT,
     path TEXT,
     status INTEGER,
     user_id INTEGER,
     username TEXT,
     ip TEXT,
     dashboard_id INTEGER,
     message TEXT NOT NULL,
     stack TEXT,
     details TEXT
   );
   CREATE INDEX idx_error_log_ts ON error_log(id DESC);
   CREATE INDEX idx_error_log_req ON error_log(request_id);
   CREATE TABLE health_checks (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     connection_id INTEGER NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
     ok INTEGER NOT NULL,
     latency_ms INTEGER,
     version TEXT,
     error TEXT,
     trigger TEXT NOT NULL DEFAULT 'schedule'
   );
   CREATE INDEX idx_health_conn ON health_checks(connection_id, id DESC);`,
  // 3: data engineers can use monitoring by default
  `UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'monitoring.view')
     WHERE name = 'مهندس داده' AND is_system = 1 AND permissions NOT LIKE '%monitoring.view%';`,
  // 4: new product tagline (only if the admin never customised it)
  `UPDATE settings SET value = '"سامانه هوشمند داشبورد"' WHERE key = 'orgName' AND value = '"سامانه داشبورد سازمانی"';`,
  // 5: product renamed to «داده‌نما — رصد هوشمند داده»
  `UPDATE settings SET value = '"رصد هوشمند داده"' WHERE key = 'orgName' AND value IN ('"سامانه داشبورد سازمانی"', '"سامانه هوشمند داشبورد"');`,
  // 6: remember whether a user picked a theme, so the admin's default theme applies to everyone else
  `ALTER TABLE users ADD COLUMN theme_chosen INTEGER NOT NULL DEFAULT 0;`,
  // 7: dashboard studio (AI-assisted building) and the publish-review workflow
  `ALTER TABLE dashboards ADD COLUMN origin TEXT NOT NULL DEFAULT 'upload';
   ALTER TABLE dashboards ADD COLUMN studio TEXT;
   ALTER TABLE dashboards ADD COLUMN review_state TEXT;
   ALTER TABLE dashboards ADD COLUMN published_version INTEGER;
   ALTER TABLE dashboards ADD COLUMN review_note TEXT;
   ALTER TABLE dashboards ADD COLUMN submitted_at TEXT;
   ALTER TABLE dashboards ADD COLUMN submitted_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
   ALTER TABLE dashboards ADD COLUMN reviewed_at TEXT;
   ALTER TABLE dashboards ADD COLUMN reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
   CREATE TABLE studio_prompts (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
     user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
     kind TEXT NOT NULL,
     prompt TEXT,
     provider TEXT,
     note TEXT,
     version INTEGER,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX idx_studio_prompts ON studio_prompts(dashboard_id, id);
   UPDATE roles SET permissions = json_insert(json_insert(permissions, '$[#]', 'studio.use'), '$[#]', 'dashboards.approve') WHERE is_system = 2;
   UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'studio.use') WHERE name = 'سازنده داشبورد' AND is_system = 1 AND permissions NOT LIKE '%studio.use%';`,
  // 8: organisational groups (up to three levels): users belong to one, dashboards are filed in them
  `CREATE TABLE groups (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     parent_id INTEGER REFERENCES groups(id),
     name TEXT NOT NULL,
     description TEXT,
     is_public INTEGER NOT NULL DEFAULT 0,
     sort_order INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX idx_groups_parent ON groups(parent_id);
   ALTER TABLE users ADD COLUMN group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL;
   ALTER TABLE dashboards ADD COLUMN group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL;
   UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'groups.manage') WHERE is_system = 2 AND permissions NOT LIKE '%groups.manage%';`,
  // 9: comments on dashboards (moderated by the section's data stewards) and feedback to the data team
  `CREATE TABLE dashboard_comments (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
     parent_id INTEGER REFERENCES dashboard_comments(id) ON DELETE CASCADE,
     user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
     kind TEXT NOT NULL,                -- comment | feedback | insight | reply
     category TEXT,                     -- feedback: suggestion | data_issue | change_request | question
     body TEXT NOT NULL,
     status TEXT NOT NULL,              -- comment: pending | approved | rejected ; feedback: open | in_progress | done | declined
     title TEXT,                        -- insight headline
     pinned INTEGER NOT NULL DEFAULT 0, -- insight shown as a banner on the dashboard
     review_note TEXT,
     reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
     reviewed_at TEXT,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX idx_comments_dash ON dashboard_comments(dashboard_id, kind, status);
   UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'feedback.manage') WHERE (is_system = 2 OR name = 'مهندس داده') AND permissions NOT LIKE '%feedback.manage%';
   UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'news.manage') WHERE is_system = 2 AND permissions NOT LIKE '%news.manage%';`,
  // 10: per-user read state for broadcast notifications; announcements (news feed on the login page)
  `CREATE TABLE notification_reads (
     notification_id INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     PRIMARY KEY (notification_id, user_id)
   );
   CREATE TABLE announcements (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     kind TEXT NOT NULL DEFAULT 'news',     -- news | update | maintenance
     title TEXT NOT NULL,
     body TEXT,
     show_on_login INTEGER NOT NULL DEFAULT 1,
     created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
     published_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX idx_notifications_user ON notifications(user_id, id DESC);`,
  // 11: formal address — salutation (mr | ms | '') and family name, used in greetings
  `ALTER TABLE users ADD COLUMN salutation TEXT NOT NULL DEFAULT '';
   ALTER TABLE users ADD COLUMN last_name TEXT NOT NULL DEFAULT '';`,
];

export function migrate() {
  db.exec('CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY)');
  const current = db.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM _migrations').get().v;
  for (let i = current; i < migrations.length; i++) {
    db.exec('BEGIN');
    try {
      db.exec(migrations[i]);
      db.prepare('INSERT INTO _migrations (version) VALUES (?)').run(i + 1);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
}

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const one = (sql, ...p) => db.prepare(sql).get(...p);
export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);

const DEFAULT_SETTINGS = {
  appName: 'داده‌نما',
  timezone: '', // '' = the server's own timezone
  orgName: 'رصد هوشمند داده',
  // branding (Settings → نام و برند سامانه)
  loginTitle: 'از داده تا داشبورد، با هوش مصنوعی',
  loginText: 'داده‌های واحد خود را با کمک هوش مصنوعی به داشبوردهای تحلیلی تبدیل کنید و آن‌ها را با دسترسی کنترل‌شده در اختیار همکاران خود قرار دهید.',
  supportText: '',
  loginPortalLabel: 'درگاه ورود سازمانی',
  loginHeadline: 'داده‌ها در گردش‌اند.',
  loginSubheadline: 'از منابع پراکنده، تا یک تصویر روشن و یکپارچه',
  loginPulseLabel: 'نبض داده',
  loginFooter: 'تصمیم روشن، بر پایه داده',
  loginNews: true,            // news feed beside the login form
  loginNewDashboards: true,   // include dashboards newly published in public sections
  accent: 'dadehnama',
  accentButtons: true,
  defaultTheme: 'light',
  logo: null,
  // AI service for the dashboard studio (Settings → هوش مصنوعی)
  aiProvider: 'template',
  aiBaseUrl: '',
  aiModel: '',
  aiApiKey: null,
  aiSendSamples: false,
  aiInstructions: '',
  aiTimeoutSec: 120,
  logRetentionDays: 30,
  healthCheckMinutes: 5,
  slowQueryMs: 3000,
  sessionHours: 12,
  passwordMinLength: 8,
  lockoutThreshold: 5,
  lockoutMinutes: 15,
  defaultLocale: 'fa',
};

export function getSettings() {
  const rows = all('SELECT key, value FROM settings');
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = JSON.parse(r.value);
  return s;
}

export function setSettings(patch) {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(patch)) if (k in DEFAULT_SETTINGS) stmt.run(k, JSON.stringify(v));
}
