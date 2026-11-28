/**
 * MOCK / SAMPLE DATA — Phase 2 UI work only.
 * Every screen that renders this shows a "Sample data" label.
 * Phase 3 replaces it with the database; Phase 4 with live agent results.
 * Transaction hashes below are NOT real and are never linked to Celoscan.
 * Credentials are only ever shown as Agent Vault placeholders (AV-CARD-1 / ••••).
 */
import type { Currency } from "./format";
import type { EventKind } from "./events";

export const SAMPLE = true;

export type TripStatus = "watching" | "approval" | "booked" | "blocked" | "paused";
export type Trip = {
  id: string;
  name: string;
  persona: string;
  from: { code: string; city: string; tz: string };
  to: { code: string; city: string };
  tripType: "one-way" | "round";
  dateFrom: string;
  dateTo: string;
  returnFrom?: string;
  returnTo?: string;
  adults: number;
  cabin: "Economy" | "Premium economy" | "Business" | "First";
  maxStops: number;
  maxLayoverH: number;
  allowOvernightAirportChange: boolean;
  nightFrom: string;
  nightTo: string;
  minUsd: number;
  maxUsd: number;
  currency: Currency;
  status: TripStatus;
  bestUsd: number | null;
  lastCheck: string;
};

// sample exchange rates (units per 1 USD) — the real app fetches a live rate
export const SAMPLE_RATES: Record<Currency, number> = {
  USD: 1,
  QAR: 3.64,
  NGN: 1540,
  GBP: 0.79,
  EUR: 0.92,
  AED: 3.67,
};
export const toCurrency = (usd: number, c: Currency) => usd * SAMPLE_RATES[c];

export const sampleUser = {
  name: "Ada Obi",
  email: "ada@example.com",
  verifiedHuman: true,
  selfAgentId: "0x7a3fC21b9E4d8a60F1b2c3D4e5F6a7B8c9D0e1F2",
  selfDocument: "Passport",
  erc8004Registered: false,
  timeZone: "Asia/Qatar",
};

// The 8 "Get started" steps (see src/lib/setup-steps.ts); `done` is sample state.
export const onboarding = [
  { key: "email", label: "Confirm your email", done: true, href: "/get-started?step=email" },
  { key: "self", label: "Verify your ID with Self", done: true, href: "/get-started?step=self" },
  { key: "vault", label: "Connect Agent Vault", done: true, href: "/get-started?step=vault" },
  { key: "card", label: "Add a card and limits in Agent Vault", done: true, href: "/get-started?step=card" },
  { key: "login", label: "Save your booking-site login", done: true, href: "/get-started?step=login" },
  { key: "telegram", label: "Connect Telegram", done: false, href: "/get-started?step=telegram" },
  { key: "wallet", label: "Fund the wallet (1–2 USD₮ on Celo)", done: false, href: "/get-started?step=wallet" },
  { key: "trip", label: "Create your first trip", done: true, href: "/get-started?step=trip" },
] as const;

export const trips: Trip[] = [
  {
    id: "t1",
    name: "December trip home",
    persona: "Tired after work, forgot to book",
    from: { code: "DOH", city: "Doha", tz: "Asia/Qatar" },
    to: { code: "LOS", city: "Lagos" },
    tripType: "one-way",
    dateFrom: "2026-12-18",
    dateTo: "2026-12-22",
    adults: 1,
    cabin: "Economy",
    maxStops: 1,
    maxLayoverH: 8,
    allowOvernightAirportChange: false,
    nightFrom: "20:00",
    nightTo: "02:00",
    minUsd: 850,
    maxUsd: 1200,
    currency: "QAR",
    status: "approval",
    bestUsd: 1080,
    lastCheck: "2026-11-28T20:40:00Z",
  },
  {
    id: "t2",
    name: "Mum to Dubai",
    persona: "Booking for a parent",
    from: { code: "ABV", city: "Abuja", tz: "Africa/Lagos" },
    to: { code: "DXB", city: "Dubai" },
    tripType: "round",
    dateFrom: "2026-12-10",
    dateTo: "2026-12-14",
    returnFrom: "2027-01-05",
    returnTo: "2027-01-09",
    adults: 1,
    cabin: "Economy",
    maxStops: 1,
    maxLayoverH: 6,
    allowOvernightAirportChange: false,
    nightFrom: "21:00",
    nightTo: "03:00",
    minUsd: 520,
    maxUsd: 780,
    currency: "NGN",
    status: "blocked",
    bestUsd: 640,
    lastCheck: "2026-11-28T19:10:00Z",
  },
  {
    id: "t3",
    name: "Home for the holidays",
    persona: "Student in exam season",
    from: { code: "LHR", city: "London", tz: "Europe/London" },
    to: { code: "ACC", city: "Accra" },
    tripType: "one-way",
    dateFrom: "2026-12-19",
    dateTo: "2026-12-23",
    adults: 1,
    cabin: "Economy",
    maxStops: 1,
    maxLayoverH: 8,
    allowOvernightAirportChange: false,
    nightFrom: "18:00",
    nightTo: "23:59",
    minUsd: 480,
    maxUsd: 720,
    currency: "GBP",
    status: "watching",
    bestUsd: 742,
    lastCheck: "2026-11-28T18:05:00Z",
  },
];

