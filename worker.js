const TMDB_BASE = 'https://api.themoviedb.org/3';
const ALLOWED_PATHS = new Set([
  '/genre/movie/list',
  '/genre/tv/list',
  '/trending/all/week',
  '/trending/movie/week',
  '/trending/tv/week',
  '/movie/popular',
  '/movie/now_playing',
  '/movie/top_rated',
  '/movie/upcoming',
  '/tv/top_rated',
  '/tv/on_the_air',
  '/tv/airing_today',
  '/discover/tv',
  '/discover/movie',
  '/search/tv',
  '/search/movie',
  '/search/person',
  '/search/multi',
]);

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const allowedOrigins = (env.ALLOWED_ORIGINS || 'https://quilme3.github.io')
      .split(',')
      .map(value => value.trim())
      .filter(Boolean);
    const allowedOrigin = allowedOrigins.includes(origin) ? origin : allowedOrigins[0];
    const headers = corsHeaders(allowedOrigin);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== 'GET') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
    }

    const prefix = '/tmdb';
    if (!url.pathname.startsWith(prefix + '/')) {
      return new Response(JSON.stringify({ error: 'Not found' }), {
        status: 404,
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
    }

    const tmdbPath = url.pathname.slice(prefix.length);
    const detailMatch = /^\/(?:tv|movie|person)\/\d+(?:\/(?:recommendations|similar))?$/.test(tmdbPath);
    if (!ALLOWED_PATHS.has(tmdbPath) && !detailMatch) {
      return new Response(JSON.stringify({ error: 'TMDB path not allowed' }), {
        status: 403,
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
    }

    if (!env.TMDB_API_KEY) {
      return new Response(JSON.stringify({ error: 'TMDB API key is not configured on the Worker' }), {
        status: 503,
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
    }

    const tmdbUrl = new URL(TMDB_BASE + tmdbPath);
    for (const [key, value] of url.searchParams) {
      tmdbUrl.searchParams.set(key, value);
    }
    tmdbUrl.searchParams.set('api_key', env.TMDB_API_KEY);

    const cacheKey = new Request(tmdbUrl.toString(), { method: 'GET' });
    const cache = caches.default;
    let response = await cache.match(cacheKey);
    if (!response) {
      response = await fetch(tmdbUrl, {
        headers: { Accept: 'application/json' },
        cf: { cacheEverything: true, cacheTtl: 300 },
      });
      if (response.ok) {
        await cache.put(cacheKey, response.clone());
      }
    }

    const body = await response.text();
    return new Response(body, {
      status: response.status,
      headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300', Vary: 'Origin' },
    });
  },
};
