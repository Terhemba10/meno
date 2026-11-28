// Deterministic formatting (fixed locale + explicit time zone) so server and
// client render the same text and hydration never mismatches.

export type Currency = "USD" | "QAR" | "NGN" | "GBP" | "EUR" | "AED";

export function money(amount: number, currency: Currency | string = "USD", opts: { cents?: boolean } = {}) {
  const cents = opts.cents ?? amount < 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? (amount < 1 ? 3 : 2) : 0,
  }).format(amount);
}

export function usdt(amount: number) {
  return `${amount.toFixed(amount < 1 ? 3 : 2)} USD₮`;
}

export function dateTime(iso: string, timeZone = "UTC") {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

export function dateOnly(iso: string, timeZone = "UTC") {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone }).format(
    new Date(iso),
  );
}

export function timeOnly(iso: string, timeZone = "UTC") {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(
    new Date(iso),
  );
}

export function shortHash(h: string, head = 6, tail = 4) {
  return h.length <= head + tail + 1 ? h : `${h.slice(0, head)}…${h.slice(-tail)}`;
}

export function durationMins(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export const celoscanTx = (hash: string) => `https://celoscan.io/tx/${hash}`;
export const celoscanAddress = (addr: string) => `https://celoscan.io/address/${addr}`;
