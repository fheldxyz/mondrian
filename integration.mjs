import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { unstable_dev } from 'wrangler';

test('Cloudflare runtime broadcasts concurrent clicks and persists across restarts', {timeout: 30000}, async t => {
  const persistTo = await mkdtemp(join(tmpdir(), 'mondrian-'));
  t.after(() => rm(persistTo, {recursive:true, force:true}));

  async function session(check) {
    const worker = await unstable_dev('worker.ts', {
      port: 0, inspectorPort: 0, persist: true, persistTo, logLevel: 'error',
    });
    const origin = 'http://127.0.0.1:' + worker.port;
    const sockets = [];
    function connect() {
      const ws = new WebSocket(origin.replace('http:', 'ws:') + '/sync');
      sockets.push(ws);
      const messages = new ReadableStream({
        start(controller) {
          ws.onmessage = event => controller.enqueue(event.data);
          ws.onclose = () => controller.close();
          ws.onerror = event => { ws.onclose = null; controller.error(event.error); };
        },
      }).getReader();
      return {ws, read: async () => (await messages.read()).value};
    }
    try {
      assert.match(await (await fetch(origin)).text(), /Mondrian Studio/);
      assert.equal((await fetch(origin + '/sync')).status, 426);
      await check(connect);
    } finally {
      for (const ws of sockets) ws.close();
      await worker.stop();
    }
  }

  const blank = '0'.repeat(24);
  const updated = '2' + blank.slice(1);
  await session(async connect => {
    const a = connect(), b = connect();
    assert.equal(await a.read(), blank);
    assert.equal(await b.read(), blank);
    a.ws.send('0');
    b.ws.send('0');
    const first = [await a.read(), await b.read()].sort();
    assert.deepEqual(first, ['+1' + blank.slice(1), '1' + blank.slice(1)]);
    assert.deepEqual([await a.read(), await b.read()].sort(), ['+' + updated, updated]);
    b.ws.send('24');
    assert.equal(await b.read(), undefined);
    assert.equal(await connect().read(), updated);
  });
  await session(async connect => assert.equal(await connect().read(), updated));
});
