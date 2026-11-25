"use client";

import { usePathname } from "next/navigation";
import React, { createContext, useContext, useEffect, useState } from "react";

export type Theme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setThemeTo: (t: Theme) => void;
}

// The saved choice, so light mode stays on across the whole site once picked. It's kept for the
// visit only, in a session cookie: every tab of the site shares it, and it's gone when the browser
// closes, so every new visit opens dark, whatever the viewer's system theme.
// (It was localStorage, which kept light for later visits too; then sessionStorage, which each
// tab kept to itself, so a new tab opened dark.)
const STORAGE_KEY = "theme";
const readChoice = (): Theme => {
  try {
    return /(?:^|; )theme=light(?:;|$)/.test(document.cookie) ? "light" : "dark";
  } catch {
    return "dark"; // cookies blocked: stay dark
  }
};
const saveChoice = (t: Theme) => {
  try {
    document.cookie = `${STORAGE_KEY}=${t}; path=/; SameSite=Lax`; // no expiry: lasts the browser session
  } catch {
    // Cookies blocked: the switch still works on this page.
  }
};

/**
 * Light mode is back across the whole site: the room's lamp switches it and the choice is kept on
 * every page. These were used while it was offered only on NOEDRA; nothing uses them now.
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
// Now the choice applies on every page for the rest of the visit (dark until light is picked).
// (With sessionStorage: export const themeScript = `(function(){var t="dark";try{if(sessionStorage.getItem("${STORAGE_KEY}")==="light")t="light";}catch(e){}var r=document.documentElement;r.classList.remove("light","dark");r.classList.add(t);})();`;)
export const themeScript = `(function(){var t="dark";try{if(/(?:^|; )${STORAGE_KEY}=light(?:;|$)/.test(document.cookie))t="light";}catch(e){}var r=document.documentElement;r.classList.remove("light","dark");r.classList.add(t);})();`;

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // The inline script has already set the class by the time this runs; start dark to
  // match the server render, then pick up whatever the script chose.
  const [theme, setTheme] = useState<Theme>("dark");
  const pathname = usePathname();

  // On every page change: the saved choice where light mode is offered, dark everywhere else
  // (without forgetting the choice, so it's back on returning to such a page).
  useEffect(() => {
    // The saved choice, on every page (the room's lamp switches it).
    // (While light mode was only on NOEDRA, every page opened dark: const next: Theme = "dark";)
    const next = readChoice();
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

  // Coming back to a tab that was left open: pick up a switch made in another tab meanwhile.
  useEffect(() => {
    const sync = () => {
      if (document.hidden) return;
      const next = readChoice();
      const root = document.documentElement;
      if (root.classList.contains(next)) return;
      root.classList.remove("light", "dark");
      root.classList.add(next);
      setTheme(next);
    };
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);

  const toggleTheme = () => setThemeTo(document.documentElement.classList.contains("light") ? "dark" : "light");

  const setThemeTo = (next: Theme) => {
    const root = document.documentElement;
    if (root.classList.contains(next)) return;

    const swap = () => {
      root.classList.remove("light", "dark");
      root.classList.add(next);
      saveChoice(next);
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
