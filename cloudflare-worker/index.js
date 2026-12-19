// ClipForge stock-footage proxy. Forwards GET requests to a small allowlist of stock/media hosts so the
// static (GitHub Pages) build of ClipForge can reach APIs that don't send CORS headers (e.g. Pixabay),
// and as a resilient fallback for ones that do (e.g. Wikimedia) but may be flaky for a given visitor.
// Deployed with: npx wrangler deploy (see README.md in this folder).

const ALLOW_HOSTS = ['pexels.com', 'pixabay.com', 'vimeo.com', 'akamaized.net', 'wikimedia.org', 'wikipedia.org'];

function hostAllowed(host) {
  return ALLOW_HOSTS.some((h) => host === h || host.endsWith('.' + h));
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'X-Auth',
};

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    const reqUrl = new URL(request.url);
    const target = reqUrl.searchParams.get('url');
    if (!target) return new Response('missing url', { status: 400, headers: CORS });

    let targetUrl;
    try { targetUrl = new URL(target); } catch { return new Response('bad url', { status: 400, headers: CORS }); }
    if (targetUrl.protocol !== 'https:' || !hostAllowed(targetUrl.hostname)) {
      return new Response('host not allowed', { status: 403, headers: CORS });
    }

    const headers = { 'User-Agent': 'ClipForge/1.0 (https://arshan5.github.io/clipforge/) stock-footage-proxy' };
    const auth = request.headers.get('X-Auth');
    if (auth) headers['Authorization'] = auth;

    const upstream = await fetch(targetUrl.toString(), { headers });
    const out = new Response(upstream.body, upstream);
    out.headers.set('Access-Control-Allow-Origin', '*');
    return out;
  },
};
