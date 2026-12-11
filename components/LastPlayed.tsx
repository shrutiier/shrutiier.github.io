"use client";

import { useEffect, useState } from "react";
import { Music } from "lucide-react";
import Vinyl from "./Vinyl";
// import { FALLBACK_TRACK, LASTFM_API_KEY, LASTFM_USER } from "@/utils/siteConfig";
import { FALLBACK_TRACK, NOW_PLAYING_URL } from "@/utils/siteConfig";

type Track = {
  title: string;
  artist: string;
  url: string;
};

// Last.fm, before its API needed a paid Pro account:
// const ENDPOINT = "https://ws.audioscrobbler.com/2.0/";
// const configured = Boolean(LASTFM_USER && LASTFM_API_KEY);
const REFRESH_MS = 60_000;

/** The song comes from a file the Spotify job publishes, so there is always something to ask. */
const configured = Boolean(NOW_PLAYING_URL);

/** The Spotify job's file: { title, artist, url, nowPlaying, playedAt? }. */
function parseSpotify(payload: unknown): Track | null {
  const p = payload as { title?: unknown; artist?: unknown; url?: unknown };
  if (typeof p?.title !== "string" || !p.title) return null;
  return {
    title: p.title,
    artist: typeof p.artist === "string" ? p.artist : "",
    url: typeof p.url === "string" && p.url.startsWith("https://") ? p.url : FALLBACK_TRACK.url,
  };
}

/** The shape we actually read out of Last.fm's response, which is loosely typed JSON. */
type LastfmTrack = {
  name?: string;
  url?: string;
  artist?: { "#text"?: string };
};

// Kept for Last.fm, should it come back.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function parseTrack(payload: unknown): Track | null {
  const recent = (payload as { recenttracks?: { track?: LastfmTrack | LastfmTrack[] } })
    ?.recenttracks?.track;
  // Last.fm returns an array for most accounts but a bare object for some; accept either.
  // The first entry is the track in progress when there is one, so it reads as
  // "last played" either way and needs no separate now-playing state.
  const raw = Array.isArray(recent) ? recent[0] : recent;
  if (!raw?.name || !raw?.url) return null;

  return {
    title: raw.name,
    artist: raw.artist?.["#text"] ?? "",
    url: raw.url,
  };
}

/**
 * The last song played on Spotify, linking out to it.
 *
 * A scheduled GitHub Action asks Spotify and publishes the song as a small public file,
 * since the site is a static export with no server to hold Spotify's private sign-in.
 * (It used to read Last.fm directly; that now needs a paid Pro account.) A failed
 * request leaves whatever was already showing rather than blanking the line.
 */
export default function LastPlayed() {
  // Start empty when Last.fm can answer, so the real track is the first thing shown
  // rather than the fallback flashing on every load. With no key there is nothing to
  // wait for, so the fallback goes up immediately.
  const [track, setTrack] = useState<Track | null>(
    !configured && FALLBACK_TRACK.title ? FALLBACK_TRACK : null
  );

  useEffect(() => {
    if (!configured) return;

    const controller = new AbortController();
    // const url =
    //   `${ENDPOINT}?method=user.getrecenttracks&user=${encodeURIComponent(LASTFM_USER)}` +
    //   `&api_key=${encodeURIComponent(LASTFM_API_KEY)}&format=json&limit=1`;
    const url = NOW_PLAYING_URL;

    // If Last.fm never answers there is nothing to show, so drop back to the
    // configured track rather than leaving an empty gap in the footer. Only ever
    // applied when nothing real has arrived — a later failed poll must not
    // replace a track we already have.
    const showFallback = () => {
      if (!FALLBACK_TRACK.title) return;
      setTrack((current) => current ?? FALLBACK_TRACK);
    };

    const load = async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
          showFallback();
          return;
        }
        // const live = parseTrack(await response.json());
        const live = parseSpotify(await response.json());
        if (live) setTrack(live);
        else showFallback();
      } catch {
        // Offline, blocked, or aborted on unmount. An abort means the component is
        // going away, so there is nothing worth showing; anything else falls back.
        if (!controller.signal.aborted) showFallback();
      }
    };

    load();
    // Poll slowly so the line follows along while someone is reading the page.
    const timer = setInterval(load, REFRESH_MS);

    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);

  if (!track) return null;

  const full = track.artist ? `${track.title} — ${track.artist}` : track.title;

  return (
    <div className="flex flex-col items-start gap-4">
      {/* The record player: click it to hear a preview of the track. */}
      <Vinyl title={track.title} artist={track.artist} />
      {/* Under the player: the song, linking to it on Last.fm. */}
      <a
        href={track.url}
        target="_blank"
        rel="noreferrer"
        title={full}
        aria-label={`last played: ${full}`}
        className="group inline-flex items-center gap-2 text-[14px] text-foreground hover:text-muted-foreground transition-colors max-w-full" // as the project titles (was text-accent-muted, hover:text-accent)
      >
        {/* The note takes the link's colour now, so it changes with the text on hover.
          (It used to be pinned to the green tint.) */}
        {/* <Music className="w-3.5 h-3.5 shrink-0 text-accent-muted" aria-hidden="true" /> */}
        <Music className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {/* <span className="truncate">last played · {track.title}</span> — the section's title says "last played" now */}
        <span className="truncate">{track.title}</span>
      </a>
    </div>
  );
}
