# Mondrian Studio

Everyone visiting the same Worker shares one 24-tile painting. Click a tile to cycle its color. The export button shares or downloads a 2400 × 2400 PNG.

## Run locally

Use Node.js 24.12+ or 26+ and run `npm ci`, then `npm run dev`. Open the URL printed by Wrangler in two tabs. Changes in either tab should appear in both. Local Worker storage is separate from the deployed painting.

For private, offline painting, open `dist/index.html` directly as a file. HTTP and HTTPS pages expect a Worker at `/sync`. An amber dot indicates that the painting is connecting. Editing resumes when the shared snapshot arrives.

## Checks

Run `npm run check` for the full suite. No Cloudflare account is required. Wrangler needs permission to listen on localhost.

- `npm run lint` runs ESLint on browser, Worker and Node code. Node strips TypeScript annotations for ESLint.
- `npm run typecheck` generates Cloudflare types from `wrangler.jsonc` and runs TypeScript in strict mode. Node test mocks allow implicit any.
- `npm test` runs Node's built-in tests with minimum combined coverage of 95% lines and 85% branches for the inline app and Worker.
- `npm run integration` starts Wrangler with temporary storage, exercises real WebSockets, and restarts the runtime to verify persistence.

Edit the browser code in `dist/index.html`. The checks generate `.checks/app.js` with matching line numbers.

## Deploy

After checking the Worker name in `wrangler.jsonc`, run `npx wrangler login`, then `npm run deploy`. Wrangler uploads the static page and TypeScript Worker together and applies the SQLite Durable Object migration. The app has no runtime package dependencies.

## Synchronization

The Worker routes all WebSocket upgrades at `/sync` to a single Durable Object named `global`. It accepts tile numbers 0–23, advances the color, saves the board in SQLite-backed storage, and broadcasts 24 color digits. A leading `+` acknowledges one click for the sender. The browser overlays pending clicks on the latest snapshot and caches only confirmed colors. On reconnect it uses a fresh snapshot and discards unconfirmed clicks to avoid applying a click twice.

The board is public. Anyone can edit it. Each connection allows a burst of 20 clicks and replenishes 10 clicks per second. This limits accidental floods, but clients can reconnect or open more sockets. Each accepted click writes to storage, so monitor Cloudflare quotas before sharing widely.