// 14 days of cheapest-valid TOTAL prices (USD) per trip
const days = Array.from({ length: 14 }, (_, i) => `2026-11-${String(15 + i).padStart(2, "0")}`);
const series = {
  t1: [1265, 1240, 1290, 1210, 1225, 1190, 1205, 1180, 1160, 1175, 1130, 1120, 1095, 1080],
  t2: [810, 790, 805, 770, 760, 742, 755, 720, 705, 690, 700, 668, 655, 640],
  t3: [790, 805, 780, 770, 788, 760, 772, 758, 765, 750, 761, 748, 755, 742],
};
export const fareHistory: Record<string, { day: string; usd: number }[]> = Object.fromEntries(
  Object.entries(series).map(([id, vals]) => [id, vals.map((usd, i) => ({ day: days[i], usd }))]),
);

export type Fare = {
  id: string;
  airline: string;
  flight: string;
  depart: string;
  arrive: string;
  stops: number;
  layoverMins: number;
  baseUsd: number;
  bagsUsd: number;
  feesUsd: number;
  valid: boolean;
  reason?: string;
};
export const latestFares: Record<string, Fare[]> = {
  t1: [
    { id: "f1", airline: "Qatar Airways", flight: "QR1405", depart: "2026-12-20T20:40:00Z", arrive: "2026-12-21T06:15:00Z", stops: 0, layoverMins: 0, baseUsd: 1010, bagsUsd: 0, feesUsd: 70, valid: true },
    { id: "f2", airline: "EgyptAir", flight: "MS914", depart: "2026-12-19T03:30:00Z", arrive: "2026-12-19T19:05:00Z", stops: 1, layoverMins: 330, baseUsd: 845, bagsUsd: 90, feesUsd: 62, valid: false, reason: "Departs 06:30 local — outside night window" },
    { id: "f3", airline: "Ethiopian", flight: "ET409", depart: "2026-12-21T19:50:00Z", arrive: "2026-12-22T08:30:00Z", stops: 1, layoverMins: 545, baseUsd: 890, bagsUsd: 0, feesUsd: 58, valid: false, reason: "Layover 9h 5m — over 8h max" },
    { id: "f4", airline: "Emirates", flight: "EK842", depart: "2026-12-20T18:15:00Z", arrive: "2026-12-21T09:40:00Z", stops: 1, layoverMins: 210, baseUsd: 1035, bagsUsd: 0, feesUsd: 84, valid: true },
  ],
};

export type BookingStatus = "prepared" | "approval" | "approved" | "booked" | "blocked" | "denied";
export type Booking = {
  id: string;
  tripId: string;
  route: string;
  airline: string;
  flight: string;
  depart: string;
  tz: string;
  totalUsd: number;
  status: BookingStatus;
  site: string;
  card: string;
  reference?: string;
  reason?: string;
  preparedAt: string;
  approvalDeadline?: string;
};
export const bookings: Booking[] = [
  { id: "b1", tripId: "t1", route: "DOH → LOS", airline: "Qatar Airways", flight: "QR1405", depart: "2026-12-20T20:40:00Z", tz: "Asia/Qatar", totalUsd: 1080, status: "approval", site: "booking.com", card: "AV-CARD-1", preparedAt: "2026-11-28T20:41:00Z", approvalDeadline: "2026-11-28T21:11:00Z" },
  { id: "b2", tripId: "t2", route: "ABV → DXB", airline: "Emirates", flight: "EK786", depart: "2026-12-12T22:05:00Z", tz: "Africa/Lagos", totalUsd: 640, status: "blocked", site: "booking.com", card: "AV-CARD-1", reason: "Blocked: over your limit ($40 per transaction)", preparedAt: "2026-11-28T19:11:00Z" },
  { id: "b3", tripId: "t3", route: "LHR → ACC", airline: "British Airways", flight: "BA081", depart: "2026-12-20T20:30:00Z", tz: "Europe/London", totalUsd: 742, status: "prepared", site: "booking.com", card: "AV-CARD-1", reason: "Over your max ($720) — not sent for approval", preparedAt: "2026-11-28T18:06:00Z" },
  { id: "b4", tripId: "t1", route: "DOH → LOS", airline: "Emirates", flight: "EK842", depart: "2026-12-20T18:15:00Z", tz: "Asia/Qatar", totalUsd: 1119, status: "denied", site: "booking.com", card: "AV-CARD-1", reason: "You denied it in Agent Vault", preparedAt: "2026-11-26T21:02:00Z" },
  { id: "b5", tripId: "t2", route: "ABV → DXB", airline: "Turkish Airlines", flight: "TK624", depart: "2026-11-20T23:10:00Z", tz: "Africa/Lagos", totalUsd: 612, status: "booked", site: "booking.com", card: "AV-CARD-1", reference: "BKG-7HQ2LM", preparedAt: "2026-11-08T22:00:00Z" },
  { id: "b6", tripId: "t2", route: "ABV → DXB", airline: "Turkish Airlines", flight: "TK624", depart: "2026-11-20T23:10:00Z", tz: "Africa/Lagos", totalUsd: 612, status: "approved", site: "booking.com", card: "AV-CARD-1", reason: "Approved — finishing checkout", preparedAt: "2026-11-08T21:58:00Z" },
];

