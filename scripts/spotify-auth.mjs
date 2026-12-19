// One-time Spotify sign-in, run on your own computer, all in the browser:
//
//   node scripts/spotify-auth.mjs        then open http://127.0.0.1:8888
//
// Paste your app's Client ID and secret into the form, click Agree on Spotify, and the long-lived
// refresh token is saved straight into the Cloudflare Worker (worker/) as SPOTIFY_REFRESH_TOKEN.
// The token is never shown or written to disk.
//
// Your Spotify app must list this exact redirect URI in its settings: http://127.0.0.1:8888/callback

import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { spawn, execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const PORT = 8888;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = "user-read-recently-played user-read-currently-playing";
const WORKER_DIR = fileURLToPath(new URL("../worker", import.meta.url));
const state = randomBytes(16).toString("hex"); // ties the answer to this sign-in
let id = "";
let secret = "";

const page = (body) =>
  `<!doctype html><meta charset="utf-8"><title>Spotify sign-in</title>
  <body style="font:16px system-ui;max-width:420px;margin:60px auto;line-height:1.5">${body}</body>`;

const FORM = page(`<h2>Connect Spotify</h2>
  <form method="post" action="/start">
    <label>Client ID<br><input name="id" required style="width:100%;padding:8px"></label><br><br>
    <label>Client secret<br><input name="secret" type="password" required style="width:100%;padding:8px"></label><br><br>
    <button style="padding:8px 16px">Continue to Spotify</button>
  </form>`);

function saveToWorker(token) {
  return new Promise((resolve) => {
    const child = spawn("npx", ["-y", "wrangler@4", "secret", "put", "SPOTIFY_REFRESH_TOKEN"], { cwd: WORKER_DIR });
    let log = "";
    child.stdout.on("data", (d) => (log += d));
    child.stderr.on("data", (d) => (log += d));
    child.on("close", (code) => resolve({ ok: code === 0, log }));
    child.stdin.end(token);
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, REDIRECT);
  const send = (status, html) => res.writeHead(status, { "content-type": "text/html; charset=utf-8" }).end(html);

  if (req.method === "GET" && url.pathname === "/") return send(200, FORM);

  if (req.method === "POST" && url.pathname === "/start") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const form = new URLSearchParams(raw);
    id = (form.get("id") ?? "").trim();
    secret = (form.get("secret") ?? "").trim();
    if (!id || !secret) return send(400, page("Both fields are needed. <a href='/'>Back</a>"));
    const authUrl =
      "https://accounts.spotify.com/authorize?" +
      new URLSearchParams({ client_id: id, response_type: "code", redirect_uri: REDIRECT, scope: SCOPES, state });
    return res.writeHead(302, { location: authUrl }).end();
  }

  if (url.pathname !== "/callback") return send(404, page("Not found"));
  if (url.searchParams.get("state") !== state) return send(400, page("Sign-in didn't match. <a href='/'>Try again</a>"));
  const code = url.searchParams.get("code");
  if (!code) return send(400, page(`Spotify said: ${url.searchParams.get("error") ?? "no code"}. <a href='/'>Try again</a>`));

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
    console.error("Spotify refused the sign-in:", body.error, body.error_description);
    return send(500, page(`Spotify refused: ${body.error_description ?? body.error}. <a href='/'>Try again</a>`));
  }

  const saved = await saveToWorker(body.refresh_token);
  if (!saved.ok) {
    console.error("Saving to the Worker failed:\n" + saved.log);
    return send(500, page("Got the token but couldn't save it to Cloudflare. See the terminal."));
  }
  console.log("Saved SPOTIFY_REFRESH_TOKEN to the Worker.");
  send(200, page("<h2>Done ✓</h2>Saved to the Worker. You can close this tab."));
  server.close();
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Open http://127.0.0.1:${PORT} in your browser.`);
  execFile("open", [`http://127.0.0.1:${PORT}`], () => {}); // macOS; harmless elsewhere
});
