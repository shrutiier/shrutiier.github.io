"use client";

import { usePathname } from "next/navigation";
import React, { createContext, useContext, useEffect, useState } from "react";

export type Theme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setThemeTo: (t: Theme) => void;
}

// The saved-choice key, unused while every page opens dark:
// const STORAGE_KEY = "theme";

/**
 * Light mode is switched off across the site for now (the room is dark only); it's offered just on
 * the pages listed here, which have a switch of their own. Everywhere else the page stays dark,
 * whatever was chosen. To bring light mode back everywhere, return true from lightAllowed.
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
// Every page now opens dark; the NOEDRA switch only changes the page while you're on it.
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
    // Every page opens dark, even one that offers light mode and was last left light.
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

  const toggleTheme = () => setThemeTo(document.documentElement.classList.contains("light") ? "dark" : "light");

  const setThemeTo = (next: Theme) => {
    const root = document.documentElement;
    if (root.classList.contains(next)) return;

    const swap = () => {
      root.classList.remove("light", "dark");
      root.classList.add(next);
      // try {
      //   localStorage.setItem(STORAGE_KEY, next);
      // } catch {
      //   // Private mode or blocked storage: the switch still works for this visit.
      // }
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
