// Cloudflare Worker: answers with the song playing on Spotify right now, or the last one played,
// as { title, artist, url, nowPlaying, playedAt? } — the same shape scripts/spotify-now-playing.mjs
// writes, so the site reads either. Secrets live in the Worker (wrangler secret put ...).
//
//   cd worker && npx wrangler deploy

const CACHE_SECONDS = 15; // one Spotify lookup per 15s at most, however many visitors

async function accessToken(env) {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: "Basic " + btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`),
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: env.SPOTIFY_REFRESH_TOKEN }),
  });
  if (!response.ok) throw new Error(`token refresh failed (${response.status})`);
  return (await response.json()).access_token;
}

function toSong(track, extra) {
  if (!track?.name) return null;
  return {
    title: track.name,
    artist: (track.artists ?? []).map((a) => a.name).join(", "),
    url: track.external_urls?.spotify ?? "",
    ...extra,
  };
}

async function latestSong(token) {
  const get = (path) => fetch(`https://api.spotify.com/v1${path}`, { headers: { authorization: `Bearer ${token}` } });

  // 204 means nothing is playing; podcasts and ads have no track.
  const now = await get("/me/player/currently-playing");
  if (now.status === 200) {
    const body = await now.json();
    if (body.currently_playing_type === "track") {
      const song = toSong(body.item, { nowPlaying: Boolean(body.is_playing) });
      if (song) return song;
    }
  } else if (now.status !== 204) {
    throw new Error(`currently-playing failed (${now.status})`);
  }

  const recent = await get("/me/player/recently-played?limit=1");
  if (!recent.ok) throw new Error(`recently-played failed (${recent.status})`);
  const item = (await recent.json()).items?.[0];
  return toSong(item?.track, { nowPlaying: false, playedAt: item?.played_at });
}

export default {
  async fetch(request, env, ctx) {
    const cors = { "access-control-allow-origin": "*" };
    if (request.method !== "GET") return new Response(null, { status: 405, headers: cors });

    const cache = caches.default;
    const key = new Request(new URL("/", request.url));
    const cached = await cache.match(key);
    if (cached) return cached;

    try {
      const song = await latestSong(await accessToken(env));
      if (!song) return new Response("no song", { status: 404, headers: cors });
      const response = new Response(JSON.stringify(song), {
        headers: { ...cors, "content-type": "application/json", "cache-control": `public, max-age=${CACHE_SECONDS}` },
      });
      ctx.waitUntil(cache.put(key, response.clone()));
      return response;
    } catch (error) {
      // The site keeps whatever it already shows when this fails.
      console.error(error);
      return new Response("spotify unavailable", { status: 502, headers: cors });
    }
  },
};
