// One-time Spotify sign-in, run on your own computer. It prints the long-lived "refresh token" that
// the scheduled GitHub Action (scripts/spotify-now-playing.mjs) uses to read what you last played.
//
//   SPOTIFY_CLIENT_ID=... SPOTIFY_CLIENT_SECRET=... node scripts/spotify-auth.mjs
//
// Your Spotify app must list this exact redirect URI in its settings: http://127.0.0.1:8888/callback
// Nothing is saved to disk; the token is only printed here.

import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";

const { SPOTIFY_CLIENT_ID: id, SPOTIFY_CLIENT_SECRET: secret } = process.env;
if (!id || !secret) {
  console.error("Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET first (from your app in the Spotify developer dashboard).");
  process.exit(1);
}

const PORT = 8888;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = "user-read-recently-played user-read-currently-playing";
const state = randomBytes(16).toString("hex"); // ties the answer to this sign-in

const authUrl =
  "https://accounts.spotify.com/authorize?" +
  new URLSearchParams({ client_id: id, response_type: "code", redirect_uri: REDIRECT, scope: SCOPES, state });

const server = createServer(async (req, res) => {
  const url = new URL(req.url, REDIRECT);
  if (url.pathname !== "/callback") return res.writeHead(404).end();

  const done = (status, message) => {
    res.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(message);
    server.close();
  };
  if (url.searchParams.get("state") !== state) return done(400, "Sign-in didn't match; run the script again.");
  const code = url.searchParams.get("code");
  if (!code) return done(400, `Spotify said: ${url.searchParams.get("error") ?? "no code"}`);

  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
    },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT }),
  });
  const body = await response.json();
  if (!response.ok || !body.refresh_token) {
    console.error("Spotify refused the sign-in:", body);
    return done(500, "Something went wrong; see the terminal.");
  }
  console.log("\nYour SPOTIFY_REFRESH_TOKEN (keep it private, add it as a GitHub secret):\n");
  console.log(body.refresh_token + "\n");
  done(200, "Done. You can close this tab and go back to the terminal.");
});

server.listen(PORT, "127.0.0.1", () => {
  console.log("Opening Spotify's sign-in page. If it doesn't open, visit:\n\n" + authUrl + "\n");
  execFile("open", [authUrl], () => {}); // macOS; harmless elsewhere
});
