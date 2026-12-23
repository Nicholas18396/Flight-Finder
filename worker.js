// Flight relay for Anywhere Flight Finder.
// Needs two secrets in Cloudflare (Settings > Variables and Secrets):
//   SERPAPI_KEY  your SerpApi private key
//   PASSCODE     the passcode you type into the page

// The only settings the page is allowed to pass on to SerpApi.
const ALLOWED = ['departure_id', 'arrival_id', 'arrival_area_id', 'currency', 'type',
  'outbound_date', 'return_date', 'month', 'travel_duration'];

// One search route each, with the SerpApi engine it uses and the settings it passes on.
const SEARCHES = {
  '/explore': { engine: 'google_travel_explore', allowed: ALLOWED },
  // Deals: fares compared with the usual price for the route.
  '/deals': { engine: 'google_flights_deals', allowed: ['departure_id', 'currency', 'type',
    'outbound_date', 'return_date', 'travel_duration', 'trip_length', 'query'] },
  // Price level (low, typical or high) for one exact trip.
  '/price': { engine: 'google_flights', allowed: ['departure_id', 'arrival_id', 'currency', 'type',
    'outbound_date', 'return_date'] }
};

const AIRPORTS = 'https://api.travelpayouts.com/data/en/airports.json';

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8'
};

const reply = (body, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: HEADERS });

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: HEADERS });
    if (request.method !== 'GET') return reply({ error: 'Only GET is supported.' }, 405);

    const url = new URL(request.url);

    try {
      // Airport list for the dropdowns and map. Public data, cached for a day.
      if (url.pathname === '/airports') {
        const res = await fetch(AIRPORTS, { cf: { cacheTtl: 86400, cacheEverything: true } });
        if (!res.ok) return reply({ error: 'Could not load the airport list.' }, 502);
        return new Response(res.body, { headers: HEADERS });
      }

      const search = SEARCHES[url.pathname];
      if (search) {
        if (!env.SERPAPI_KEY || !env.PASSCODE)
          return reply({ error: 'The relay is missing the SERPAPI_KEY or PASSCODE secret.' }, 500);
        if (url.searchParams.get('passcode') !== env.PASSCODE)
          return reply({ error: 'Wrong relay passcode.' }, 401);

        const q = new URLSearchParams({ engine: search.engine, hl: 'en', gl: 'us' });
        for (const name of search.allowed) {
          const value = url.searchParams.get(name);
          if (value) q.set(name, value);
        }
        q.set('api_key', env.SERPAPI_KEY);

        const res = await fetch('https://serpapi.com/search.json?' + q);
        return reply(await res.text(), res.status);
      }

      return reply({ error: 'Not found.' }, 404);
    } catch {
      return reply({ error: 'The relay could not complete the request.' }, 502);
    }
  }
};
