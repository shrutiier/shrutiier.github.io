"use client";

import { BriefcaseBusiness, DoorOpen, Music, Sun, User } from "lucide-react";
// import { Moon } from "lucide-react"; // for the lamp, when light mode returns
// import { useTheme } from "@/contexts/ThemeContext"; // for the lamp, when light mode returns
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLastPlayed } from "./LastPlayed";
import Room, { type Spots } from "./Room";
import { useVisits } from "./VisitorCount";

/**
 * The room, and what its parts open onto: the desk opens the work, the bookshelf opens about me, the
 * record player shows
 * the last track played (and opens it on Last.fm), and the door counts the visitors.
 */
export default function RoomHome() {
  const router = useRouter();
  const track = useLastPlayed();
  const visits = useVisits(); // counts this visit, as the old homepage did
  // Light mode is off for now; when it returns, the lamp switches it for the whole site:
  // const { theme, toggleTheme } = useTheme();
  // const next = theme === "light" ? "dark" : "light"; // the lamp shows the mode you'd switch to

  const spots: Spots = {
    work: { label: "work", icon: <BriefcaseBusiness aria-hidden="true" />, onOpen: () => router.push("/work") },
    about: { label: "about", icon: <User aria-hidden="true" />, onOpen: () => router.push("/about") }, // the bookshelf
    music: {
      label: track ? `last played · ${track.title}` : "music",
      icon: <Music aria-hidden="true" />,
      onOpen: track ? () => window.open(track.url, "_blank", "noopener,noreferrer") : undefined,
    },
    // Light mode is off for now, so the lamp only teases it. When it returns:
    // theme: {
    //   label: `${next} mode`,
    //   icon: next === "light" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />,
    //   onOpen: toggleTheme,
    // },
    theme: { label: "in progress", icon: <Sun aria-hidden="true" /> },
    // (It said "brighter side\ncoming soon", on two lines.)
    visitors: {
      label: visits === null ? "visitors" : `visitor ${visits.toLocaleString("en-US")}`,
      icon: <DoorOpen aria-hidden="true" />,
    },
  };

  return (
    <>
      <Room spots={spots} />
      {/* For keyboards and screen readers: the canvas can't be tabbed to, so its parts have
          stand-ins that show when focused. */}
      <nav aria-label="Room" className="contents">
        <Link href="/work" className="room-label sr-only focus:not-sr-only focus:absolute focus:left-6 focus:top-6">
          See work
        </Link>
        <Link href="/about" className="room-label sr-only focus:not-sr-only focus:absolute focus:left-6 focus:top-6">
          About me
        </Link>
        {track && (
          <a
            href={track.url}
            target="_blank"
            rel="noreferrer"
            className="room-label sr-only focus:not-sr-only focus:absolute focus:left-6 focus:top-6"
          >
            Last played: {track.artist ? `${track.title} — ${track.artist}` : track.title}
          </a>
        )}
        {/* The lamp, for keyboards; light mode is off for now.
        <button
          type="button"
          onClick={toggleTheme}
          className="room-label sr-only focus:not-sr-only focus:absolute focus:left-6 focus:top-6"
        >
          Switch to {next} mode
        </button>
        */}
      </nav>
      {visits !== null && <p className="sr-only">Visitor {visits.toLocaleString("en-US")}</p>}
    </>
  );
}
