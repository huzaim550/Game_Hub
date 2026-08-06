import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, type Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import {
  PROTOCOL_VERSION,
  encode,
  decode,
  normaliseCode,
  isValidCode,
  CODE_ALPHABET,
  type ClientMessage,
  type ServerMessage,
} from '@shared/protocol';
import { Gateway } from './gateway';
import { newCode, RoomManager } from './rooms';

/**
 * Integration test: a real server, two real sockets, one scripted match.
 *
 * This is the one end-to-end test worth its weight for multiplayer — unit tests
 * on the room map can't catch a protocol mismatch or a broken turn handoff.
 */

let http: Server;
let wss: WebSocketServer;
let gateway: Gateway;
let port: number;

beforeAll(async () => {
  http = createServer();
  wss = new WebSocketServer({ noServer: true });
  gateway = new Gateway();
  http.on('upgrade', (req, socket, head) => {
    wss.handleUpgrade(req, socket, head, (ws) => gateway.attach(ws, req));
  });
  await new Promise<void>((resolve) => http.listen(0, resolve));
  const addr = http.address();
  port = typeof addr === 'object' && addr ? addr.port : 0;
});

afterAll(async () => {
  gateway.shutdown();
  // Terminate rather than close: http.close() waits for every open connection,
  // and a lingering socket would hang the suite instead of failing it.
  for (const c of clients) c.ws.terminate();
  wss.close();
  await new Promise<void>((resolve) => http.close(() => resolve()));
});

/**
 * A socket plus every message it has received.
 *
 * Buffering from the moment of connection matters: the server sends
 * `match/start` and `turn/begin` back to back, so a listener attached only
 * after awaiting the first one misses the second entirely. Draining a queue
 * removes that race instead of papering over it with sleeps.
 */
interface Client {
  ws: WebSocket;
  inbox: ServerMessage[];
}

const clients: Client[] = [];

