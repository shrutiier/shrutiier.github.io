// Fetches the song you're playing on Spotify, or the last one you played, and writes it as a small
// JSON file for the site's "last played" section. Run by .github/workflows/now-playing.yml.
//
//   SPOTIFY_CLIENT_ID=... SPOTIFY_CLIENT_SECRET=... SPOTIFY_REFRESH_TOKEN=... node scripts/spotify-now-playing.mjs out.json
//
// Exits with an error (and writes nothing) if Spotify can't be reached, so the site keeps the last
// good song instead of going blank.

import { writeFileSync } from "node:fs";

const { SPOTIFY_CLIENT_ID: id, SPOTIFY_CLIENT_SECRET: secret, SPOTIFY_REFRESH_TOKEN: refresh } = process.env;
const out = process.argv[2];
if (!id || !secret || !refresh || !out) {
  console.error("Needs SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN and an output path.");
  process.exit(1);
}

async function accessToken() {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`token refresh failed (${response.status}): ${JSON.stringify(body)}`);
  return body.access_token;
}

/** Spotify's track object → the few fields the site shows. */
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

  // Playing right now? (204 means nothing is playing; podcasts and ads have no track.)
  const now = await get("/me/player/currently-playing");
  if (now.status === 200) {
    const body = await now.json();
    if (body.currently_playing_type === "track") {
      const song = toSong(body.item, { nowPlaying: Boolean(body.is_playing) });
      if (song) return song;
    }
  } else if (now.status !== 204) {
    throw new Error(`currently-playing failed (${now.status}): ${await now.text()}`);
  }

  const recent = await get("/me/player/recently-played?limit=1");
  if (!recent.ok) throw new Error(`recently-played failed (${recent.status}): ${await recent.text()}`);
  const item = (await recent.json()).items?.[0];
  return toSong(item?.track, { nowPlaying: false, playedAt: item?.played_at });
}

const song = await latestSong(await accessToken());
if (!song) {
  console.log("Spotify has no recent song; leaving the saved one as it is.");
  process.exit(0);
}
writeFileSync(out, JSON.stringify(song, null, 2) + "\n");
console.log(`Latest: ${song.title} — ${song.artist}${song.nowPlaying ? " (playing now)" : ""}`);
