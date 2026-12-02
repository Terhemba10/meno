import "server-only";
import type { InStatement } from "@libsql/client";
import { batch, newId, type DB } from "./db";
import { activityStmt, hasSample, tripInsertStmt, type ActivityInput, type TripInput } from "./repo";

/**
 * SAMPLE DATA: inserted only when the user clicks "Add sample data". Every row has sample = 1
 * and the UI labels it "Sample data". No x402 payment or tx hash is ever invented here.
 * Written as one atomic batch (a single round trip to Turso).
 */
export async function seedSample(db: DB, userId: string) {
  if (await hasSample(db, userId)) return;
  const day = (offset: number, hhmm = "20:00") => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + offset);
    return `${d.toISOString().slice(0, 10)}T${hhmm}:00.000Z`;
  };
  const date = (offset: number) => day(offset).slice(0, 10);
  const now = Date.now();
  const iso = (mins: number) => new Date(now + mins * 60_000).toISOString();
  const s: InStatement[] = [];

  const base = { adults: 1, cabin: "Economy", maxStops: 1, allowOvernightChange: false, currency: "USD" } as const;
  const trips: [string, TripInput, "approval" | "blocked" | "watching"][] = [
    [newId("t_"), { ...base, name: "December trip home", fromCode: "DOH", fromCity: "Doha", fromTz: "Asia/Qatar", fromAirports: ["DOH"], toCode: "LOS", toCity: "Lagos", toAirports: ["LOS"], tripType: "one-way", dateFrom: date(18), dateTo: date(22), maxLayoverH: 8, nightFrom: "20:00", nightTo: "02:00", minPrice: 850, maxPrice: 1200 }, "approval"],
    [newId("t_"), { ...base, name: "Mum to Dubai", fromCode: "ABV", fromCity: "Abuja", fromTz: "Africa/Lagos", fromAirports: ["ABV"], toCode: "DXB", toCity: "Dubai", toAirports: ["DXB", "DWC"], tripType: "round", dateFrom: date(12), dateTo: date(16), returnFrom: date(38), returnTo: date(42), maxLayoverH: 6, nightFrom: "21:00", nightTo: "03:00", minPrice: 520, maxPrice: 780 }, "blocked"],
    [newId("t_"), { ...base, name: "Home for the holidays", fromCode: "LHR", fromCity: "London", fromTz: "Europe/London", fromAirports: ["LHR"], toCode: "ACC", toCity: "Accra", toAirports: ["ACC"], tripType: "one-way", dateFrom: date(20), dateTo: date(24), maxLayoverH: 8, nightFrom: "18:00", nightTo: "23:59", minPrice: 480, maxPrice: 720 }, "watching"],
  ];
  for (const [id, t, status] of trips) s.push(tripInsertStmt(userId, id, t, { sample: true, status }));
  const [t1, t2, t3] = trips.map((t) => t[0]);

  const series: [string, number[]][] = [
    [t1, [1265, 1240, 1290, 1210, 1225, 1190, 1205, 1180, 1160, 1175, 1130, 1120, 1095, 1080]],
    [t2, [810, 790, 805, 770, 760, 742, 755, 720, 705, 690, 700, 668, 655, 640]],
    [t3, [790, 805, 780, 770, 788, 760, 772, 758, 765, 750, 761, 748, 755, 742]],
  ];
  let lastT1Check = "";
  for (const [tripId, vals] of series) {
    vals.forEach((v, i) => {
      const id = newId("fc_");
      const last = tripId === t1 && i === 13;
      if (last) lastT1Check = id;
      s.push({
        sql: "INSERT INTO fare_checks (id, user_id, trip_id, at, status, cheapest_total_usd, fares_count, sample) VALUES (?, ?, ?, ?, 'ok', ?, ?, 1)",
        args: [id, userId, tripId, day(i - 13, "18:40"), v, last ? 4 : 1],
      });
    });
  }

  const fares: [string, string, string, number, number, number, number, number, number, string | null][] = [
    ["Qatar Airways", "QR1405", day(20, "20:40"), 0, 0, 1010, 0, 70, 1, null],
    ["EgyptAir", "MS914", day(19, "03:30"), 1, 330, 845, 90, 62, 0, "Departs 06:30 local: outside night window"],
    ["Ethiopian", "ET409", day(21, "19:50"), 1, 545, 890, 0, 58, 0, "Layover 9h 5m: over 8h max"],
    ["Emirates", "EK842", day(20, "18:15"), 1, 210, 1035, 0, 84, 1, null],
  ];
  const fareIds = fares.map(() => newId("f_"));
  fares.forEach(([al, fl, dep, stops, lay, b, bags, fees, valid, reason], i) =>
    s.push({
      sql: `INSERT INTO fares (id, user_id, check_id, trip_id, airline, flight, depart, stops, layover_mins, base, bags, fees, currency, total_usd, valid, reason)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'USD', ?, ?, ?)`,
      args: [fareIds[i], userId, lastT1Check, t1, al, fl, dep, stops, lay, b, bags, fees, b + bags + fees, valid, reason],
    }),
  );

  const booking = (tripId: string, fareId: string | null, route: string, al: string, fl: string, dep: string, tz: string, total: number, status: string, reason: string, prepMins: number, deadlineMins: number | null) =>
    s.push({
      sql: `INSERT INTO bookings (id, user_id, trip_id, fare_id, route, airline, flight, depart, tz, total_usd, status, site, card_label, reason, prepared_at, approval_deadline, updated_at, sample)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'booking.com', 'AV-CARD-1', ?, ?, ?, ?, 1)`,
      args: [newId("b_"), userId, tripId, fareId, route, al, fl, dep, tz, total, status, reason, iso(prepMins), deadlineMins === null ? null : iso(deadlineMins), iso(prepMins)],
    });
  booking(t1, fareIds[0], "DOH → LOS", "Qatar Airways", "QR1405", day(20, "20:40"), "Asia/Qatar", 1080, "approval", "Waiting for you to confirm payment in Agent Vault (enter CVV)", -11, 19);
  booking(t2, null, "ABV → DXB", "Emirates", "EK786", day(12, "21:05"), "Africa/Lagos", 640, "blocked", "Blocked: over your limit ($40 per transaction)", -90, null);
  booking(t1, fareIds[3], "DOH → LOS", "Emirates", "EK842", day(20, "18:15"), "Asia/Qatar", 1119, "denied", "You denied it in Agent Vault", -2880, null);

  const act = (mins: number, a: ActivityInput) => s.push(activityStmt(userId, { ...a, sample: true, at: iso(mins) }));
  act(-2880, { kind: "approval_denied", title: "Approval denied", detail: "DOH → LOS · Emirates EK842 · $1,119. Meno stopped and booked nothing.", tone: "idle", tripId: t1 });
  act(-140, { kind: "fare_check_done", title: "Fare check done · LHR → ACC", detail: "Cheapest $742, over your max ($720). Not booked: over budget.", tone: "idle", tripId: t3 });
  act(-90, { kind: "blocked_by_limit", title: "Blocked: over your limit", detail: "ABV → DXB · $640 is over your Agent Vault limit ($40 per transaction). Nothing was paid.", tone: "bad", tripId: t2 });
  act(-12, { kind: "cheapest_found", title: "Cheapest valid fare found", detail: "$1,080 total (incl. bags & fees) · 2 of 4 fares broke a rule", tone: "watch", tripId: t1 });
  act(-11, { kind: "av_signin", title: "Signed in to Booking.com through Agent Vault", detail: "Login “booking” · Meno saw placeholder tokens only", tone: "watch", tripId: t1 });
  act(-11, { kind: "approval_needed", title: "Approval needed", detail: "DOH → LOS · Qatar Airways QR1405 · $1,080. Confirm payment in Agent Vault (enter CVV).", tone: "wait", tripId: t1 });

  const note = (ch: string, pr: string, title: string, status: string, mins: number) =>
    s.push({ sql: "INSERT INTO notifications (id, user_id, channel, priority, title, status, created_at, sample) VALUES (?, ?, ?, ?, ?, ?, ?, 1)", args: [newId("n_"), userId, ch, pr, title, status, iso(mins)] });
  note("telegram", "important", "Approval needed · DOH → LOS $1,080", "sent", -11);
  note("email", "important", "Approval needed · DOH → LOS $1,080", "sent", -11);
  note("telegram", "important", "Blocked: over your limit · ABV → DXB", "sent", -90);
  note("email", "routine", "Fare check done · LHR → ACC", "in-summary", -140);

  await batch(db, s);
}
