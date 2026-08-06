import { WS_PATH } from '@shared/protocol';

/**
 * Where the multiplayer socket lives.
 *
 * Always same-origin. In dev that resolves to ws://localhost:5173/ws, which
 * Vite's `server.proxy` forwards to the Node server on :3000; in production it
 * is wss://<app>.up.railway.app/ws hitting the same process that served the
 * page. One code path, no environment variable, no CORS.
 */
export function wsUrl(): string {
  const override = import.meta.env['VITE_WS_URL'] as string | undefined;
  if (override) return override;
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${location.host}${WS_PATH}`;
}
