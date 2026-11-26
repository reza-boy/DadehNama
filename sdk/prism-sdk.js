/*!
 * Prism Dashboard SDK v1
 * Load with: <script src="/vendor/prism-sdk.js"></script>
 *
 * Inside the platform the dashboard runs in an isolated sandbox and talks to the
 * platform only through this SDK (window.postMessage). Opened directly from disk
 * (or anywhere outside the platform) the SDK switches to MOCK mode and serves the
 * `sample` rows declared in the dashboard manifest, so dashboards can be built and
 * tested offline / with an AI assistant.
 */
(function (global) {
  'use strict';
  var VERSION = '1.0.0';
  var inPlatform = global.parent && global.parent !== global;
  var pending = {};
  var seq = 0;
  var listeners = { filters: [], refresh: [], theme: [] };
  var context = null;
  var readyResolve;
  var readyPromise = new Promise(function (r) { readyResolve = r; });

  function readManifest() {
    if (global.PRISM_MANIFEST) return global.PRISM_MANIFEST;
    var el = document.querySelector('script[type="application/prism-manifest"]');
    if (!el) return { datasets: [], filters: [] };
    try { return JSON.parse(el.textContent); } catch (e) { console.error('[Prism] invalid manifest', e); return { datasets: [], filters: [] }; }
  }

  function defaults(manifest) {
    var v = {};
    (manifest.filters || []).forEach(function (f) { if (f.default !== undefined) v[f.key] = f.default; });
    return v;
  }

  function emit(type, payload) {
    listeners[type].forEach(function (cb) { try { cb(payload); } catch (e) { console.error('[Prism]', e); } });
  }

  function send(type, payload) {
    global.parent.postMessage({ prism: 1, type: type, payload: payload }, '*');
  }

  function request(method, args) {
    if (!inPlatform) return Promise.reject(new Error('not in platform'));
    return new Promise(function (resolve, reject) {
      var id = ++seq;
      pending[id] = { resolve: resolve, reject: reject };
      global.parent.postMessage({ prism: 1, type: 'request', id: id, method: method, args: args }, '*');
      setTimeout(function () {
        if (pending[id]) { delete pending[id]; reject(new Error('Prism: request timed out')); }
      }, 120000);
    });
  }

  if (inPlatform) {
    global.addEventListener('message', function (ev) {
      if (ev.source !== global.parent) return;
      var m = ev.data;
      if (!m || m.prism !== 1) return;
      if (m.type === 'response' && pending[m.id]) {
        var p = pending[m.id];
        delete pending[m.id];
        if (m.ok) p.resolve(m.result); else p.reject(new Error(m.error || 'Prism error'));
      } else if (m.type === 'init') {
        context = m.payload;
        applyTheme(context.theme);
        applyAccent(context.accent);
        readyResolve(context);
      } else if (m.type === 'filters') {
        if (context) context.filters = m.payload;
        emit('filters', m.payload);
      } else if (m.type === 'refresh') {
        emit('refresh');
      } else if (m.type === 'accent') {
        if (context) context.accent = m.payload;
        applyAccent(m.payload);
        emit('theme', context && context.theme);
      } else if (m.type === 'theme') {
        if (context) context.theme = m.payload;
        applyTheme(m.payload);
        emit('theme', m.payload);
      }
    });
    // Report JavaScript errors to the platform so admins can trace broken dashboards (max 20 per page load).
    var reported = 0;
    var reportError = function (payload) {
      if (reported >= 20) return;
      reported += 1;
      try { send('clientError', payload); } catch (e) { /* ignore */ }
    };
    global.addEventListener('error', function (ev) {
      var t = ev.target;
      if (t && t !== global && (t.src || t.href)) {
        reportError({ type: 'resource', message: 'بارگذاری فایل ناموفق بود: ' + (t.src || t.href), source: t.src || t.href });
        return;
      }
      reportError({ type: 'error', message: ev.message || String(ev.error), source: ev.filename, line: ev.lineno, column: ev.colno, stack: ev.error && ev.error.stack });
    }, true);
    global.addEventListener('unhandledrejection', function (ev) {
      var r = ev.reason;
      reportError({ type: 'unhandledrejection', message: (r && r.message) || String(r), stack: r && r.stack });
    });
    var announce = function () { send('ready', { sdk: VERSION }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', announce); else announce();
  } else {
    var boot = function () {
      var manifest = readManifest();
      context = {
        mock: true,
        user: { username: 'demo', fullName: 'کاربر نمونه', department: null },
        theme: (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light',
        locale: 'fa',
        filters: defaults(manifest),
        manifest: manifest,
        dashboard: { id: 0, title: manifest.name || 'Mock', version: 0 },
      };
      applyTheme(context.theme);
      console.info('[Prism] MOCK mode: serving manifest sample data. Upload the dashboard to the platform to use live data.');
      readyResolve(context);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  }

  /** The organisation's accent colour (hex) as --prism-accent, so dashboards can match the platform. */
  function applyAccent(color) {
    if (color && /^#[0-9a-f]{6}$/i.test(color) && document.documentElement) document.documentElement.style.setProperty('--prism-accent', color);
  }

  function applyTheme(theme) {
    if (document.documentElement) document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
  }

  function mockQuery(key) {
    var ds = (context.manifest.datasets || []).filter(function (d) { return d.key === key; })[0];
    if (!ds) return Promise.reject(new Error('Prism: dataset "' + key + '" is not declared in the manifest'));
    var rows = (global.PRISM_MOCK && global.PRISM_MOCK[key]) || ds.sample || [];
    var columns = (ds.columns || []).map(function (c) { return typeof c === 'string' ? { name: c } : c; });
    return Promise.resolve({ columns: columns, rows: rows, rowCount: rows.length, cached: false, mock: true });
  }

  // ---------- Persian formatting helpers ----------
  var FA = '۰۱۲۳۴۵۶۷۸۹';
  function faDigits(s) { return String(s).replace(/\d/g, function (d) { return FA[d]; }); }
  function number(n, digits) {
    if (n === null || n === undefined || n === '' || isNaN(Number(n))) return '—';
    return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: digits == null ? 2 : digits }).format(Number(n));
  }
  var format = {
    digits: faDigits,
    number: number,
    compact: function (n) {
      var v = Math.abs(Number(n));
      if (isNaN(v)) return '—';
      if (v >= 1e9) return number(n / 1e9, 1) + ' میلیارد';
      if (v >= 1e6) return number(n / 1e6, 1) + ' میلیون';
      if (v >= 1e3) return number(n / 1e3, 1) + ' هزار';
      return number(n);
    },
    toman: function (n) { return number(n, 0) + ' تومان'; },
    percent: function (n, digits) { return number(Number(n), digits == null ? 1 : digits) + '٪'; },
    date: function (d, opts) {
      if (!d) return '—';
      var dt = d instanceof Date ? d : new Date(d);
      if (isNaN(dt.getTime())) return String(d);
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', opts || { year: 'numeric', month: '2-digit', day: '2-digit' }).format(dt);
    },
    month: function (d) { return format.date(d, { year: 'numeric', month: 'long' }); },
  };

  var Prism = {
    version: VERSION,
    get isMock() { return !inPlatform; },
    /** Resolves with { user, theme, locale, filters, manifest, dashboard } */
    ready: function () { return readyPromise; },
    /** Full result: { columns, rows, rowCount, cached } */
    query: function (key, params) {
      return readyPromise.then(function () {
        var merged = Object.assign({}, context.filters || {}, params || {});
        return inPlatform ? request('data', { key: key, params: merged }) : mockQuery(key);
      });
    },
    /** Rows only. */
    data: function (key, params) { return Prism.query(key, params).then(function (r) { return r.rows; }); },
    filters: function () { return Object.assign({}, (context && context.filters) || {}); },
    onFilterChange: function (cb) { listeners.filters.push(cb); },
    /** Change a platform filter from inside the dashboard (e.g. click-to-filter). */
    setFilter: function (key, value) {
      if (!context) return;
      context.filters = Object.assign({}, context.filters, (function () { var o = {}; o[key] = value; return o; })());
      if (inPlatform) send('setFilter', { key: key, value: value }); else emit('filters', context.filters);
    },
    onRefresh: function (cb) { listeners.refresh.push(cb); },
    onThemeChange: function (cb) { listeners.theme.push(cb); },
    user: function () { return context && context.user; },
    theme: function () { return context && context.theme; },
    /** Organisation accent colour (hex, e.g. '#2DD4BF'), or null in mock mode. */
    accent: function () { return (context && context.accent) || null; },
    /** Show a toast in the platform UI. level: info | success | warning | error */
    notify: function (message, level) { if (inPlatform) send('notify', { message: String(message), level: level || 'info' }); else console.info('[Prism notify]', message); },
    format: format,
  };

  global.Prism = Prism;
})(window);
