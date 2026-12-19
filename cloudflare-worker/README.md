# ClipForge stock-footage proxy

A tiny Cloudflare Worker that proxies requests to a small allowlist of stock/media hosts (Pexels, Pixabay,
Vimeo, Wikimedia) so the statically-hosted build of ClipForge (GitHub Pages) can reach APIs that don't send
CORS headers, such as Pixabay. `js/stock.js` falls back to it only when the local `serve.ps1` helper isn't
available.

Already deployed at `https://clipforge-proxy.clipforge-arshan5-6426.workers.dev`.

To redeploy after an edit:

```
npx wrangler login
npx wrangler deploy
```
