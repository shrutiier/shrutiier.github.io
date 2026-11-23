"use client";

import { useEffect, useState } from "react";
import { VISITS_KEY, VISITS_NAMESPACE } from "@/utils/siteConfig";

const BASE = "https://abacus.jasoncameron.dev";
const SAVED_KEY = "visits:last"; // the last count seen in this browser, shown if the service is down

/**
 * Whether this page load has already been counted.
 *
 * It lives at module level, so it resets on every full page load (a fresh visit, a
 * reload, a restored tab) but survives client-side navigation between pages, which
 * remounts the footer without being a new arrival. It also absorbs React's
 * development double-render, which fires effects twice.
 */
let countedThisLoad = false;

/**
 * A running tally of visits, kept by Abacus (a keyless public counter service).
 *
 * The site is a static export with nowhere to store a number, so the count lives
 * with Abacus and is incremented once per page load; navigating within the site only
 * reads it. If the service is unreachable the component renders nothing rather than a zero.
 */
export function useVisits() {
  const [visits, setVisits] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // While the service answers, show the last count this browser saw, so the number never
    // vanishes when Abacus is slow or down.
    try {
      const saved = Number(localStorage.getItem(SAVED_KEY));
      if (saved > 0) setVisits(saved);
    } catch {
      // Storage blocked: nothing saved to show.
    }
    // `hit` increments and returns the new total; `get` only reads.
    const path = countedThisLoad ? "get" : "hit";
    countedThisLoad = true;

    fetch(`${BASE}/${path}/${VISITS_NAMESPACE}/${VISITS_KEY}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (typeof data?.value !== "number") return;
        setVisits(data.value);
        try {
          localStorage.setItem(SAVED_KEY, String(data.value));
        } catch {
          // Storage blocked: fine, it's only a fallback.
        }
      })
      .catch(() => {
        // Service down or request blocked: keep whatever was saved (or stay hidden).
      });

    return () => controller.abort();
  }, []);

  return visits;
}

/** The visit tally as a line of text (shared with the room's door). */
export default function VisitorCount() {
  const visits = useVisits();
  if (visits === null) return null;

  return (
    <p className="mt-2 text-[14px] text-muted-foreground">
      visitor {visits.toLocaleString("en-US")}
    </p>
  );
}