export type ActivityItem = {
  id: string;
  at: string;
  kind: EventKind;
  title: string;
  detail: string;
  tone: "watch" | "wait" | "ok" | "bad" | "idle";
  txHash?: string;
  amountUsdt?: number;
  reference?: string;
};
// fake hashes for layout only — never linked
export const activity: ActivityItem[] = [
  { id: "a1", at: "2026-11-28T20:41:30Z", kind: "approval_needed", title: "Approval needed", detail: "DOH → LOS · Qatar Airways QR1405 · Sun 20 Dec 23:40 · $1,080 — cheapest this week", tone: "wait" },
  { id: "a2", at: "2026-11-28T20:41:00Z", kind: "av_signin", title: "Signed in to booking.com through Agent Vault", detail: "Login “booking” · Meno saw placeholder tokens only", tone: "watch" },
  { id: "a3", at: "2026-11-28T20:40:20Z", kind: "cheapest_found", title: "Cheapest valid fare found", detail: "$1,080 total (incl. bags & fees) · 2 of 4 fares broke a rule", tone: "watch" },
  { id: "a4", at: "2026-11-28T20:40:00Z", kind: "x402_payment", title: "x402 payment · fare check", detail: "Paid 0.023 USD₮ on Celo for live fares DOH → LOS", tone: "watch", txHash: "0x9c1e5a7b3d2f4e6a8b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a", amountUsdt: 0.023 },
  { id: "a5", at: "2026-11-28T19:11:40Z", kind: "blocked_by_limit", title: "LIMIT HIT → BLOCKED", detail: "ABV → DXB · $640 is over your Agent Vault limit ($40 per transaction). Nothing was paid.", tone: "bad" },
  { id: "a6", at: "2026-11-28T19:10:00Z", kind: "x402_payment", title: "x402 payment · fare check", detail: "Paid 0.023 USD₮ on Celo for live fares ABV → DXB", tone: "watch", txHash: "0x4b7d9e1f3a5c7e9b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3c5e7b", amountUsdt: 0.023 },
  { id: "a7", at: "2026-11-28T18:05:00Z", kind: "fare_check_done", title: "Fare check done · LHR → ACC", detail: "Cheapest $742 — over your max ($720). Not booked: over budget.", tone: "idle" },
  { id: "a8", at: "2026-11-26T21:15:00Z", kind: "approval_denied", title: "Approval denied", detail: "DOH → LOS · Emirates EK842 · $1,119. Meno stopped — nothing booked.", tone: "idle" },
  { id: "a9", at: "2026-11-08T22:03:00Z", kind: "booking_confirmed", title: "Booking confirmed", detail: "ABV → DXB · Turkish Airlines TK624 · $612", tone: "ok", reference: "BKG-7HQ2LM" },
];

export type NotificationItem = {
  id: string;
  at: string;
  channel: "telegram" | "email";
  title: string;
  priority: "important" | "routine";
  status: "sent" | "queued" | "failed-retrying" | "in-summary";
};
export const notifications: NotificationItem[] = [
  { id: "n1", at: "2026-11-28T20:41:31Z", channel: "telegram", title: "Approval needed · DOH → LOS $1,080", priority: "important", status: "sent" },
  { id: "n2", at: "2026-11-28T20:41:32Z", channel: "email", title: "Approval needed · DOH → LOS $1,080", priority: "important", status: "sent" },
  { id: "n3", at: "2026-11-28T20:40:01Z", channel: "telegram", title: "Fare check done · 0.023 USD₮", priority: "routine", status: "sent" },
  { id: "n4", at: "2026-11-28T20:40:01Z", channel: "email", title: "Fare check done · 0.023 USD₮", priority: "routine", status: "in-summary" },
  { id: "n5", at: "2026-11-28T19:11:41Z", channel: "telegram", title: "Blocked: over your limit · ABV → DXB", priority: "important", status: "sent" },
  { id: "n6", at: "2026-11-28T19:11:42Z", channel: "email", title: "Blocked: over your limit · ABV → DXB", priority: "important", status: "failed-retrying" },
];

export const wallet = {
  address: "0x5E1d0c3B2a4F6e8D9c7B5a3F1e2D4c6B8a0F9e7D",
  balanceUsdt: 1.42,
  lowBalanceAt: 0.2,
  network: "Celo mainnet",
};

export const spend = {
  todayUsdt: 0.069,
  capUsdt: 0.25,
  perCallUsdt: 0.023,
};

export const agentVaultLimits = {
  card: "AV-CARD-1",
  cardLabel: "Visa ••••",
  perTransaction: 40,
  confirmAbove: 20,
  daily: 100,
  weekly: 200,
  monthly: 500,
};
