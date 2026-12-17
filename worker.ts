import { DurableObject } from 'cloudflare:workers';

export default {
  fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.pathname !== '/sync') return env.ASSETS.fetch(request);
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('WebSocket required', { status: 426 });
    }
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
    return env.BOARD.getByName('global').fetch(request);
  },
} satisfies ExportedHandler<Env>;

export class Board extends DurableObject {
  // Synchronous SQLite-backed storage keeps each read/modify/write in one turn.
  private colors = this.ctx.storage.kv.get<string>('colors') ?? '0'.repeat(24);

  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.send(this.colors);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(sender: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== 'string' || !/^(?:[0-9]|1[0-9]|2[0-3])$/.test(message)) {
      sender.close(1008, 'Expected a tile number from 0 to 23');
      return;
    }

    // Allow quick bursts, then ten clicks per second per connection, even across hibernation.
    const now = Date.now();
    const next = Math.max(now, sender.deserializeAttachment() ?? 0);
    if (next - now >= 2000) {
      sender.close(1008, 'Too many clicks');
      return;
    }
    sender.serializeAttachment(next + 100);

    const i = Number(message);
    const color = (Number(this.colors[i]) + 1) % 4;
    this.colors = this.colors.slice(0, i) + color + this.colors.slice(i + 1);
    this.ctx.storage.kv.put('colors', this.colors);

    // A leading "+" acknowledges exactly one pending click on the sender.
    for (const peer of this.ctx.getWebSockets()) {
      try {
        peer.send(peer === sender ? '+' + this.colors : this.colors);
      } catch {
        // A disconnect during broadcast must not interrupt delivery to other peers.
        peer.close(1011, 'Send failed');
      }
    }
  }
}
