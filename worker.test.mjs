import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

class Socket {
  messages = [];
  closed = 0;
  attachment = 0;
  send(data) { this.messages.push(data); }
  close(code) { this.closed = code; }
  serializeAttachment(value) { this.attachment = value; }
  deserializeAttachment() { return this.attachment; }
}
// The actual runtime and WebSocket upgrade are exercised in integration.mjs.
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name !== 'cloudflare:workers') return next(name, context);
    return {
      shortCircuit: true,
      url: 'data:text/javascript,export class DurableObject {constructor(ctx){this.ctx=ctx}}',
    };
  },
});
const entry = './worker.ts';
const { Board, default: worker } = await import(entry);
hooks.deregister();

test('routing, upgrade and origin checks', () => {
  const env = {
    ASSETS: { fetch: () => 'page' },
    BOARD: { getByName: name => ({ fetch: () => name }) },
  };
  const origin = 'https://studio.test';
  const request = (path, headers = {}) => worker.fetch(new Request(origin + path, {headers}), env);
  assert.equal(request('/'), 'page');
  assert.equal(request('/sync').status, 426);
  assert.equal(request('/sync', {Upgrade:'websocket', Origin:'https://other.test'}).status, 403);
  assert.equal(request('/sync', {Upgrade:'WebSocket', Origin:origin}), 'global');
});

function fixture() {
  const kv = new Map(), peers = [];
  const ctx = {
    storage: {kv: {get: key => kv.get(key), put: (key, value) => kv.set(key, value)}},
    getWebSockets: () => peers,
    acceptWebSocket: socket => peers.push(socket),
  };
  return {kv, peers, ctx};
}

test('hibernation, all tiles, wraparound and a disconnected peer', () => {
  const {ctx, peers, kv} = fixture();
  const broken = new Socket(), observer = new Socket();
  broken.send = () => { throw new Error('disconnected'); };
  peers.push(broken, observer);
  for (let color = 1; color <= 4; color++) {
    for (let i = 0; i < 24; i++) {
      const sender = new Socket();
      peers.push(sender);
      new Board(ctx).webSocketMessage(sender, String(i));
      assert.equal(sender.messages[0], '+' + kv.get('colors'));
      assert.equal(observer.messages.at(-1), kv.get('colors'));
      assert.equal(kv.get('colors')[i], String(color % 4));
      peers.pop();
    }
    assert.equal(kv.get('colors'), String(color % 4).repeat(24));
  }
  assert.equal(broken.closed, 1011);
});

test('rejects invalid messages and bursts without writing', () => {
  const {ctx, kv} = fixture();
  const board = new Board(ctx);
  for (const invalid of ['', '00', '24', '-1', '1.0', ' 2', '1\n', '{}', '0'.repeat(24), new ArrayBuffer(1)]) {
    const sender = new Socket();
    board.webSocketMessage(sender, invalid);
    assert.equal(sender.closed, 1008);
  }
  assert.equal(kv.size, 0);
  const sender = new Socket();
  sender.attachment = Date.now() + 5000;
  board.webSocketMessage(sender, '1');
  assert.equal(sender.closed, 1008);
  assert.equal(kv.size, 0);
});

test('upgrade accepts a hibernatable socket and sends the saved snapshot', t => {
  const {ctx, peers, kv} = fixture();
  const client = new Socket(), server = new Socket();
  kv.set('colors', '2'.repeat(24));
  // Node's built-in Response does not accept Cloudflare's 101 extension.
  const original = globalThis.Response;
  Object.assign(globalThis, {
    WebSocketPair: class { 0 = client; 1 = server; },
    Response: class { constructor(body, options) { Object.assign(this, options); } },
  });
  t.after(() => {
    globalThis.Response = original;
    Reflect.deleteProperty(globalThis, 'WebSocketPair');
  });
  const result = new Board(ctx).fetch();
  assert.equal(result.status, 101);
  assert.equal(result.webSocket, client);
  assert.equal(peers[0], server);
  assert.deepEqual(server.messages, [kv.get('colors')]);
});
