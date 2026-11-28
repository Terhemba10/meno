"use client";

import { ThemeProvider as NextThemes, useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import clsx from "clsx";

export const THEME_STORAGE_KEY = "meno-theme";
const CHANGE_EVENT = "meno-theme-change";
/** Tell listeners (ThemeAccountSync) that the user picked a theme. */
function announce(theme: string) {
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: theme }));
}

/**
 * Keeps the theme on the signed-in account: applies the account theme on load (e.g. a new device)
 * and saves every change the user makes.
 */
export function ThemeAccountSync({ accountTheme, save }: { accountTheme: string; save: (t: string) => Promise<void> }) {
  const { theme, setTheme } = useTheme();
  useEffect(() => {
    if (theme && theme !== accountTheme) setTheme(accountTheme);
    // only on first mount: the account value is the source of truth across devices
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const on = (e: Event) => void save((e as CustomEvent<string>).detail).catch(() => {});
    window.addEventListener(CHANGE_EVENT, on);
    return () => window.removeEventListener(CHANGE_EVENT, on);
  }, [save]);
  return null;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemes
      attribute="class"
      defaultTheme="system"
      enableSystem
      storageKey={THEME_STORAGE_KEY}
      disableTransitionOnChange
    >
      {children}
    </NextThemes>
  );
}

// true only after hydration, so theme-dependent UI never mismatches the server HTML
const useMounted = () =>
  useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

/** Sun/moon toggle for the top bar: flips between light and dark. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === "dark";
  return (
    <button
      type="button"
      onClick={() => {
        const next = dark ? "light" : "dark";
        setTheme(next);
        announce(next);
      }}
      aria-label={mounted ? (dark ? "Switch to light theme" : "Switch to dark theme") : "Toggle theme"}
      data-testid="theme-toggle"
      className={clsx("grid size-10 place-items-center rounded-lg text-fg hover:bg-surface-2", className)}
    >
      {/* both icons rendered; CSS picks one so there is no flash */}
      <Sun aria-hidden className="hidden size-5 dark:block" />
      <Moon aria-hidden className="size-5 dark:hidden" />
    </button>
  );
}

/** Light / Dark / System choice for Settings. */
export function ThemeSelect() {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const opts = [
    { v: "light", label: "Light", icon: Sun },
    { v: "dark", label: "Dark", icon: Moon },
    { v: "system", label: "System", icon: Monitor },
  ] as const;
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-lg border border-border bg-surface-2 p-1">
      {opts.map(({ v, label, icon: Icon }) => {
        const on = mounted && theme === v;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              setTheme(v);
              announce(v);
            }}
            className={clsx(
              "inline-flex min-h-9 items-center gap-2 rounded-md px-3 text-sm font-medium",
              on ? "bg-surface text-fg shadow-sm" : "text-muted hover:text-fg",
            )}
          >
            <Icon aria-hidden className="size-4" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
