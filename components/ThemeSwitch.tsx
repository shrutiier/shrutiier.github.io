"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme, type Theme } from "@/contexts/ThemeContext";

const OPTIONS: { value: Theme; label: string; Icon: typeof Sun }[] = [
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "light", label: "Light", Icon: Sun },
];

/**
 * A two-part segmented switch between the dark and light themes, for the pages that offer light
 * mode (only NOEDRA for now). The page always opens dark; the choice lasts while you're on it.
 */
export default function ThemeSwitch() {
  const { theme, setThemeTo } = useTheme();

  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex shrink-0 rounded-lg border border-border bg-muted p-0.5">
      {OPTIONS.map(({ value, label, Icon }) => {
        const on = theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={label}
            title={label}
            onClick={() => setThemeTo(value)}
            className={`flex items-center rounded-md px-2 py-1.5 transition-colors ${
              on ? "bg-background text-accent" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
