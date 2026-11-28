// Catalogue of every activity Meno notifies about, with its priority.
// IMPORTANT = instant Telegram with sound + instant email.
// ROUTINE   = instant silent Telegram (disable_notification) + the daily summary email.
// This is real configuration (not sample data); Phase 5 sends from it.

export type Priority = "important" | "routine";

export type EventKind =
  | "fare_check_done"
  | "x402_payment"
  | "cheapest_found"
  | "av_signin"
  | "approval_needed"
  | "approval_received"
  | "approval_denied"
  | "booking_confirmed"
  | "blocked_by_limit"
  | "price_recheck"
  | "price_changed"
  | "price_drop_after_booking"
  | "daily_cap_reached"
  | "meno_paused"
  | "meno_resumed"
  | "error_signin_failed"
  | "error_low_balance"
  | "account_new_signin"
  | "account_self_verified"
  | "account_telegram_connected"
  | "booking_stopped_identity"
  | "agent_note";

/** Activity-only kinds (shown in the timeline, never notified). */
export type ActivityKind = EventKind | "trip_created" | "trip_updated" | "trip_deleted" | "settings_changed" | "agent_log";

export type EventDef = { kind: EventKind; label: string; priority: Priority; group: string };

export const EVENTS: EventDef[] = [
  { kind: "fare_check_done", label: "Fare check done", priority: "routine", group: "Fares" },
  { kind: "x402_payment", label: "x402 payment", priority: "routine", group: "Fares" },
  { kind: "cheapest_found", label: "Cheapest fare found", priority: "routine", group: "Fares" },
  { kind: "price_recheck", label: "Price re-check after timeout", priority: "routine", group: "Fares" },
  { kind: "av_signin", label: "Agent Vault sign-in", priority: "routine", group: "Booking" },
  { kind: "approval_needed", label: "Booking prepared, approval needed", priority: "important", group: "Booking" },
  { kind: "approval_received", label: "Approval received", priority: "important", group: "Booking" },
  { kind: "approval_denied", label: "Approval denied", priority: "important", group: "Booking" },
  { kind: "booking_confirmed", label: "Booking confirmed", priority: "important", group: "Booking" },
  { kind: "blocked_by_limit", label: "Blocked by your limit", priority: "important", group: "Booking" },
  { kind: "price_changed", label: "Price changed before booking", priority: "important", group: "Booking" },
  { kind: "price_drop_after_booking", label: "Price drop after booking", priority: "important", group: "Booking" },
  { kind: "booking_stopped_identity", label: "Booking stopped: identity check", priority: "important", group: "Booking" },
  { kind: "daily_cap_reached", label: "Daily x402 cap reached", priority: "important", group: "Meno" },
  { kind: "meno_paused", label: "Meno paused", priority: "routine", group: "Meno" },
  { kind: "meno_resumed", label: "Meno resumed", priority: "routine", group: "Meno" },
  { kind: "error_signin_failed", label: "Error: sign-in failed", priority: "important", group: "Meno" },
  { kind: "error_low_balance", label: "Error: wallet below 0.20 USD₮", priority: "important", group: "Meno" },
  { kind: "agent_note", label: "Note from Meno", priority: "important", group: "Meno" },
  { kind: "account_new_signin", label: "New sign-in to your account", priority: "important", group: "Account" },
  { kind: "account_self_verified", label: "Self ID verified", priority: "routine", group: "Account" },
  { kind: "account_telegram_connected", label: "Telegram connected", priority: "routine", group: "Account" },
];
