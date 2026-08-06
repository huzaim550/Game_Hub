import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { WebSocketServer } from 'ws';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { WS_PATH } from '../shared/protocol.js';
import { Gateway } from './ws/gateway.js';

const here = dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';

/**
 * Old bookmarked URLs from the pre-build site. Kept permanently — they cost
 * nothing and a dead link to someone's saved game page is a bad first impression.
 */
const LEGACY_REDIRECTS: Record<string, string> = {
  '/games/arrow-escape.html': '/games/arrow-escape/',
  '/games/arrow-exit.html': '/games/arrow-exit/',
  '/games/memory-match.html': '/games/memory-match/',
  '/index.html': '/',
};

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL ?? 'info' },
  trustProxy: true,
});

app.get('/healthz', async () => ({ ok: true, uptime: process.uptime() }));

for (const [from, to] of Object.entries(LEGACY_REDIRECTS)) {
  app.get(from, (_req, reply) => reply.redirect(to, 301));
}

if (isProd) {
  await app.register(fastifyStatic, {
    root: join(here, '../dist'),
    index: ['index.html'],
    // /games/arrow-escape -> /games/arrow-escape/
    redirect: true,
    // Note: @fastify/static v10 hands `setHeaders` the Fastify *reply*, not a raw
    // ServerResponse (it was `res.setHeader` in v8). Use `reply.header`.
    setHeaders(reply, path) {
      // Vite fingerprints everything under /assets/, so it can be cached forever.
      // HTML must never be, or a deploy won't reach anyone holding a stale copy.
      if (path.includes('/assets/')) {
        reply.header('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        reply.header('Cache-Control', 'no-cache');
      }
    },
  });
} else {
  app.get('/', async () => ({
    ok: true,
    note: 'Dev mode: the site is served by Vite on http://localhost:5173. This process handles /ws and /healthz.',
  }));
}

/**
 * Multiplayer lives in the same process as the static site.
 *
 * One Railway service, one deploy, and the client can derive the socket URL
 * from its own origin — no cross-origin setup and no second thing to keep in
 * sync with the frontend.
 */
const gateway = new Gateway((msg) => app.log.info(msg));
const wss = new WebSocketServer({ noServer: true });

app.server.on('upgrade', (req, socket, head) => {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (pathname !== WS_PATH) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => gateway.attach(ws, req));
});

const port = Number(process.env.PORT ?? 3000);

// host must be 0.0.0.0 — binding to localhost makes the container unreachable
// from Railway's proxy and shows up only as a healthcheck timeout.
await app.listen({ port, host: '0.0.0.0' });

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'shutting down');
    // Tell live matches the server is going, so players see a message instead
    // of a hung game. Railway sends SIGTERM on every redeploy.
    gateway.shutdown();
    app.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}
