// Relay for Anywhere Flight Finder (Google Travel Explore via SerpApi).
// Needs two secrets in the Worker's settings: SERPAPI_KEY and PASSCODE.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
    const reply = (status, error) => new Response(JSON.stringify({ error }), { status, headers });

    // Airport locations, used to place the star on the map.
    if (url.pathname === '/airports') {
      const res = await fetch('https://api.travelpayouts.com/data/en/airports.json');
      return new Response(res.body, { status: res.status, headers });
    }
    if (url.pathname !== '/explore') return reply(404, 'Not found');
    if (!env.SERPAPI_KEY || !env.PASSCODE) return reply(500, 'Add the SERPAPI_KEY and PASSCODE secrets to your Worker.');
    if (url.searchParams.get('passcode') !== env.PASSCODE) return reply(401, 'Wrong passcode.');

    const query = new URLSearchParams({ engine: 'google_travel_explore', gl: 'us', hl: 'en', api_key: env.SERPAPI_KEY });
    for (const name of ['departure_id', 'month', 'type', 'travel_duration', 'currency']) {
      const value = url.searchParams.get(name);
      if (value) query.set(name, value);
    }
    const res = await fetch('https://serpapi.com/search.json?' + query);
    return new Response(res.body, { status: res.status, headers });
  }
};
