"use client";

import { usePathname } from "next/navigation";
import React, { createContext, useContext, useEffect, useState } from "react";

export type Theme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setThemeTo: (t: Theme) => void;
}

// Light mode is off across the site again for now (the room is dark only); NOEDRA has its own
// switch, which changes that page while you're on it. Every page opens dark.
// While light mode was site-wide, the choice was kept for the visit in a session cookie, shared by
// every tab (bring these back, with the cookie themeScript and the sync effect below, to return it):
// const STORAGE_KEY = "theme";
// const readChoice = (): Theme => {
//   try {
//     return /(?:^|; )theme=light(?:;|$)/.test(document.cookie) ? "light" : "dark";
//   } catch {
//     return "dark"; // cookies blocked: stay dark
//   }
// };
// const saveChoice = (t: Theme) => {
//   try {
//     document.cookie = `${STORAGE_KEY}=${t}; path=/; SameSite=Lax`; // no expiry: lasts the browser session
//   } catch {
//     // Cookies blocked: the switch still works on this page.
//   }
// };

/**
 * The pages that offer light mode, each with a switch of its own (only NOEDRA for now).
 */
export const LIGHT_PAGES = ["/projects/siemens-energy-design-system"];
export const lightAllowed = (path: string) => LIGHT_PAGES.some((p) => path === p || path === p + "/");

/**
 * Runs inline in <head>, before the page paints, so a visitor who picked light mode
 * never sees a flash of the dark page first. Dark is the default; only an explicit
 * choice saved by the footer toggle switches it.
 */
// The previous script, which applied the saved theme on every page:
// export const themeScript = `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}");if(t!=="light")t="dark";var r=document.documentElement;r.classList.remove("light","dark");r.classList.add(t);}catch(e){document.documentElement.classList.add("dark");}})();`;
// The path-aware one, which brought back the saved choice on the pages that allow light mode:
// export const themeScript = `(function(){try{var p=location.pathname,ok=${JSON.stringify(["/projects/siemens-energy-design-system"])}.some(function(q){return p===q||p===q+"/"});var t=ok?localStorage.getItem("${STORAGE_KEY}"):"dark";if(t!=="light")t="dark";var r=document.documentElement;r.classList.remove("light","dark");r.classList.add(t);}catch(e){document.documentElement.classList.add("dark");}})();`;
// Then every page opened dark, and the NOEDRA switch only changed the page while you were on it:
// export const themeScript = `(function(){var r=document.documentElement;r.classList.remove("light","dark");r.classList.add("dark");})();`;
// Then, with light mode site-wide, the choice applied on every page for the rest of the visit:
// (With sessionStorage: export const themeScript = `(function(){var t="dark";try{if(sessionStorage.getItem("${STORAGE_KEY}")==="light")t="light";}catch(e){}var r=document.documentElement;r.classList.remove("light","dark");r.classList.add(t);})();`;)
// export const themeScript = `(function(){var t="dark";try{if(/(?:^|; )${STORAGE_KEY}=light(?:;|$)/.test(document.cookie))t="light";}catch(e){}var r=document.documentElement;r.classList.remove("light","dark");r.classList.add(t);})();`;
// Now light mode is NOEDRA-only again: every page opens dark.
export const themeScript = `(function(){var r=document.documentElement;r.classList.remove("light","dark");r.classList.add("dark");})();`;

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // The inline script has already set the class by the time this runs; start dark to
  // match the server render, then pick up whatever the script chose.
  const [theme, setTheme] = useState<Theme>("dark");
  const pathname = usePathname();

  // On every page change: the saved choice where light mode is offered, dark everywhere else
  // (without forgetting the choice, so it's back on returning to such a page).
  useEffect(() => {
    // Every page opens dark, even NOEDRA when it was last left light.
    // (While light mode was site-wide, the saved choice: const next = readChoice();)
    const next: Theme = "dark";
    // Previously the saved choice came back where light mode is offered:
    // if (lightAllowed(pathname)) {
    //   try {
    //     if (localStorage.getItem(STORAGE_KEY) === "light") next = "light";
    //   } catch {
    //     // Storage blocked: stay dark.
    //   }
    // }
    const root = document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(next);
    setTheme(next);
  }, [pathname]);

  // While light mode was site-wide: coming back to a tab, pick up a switch made in another tab.
  // useEffect(() => {
  //   const sync = () => {
  //     if (document.hidden) return;
  //     const next = readChoice();
  //     const root = document.documentElement;
  //     if (root.classList.contains(next)) return;
  //     root.classList.remove("light", "dark");
  //     root.classList.add(next);
  //     setTheme(next);
  //   };
  //   document.addEventListener("visibilitychange", sync);
  //   window.addEventListener("focus", sync);
  //   return () => {
  //     document.removeEventListener("visibilitychange", sync);
  //     window.removeEventListener("focus", sync);
  //   };
  // }, []);

  const toggleTheme = () => setThemeTo(document.documentElement.classList.contains("light") ? "dark" : "light");

  const setThemeTo = (next: Theme) => {
    const root = document.documentElement;
    if (root.classList.contains(next)) return;

    const swap = () => {
      root.classList.remove("light", "dark");
      root.classList.add(next);
      // saveChoice(next); // (while light mode was site-wide, kept for the visit)
      setTheme(next);
    };

    // Crossfade where the browser supports view transitions; switch instantly otherwise,
    // and for anyone who has asked for reduced motion.
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || typeof document.startViewTransition !== "function") swap();
    else document.startViewTransition(swap);
  };

  return <ThemeContext.Provider value={{ theme, toggleTheme, setThemeTo }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