function connect(): Promise<Client> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}/ws`);
    const client: Client = { ws, inbox: [] };

    ws.on('message', (data) => {
      const msg = decode<ServerMessage>(String(data));
      if (!msg) return;
      // Answer heartbeats so the connection isn't culled mid-test.
      if (msg.t === 'ping') {
        ws.send(encode({ t: 'pong' }));
        return;
      }
      client.inbox.push(msg);
    });

    ws.once('open', () => {
      clients.push(client);
      resolve(client);
    });
    ws.once('error', reject);
  });
}

/** Take the first buffered message of a type, waiting for it if necessary. */
async function waitFor<T extends ServerMessage['t']>(
  client: Client,
  type: T,
  timeoutMs = 4000,
): Promise<Extract<ServerMessage, { t: T }>> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const index = client.inbox.findIndex((m) => m.t === type);
    if (index >= 0) {
      const [msg] = client.inbox.splice(index, 1);
      return msg as Extract<ServerMessage, { t: T }>;
    }
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${type}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

const send = (client: Client, m: ClientMessage): void => client.ws.send(encode(m));

describe('room codes', () => {
  it('generates codes from the confusable-free alphabet', () => {
    for (let i = 0; i < 500; i++) {
      const code = newCode(new Set());
      expect(code).toHaveLength(4);
      for (const ch of code) expect(CODE_ALPHABET).toContain(ch);
      expect(isValidCode(code)).toBe(true);
    }
  });

  it('retries on collision', () => {
    const taken = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const code = newCode(taken);
      expect(taken.has(code)).toBe(false);
      taken.add(code);
    }
  });

  it('normalises pasted input and drops noise', () => {
    expect(normaliseCode(' ab2d ')).toBe('AB2D');
    expect(normaliseCode('a-b-2-d')).toBe('AB2D');
    // I, L, O, 0 and 1 are not in the alphabet and are simply dropped.
    expect(normaliseCode('AIBLO2')).toBe('AB2');
    expect(normaliseCode('ABCDEFGH')).toBe('ABCD');
  });
});

describe('RoomManager', () => {
  it('reports the right error when a room is missing or busy', () => {
    const rooms = new RoomManager();
    expect(rooms.join('ZZZZ', 'x')).toEqual({ error: 'room_not_found' });

    const { room } = rooms.create('host');
    expect(rooms.join(room.code, 'guest')).not.toHaveProperty('error');
    expect(rooms.join(room.code, 'third')).toEqual({ error: 'room_in_progress' });
  });

  it('only lets a matching token reclaim a seat', () => {
    const rooms = new RoomManager();
    const { room, player } = rooms.create('host');
    expect(rooms.rejoin(room.code, player.token)).not.toBeNull();
    expect(rooms.rejoin(room.code, 'not-the-token')).toBeNull();
  });
});

describe('protocol', () => {
  it('round-trips every message shape', () => {
    const messages: (ClientMessage | ServerMessage)[] = [
      { t: 'room/create', name: 'a', v: PROTOCOL_VERSION },
      { t: 'shot/fire', turn: 3, shot: { angle: 450, power: 60 } },
      { t: 'error', code: 'room_full', message: 'full' },
      { t: 'pong' },
    ];
    for (const m of messages) expect(decode(encode(m))).toEqual(m);
  });

  it('returns null on garbage rather than throwing', () => {
    expect(decode('not json')).toBeNull();
    expect(decode('[1,2,3]')).toBeNull();
    expect(decode('null')).toBeNull();
    expect(decode('{"no":"type"}')).toBeNull();
  });
});

describe('gateway', () => {
  it('runs a full match between two clients', async () => {
    const host = await connect();
    send(host, { t: 'room/create', name: 'Host', v: PROTOCOL_VERSION });
    const created = await waitFor(host, 'room/created');
    expect(created.code).toHaveLength(4);

    const guest = await connect();
    send(guest, { t: 'room/join', code: created.code, name: 'Guest', v: PROTOCOL_VERSION });

    const [hostStart, guestStart] = await Promise.all([
      waitFor(host, 'match/start'),
      waitFor(guest, 'match/start'),
    ]);

    expect(hostStart.you).toBe(0);
    expect(guestStart.you).toBe(1);
    expect(hostStart.names).toEqual(['Host', 'Guest']);
    // Both sides must agree on the starting position.
    expect(guestStart.state.seed).toBe(hostStart.state.seed);

    // Both clients receive turn/begin for turn 0; consume both so the later
    // assertion reads the *next* one rather than this one.
    const turn = await waitFor(host, 'turn/begin');
    await waitFor(guest, 'turn/begin');
    expect(turn.active).toBe(0);

    // The guest must not be able to shoot on the host's turn.
    send(guest, { t: 'shot/fire', turn: turn.turn, shot: { angle: 450, power: 60 } });
    const rejected = await waitFor(guest, 'error');
    expect(rejected.code).toBe('not_your_turn');

    // A legitimate shot reaches both clients identically.
    send(host, { t: 'shot/fire', turn: turn.turn, shot: { angle: 450, power: 70 } });
    const [hostResult, guestResult] = await Promise.all([
      waitFor(host, 'shot/result'),
      waitFor(guest, 'shot/result'),
    ]);
    expect(hostResult.by).toBe(0);
    expect(guestResult.result.impact).toEqual(hostResult.result.impact);
    expect(guestResult.hp).toEqual(hostResult.hp);

    // Turn passes to the guest.
    const next = await waitFor(guest, 'turn/begin');
    expect(next.active).toBe(1);
    expect(next.turn).toBe(turn.turn + 1);

    host.ws.close();
    guest.ws.close();
  });

  it('rejects an out-of-range shot', async () => {
    const host = await connect();
    send(host, { t: 'room/create', name: 'H', v: PROTOCOL_VERSION });
    const created = await waitFor(host, 'room/created');

    const guest = await connect();
    send(guest, { t: 'room/join', code: created.code, name: 'G', v: PROTOCOL_VERSION });
    await waitFor(host, 'match/start');
    const turn = await waitFor(host, 'turn/begin');

    send(host, { t: 'shot/fire', turn: turn.turn, shot: { angle: 99999, power: 500 } });
    const err = await waitFor(host, 'error');
    expect(err.code).toBe('invalid_shot');

    host.ws.close();
    guest.ws.close();
  });

  it('refuses a bad protocol version', async () => {
    const ws = await connect();
    send(ws, { t: 'room/create', name: 'X', v: PROTOCOL_VERSION + 99 });
    const err = await waitFor(ws, 'error');
    expect(err.code).toBe('bad_version');
    ws.ws.close();
  });

  it('reports an unknown room code', async () => {
    const ws = await connect();
    send(ws, { t: 'room/join', code: 'ZZZZ', name: 'X', v: PROTOCOL_VERSION });
    const err = await waitFor(ws, 'error');
    expect(err.code).toBe('room_not_found');
    ws.ws.close();
  });

  it('tells the peer when a player drops', async () => {
    const host = await connect();
    send(host, { t: 'room/create', name: 'H', v: PROTOCOL_VERSION });
    const created = await waitFor(host, 'room/created');

    const guest = await connect();
    send(guest, { t: 'room/join', code: created.code, name: 'G', v: PROTOCOL_VERSION });
    await waitFor(guest, 'match/start');

    guest.ws.close();
    const peer = await waitFor(host, 'peer');
    expect(peer.status).toBe('reconnecting');

    host.ws.close();
  });

  it('ends the match on forfeit and awards it to the other player', async () => {
    const host = await connect();
    send(host, { t: 'room/create', name: 'H', v: PROTOCOL_VERSION });
    const created = await waitFor(host, 'room/created');

    const guest = await connect();
    send(guest, { t: 'room/join', code: created.code, name: 'G', v: PROTOCOL_VERSION });
    await waitFor(guest, 'match/start');

    send(host, { t: 'forfeit' });
    const [a, b] = await Promise.all([waitFor(host, 'match/end'), waitFor(guest, 'match/end')]);
    expect(a.winner).toBe(1);
    expect(b.winner).toBe(1);
    expect(a.reason).toBe('forfeit');

    host.ws.close();
    guest.ws.close();
  });

  it('survives a client sending junk', async () => {
    const ws = await connect();
    ws.ws.send('this is not json');
    ws.ws.send('{"t":');
    const err = await waitFor(ws, 'error');
    expect(err.code).toBe('bad_message');
    ws.ws.close();
  });
});
