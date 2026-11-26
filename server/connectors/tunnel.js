import net from 'node:net';
import { Client } from 'ssh2';
import { badRequest } from '../lib/http.js';

/**
 * SSH tunnels for databases that are only reachable through a bastion / jump host
 * (e.g. a DB server that listens on 127.0.0.1 or sits behind a firewall).
 * One tunnel per connection key; the database driver connects to 127.0.0.1:<local port>.
 */
const tunnels = new Map();
const forwardErrors = new Map();

/** Last forwarding failure for a tunnel key (consumed once), used to explain driver errors. */
export function takeTunnelError(key) {
  const e = forwardErrors.get(key);
  forwardErrors.delete(key);
  return e;
}

export const SSH_FIELDS = [
  { name: 'sshEnabled', type: 'boolean', default: false, group: 'ssh' },
  { name: 'sshHost', type: 'text', group: 'ssh' },
  { name: 'sshPort', type: 'number', default: 22, group: 'ssh' },
  { name: 'sshUser', type: 'text', group: 'ssh' },
  { name: 'sshPassword', type: 'password', secret: true, group: 'ssh' },
  { name: 'sshPrivateKey', type: 'textarea', secret: true, group: 'ssh' },
  { name: 'sshPassphrase', type: 'password', secret: true, group: 'ssh' },
];

function open(cfg, key) {
  return new Promise((resolve, reject) => {
    if (!cfg.sshHost || !cfg.sshUser) return reject(badRequest('برای تونل SSH، میزبان و نام کاربری SSH الزامی است'));
    const client = new Client();
    const timer = setTimeout(() => { client.end(); reject(badRequest('اتصال SSH در زمان مقرر برقرار نشد')); }, 15000);
    client.on('ready', () => {
      clearTimeout(timer);
      const server = net.createServer((sock) => {
        // Errors on a single forwarded socket must never escape (an unhandled 'error' would crash the process);
        // the database driver sees a closed connection and reports it.
        sock.on('error', () => {});
        client.forwardOut('127.0.0.1', sock.remotePort || 0, cfg.host, Number(cfg.port), (err, stream) => {
          if (err) {
            forwardErrors.set(key, `سرور SSH (${cfg.sshHost}) نتوانست به پایگاه داده در ${cfg.host}:${cfg.port} وصل شود؛ میزبان و درگاه پایگاه داده را از دید سرور SSH بررسی کنید`);
            return sock.destroy();
          }
          stream.on('error', () => sock.destroy());
          sock.on('error', () => stream.destroy());
          sock.on('close', () => stream.destroy());
          stream.on('close', () => sock.destroy());
          sock.pipe(stream).pipe(sock);
        });
      });
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => resolve({ client, server, port: server.address().port }));
    });
    // After 'ready', errors (network drop, server restart) just retire the tunnel; the next query reopens it.
    client.on('error', (e) => { clearTimeout(timer); reject(badRequest(`خطای SSH: ${e.message}`)); });
    client.connect({
      host: cfg.sshHost,
      port: Number(cfg.sshPort) || 22,
      username: cfg.sshUser,
      password: cfg.sshPassword || undefined,
      privateKey: cfg.sshPrivateKey || undefined,
      passphrase: cfg.sshPassphrase || undefined,
      readyTimeout: 15000,
      keepaliveInterval: 15000,
    });
  });
}

/** Return the config the driver should use: unchanged, or pointed at the local end of a tunnel. */
export async function throughTunnel(cfg, key) {
  if (!cfg.sshEnabled) return cfg;
  let t = tunnels.get(key);
  if (!t) {
    t = open(cfg, key);
    tunnels.set(key, t);
    t.then(({ client }) => client.on('close', () => tunnels.delete(key))).catch(() => tunnels.delete(key));
  }
  const { port } = await t;
  return { ...cfg, host: '127.0.0.1', port };
}

export async function closeTunnel(key) {
  const t = tunnels.get(key);
  tunnels.delete(key);
  if (!t) return;
  try {
    const { client, server } = await t;
    server.close();
    client.end();
  } catch { /* never opened */ }
}
