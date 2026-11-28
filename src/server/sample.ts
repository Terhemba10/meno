import "server-only";
import { newId, tx, type DB } from "./db";
import { createTrip, logActivity, hasSample } from "./repo";

/**
 * SAMPLE DATA: inserted only when the user clicks "Add sample data". Every row has sample = 1
 * and the UI labels it "Sample data". No x402 payment or tx hash is ever invented here.
 */
export function seedSample(db: DB, userId: string) {
  if (hasSample(db, userId)) return;
  const day = (offset: number, hhmm = "20:00") => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + offset);
    return `${d.toISOString().slice(0, 10)}T${hhmm}:00.000Z`;
  };
  const date = (offset: number) => day(offset).slice(0, 10);

  tx(db, () => {
    const t1 = createTrip(
      db, userId,
      { name: "December trip home", fromCode: "DOH", fromCity: "Doha", fromTz: "Asia/Qatar", fromAirports: ["DOH"], toCode: "LOS", toCity: "Lagos", toAirports: ["LOS"],
        tripType: "one-way", dateFrom: date(18), dateTo: date(22), adults: 1, cabin: "Economy", maxStops: 1, maxLayoverH: 8, allowOvernightChange: false,
        nightFrom: "20:00", nightTo: "02:00", minPrice: 850, maxPrice: 1200, currency: "USD" },
      { sample: true },
    );
    const t2 = createTrip(
      db, userId,
      { name: "Mum to Dubai", fromCode: "ABV", fromCity: "Abuja", fromTz: "Africa/Lagos", fromAirports: ["ABV"], toCode: "DXB", toCity: "Dubai", toAirports: ["DXB", "DWC"],
        tripType: "round", dateFrom: date(12), dateTo: date(16), returnFrom: date(38), returnTo: date(42), adults: 1, cabin: "Economy", maxStops: 1, maxLayoverH: 6,
        allowOvernightChange: false, nightFrom: "21:00", nightTo: "03:00", minPrice: 520, maxPrice: 780, currency: "USD" },
      { sample: true },
    );
    const t3 = createTrip(
      db, userId,
      { name: "Home for the holidays", fromCode: "LHR", fromCity: "London", fromTz: "Europe/London", fromAirports: ["LHR"], toCode: "ACC", toCity: "Accra", toAirports: ["ACC"],
        tripType: "one-way", dateFrom: date(20), dateTo: date(24), adults: 1, cabin: "Economy", maxStops: 1, maxLayoverH: 8, allowOvernightChange: false,
        nightFrom: "18:00", nightTo: "23:59", minPrice: 480, maxPrice: 720, currency: "USD" },
      { sample: true },
    );
    db.prepare("UPDATE trips SET status = 'approval' WHERE id = ?").run(t1.id);
    db.prepare("UPDATE trips SET status = 'blocked' WHERE id = ?").run(t2.id);

    const series: [string, number[]][] = [
      [t1.id, [1265, 1240, 1290, 1210, 1225, 1190, 1205, 1180, 1160, 1175, 1130, 1120, 1095, 1080]],
      [t2.id, [810, 790, 805, 770, 760, 742, 755, 720, 705, 690, 700, 668, 655, 640]],
      [t3.id, [790, 805, 780, 770, 788, 760, 772, 758, 765, 750, 761, 748, 755, 742]],
    ];
    const insCheck = db.prepare(
      "INSERT INTO fare_checks (id, user_id, trip_id, at, status, cheapest_total_usd, fares_count, sample) VALUES (?, ?, ?, ?, ?, ?, ?, 1)",
    );
    let lastT1Check = "";
    for (const [tripId, vals] of series) {
      vals.forEach((v, i) => {
        const id = newId("fc_");
        insCheck.run(id, userId, tripId, day(i - 13, "18:40"), "ok", v, tripId === t1.id && i === 13 ? 4 : 1);
        if (tripId === t1.id && i === 13) lastT1Check = id;
      });
    }
    const insFare = db.prepare(
      `INSERT INTO fares (id, user_id, check_id, trip_id, airline, flight, depart, arrive, stops, layover_mins, base, bags, fees, currency, total_usd, valid, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'USD', ?, ?, ?)`,
    );
    const fares: [string, string, string, number, number, number, number, number, number, string | null][] = [
      ["Qatar Airways", "QR1405", day(20, "20:40"), 0, 0, 1010, 0, 70, 1, null],
      ["EgyptAir", "MS914", day(19, "03:30"), 1, 330, 845, 90, 62, 0, "Departs 06:30 local: outside night window"],
      ["Ethiopian", "ET409", day(21, "19:50"), 1, 545, 890, 0, 58, 0, "Layover 9h 5m: over 8h max"],
      ["Emirates", "EK842", day(20, "18:15"), 1, 210, 1035, 0, 84, 1, null],
    ];
    const fareIds: string[] = [];
    for (const [al, fl, dep, stops, lay, base, bags, fees, valid, reason] of fares) {
      const id = newId("f_");
      fareIds.push(id);
      insFare.run(id, userId, lastT1Check, t1.id, al, fl, dep, null, stops, lay, base, bags, fees, base + bags + fees, valid, reason);
    }

    const insB = db.prepare(
      `INSERT INTO bookings (id, user_id, trip_id, fare_id, route, airline, flight, depart, tz, total_usd, status, site, card_label, reference, reason, prepared_at, approval_deadline, updated_at, sample)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'booking.com', 'AV-CARD-1', ?, ?, ?, ?, ?, 1)`,
    );
    const now = new Date();
    const iso = (mins: number) => new Date(now.getTime() + mins * 60_000).toISOString();
    insB.run(newId("b_"), userId, t1.id, fareIds[0], "DOH → LOS", "Qatar Airways", "QR1405", day(20, "20:40"), "Asia/Qatar", 1080, "approval", null, "Waiting for you to confirm payment in Agent Vault (enter CVV)", iso(-11), iso(19), iso(-11));
    insB.run(newId("b_"), userId, t2.id, null, "ABV → DXB", "Emirates", "EK786", day(12, "21:05"), "Africa/Lagos", 640, "blocked", null, "Blocked: over your limit ($40 per transaction)", iso(-90), null, iso(-90));
    insB.run(newId("b_"), userId, t1.id, fareIds[3], "DOH → LOS", "Emirates", "EK842", day(20, "18:15"), "Asia/Qatar", 1119, "denied", null, "You denied it in Agent Vault", iso(-2 * 1440), null, iso(-2 * 1440));

    const act = (mins: number, a: Parameters<typeof logActivity>[2]) => logActivity(db, userId, { ...a, sample: true, at: iso(mins) });
    act(-2 * 1440, { kind: "approval_denied", title: "Approval denied", detail: "DOH → LOS · Emirates EK842 · $1,119. Meno stopped and booked nothing.", tone: "idle", tripId: t1.id });
    act(-140, { kind: "fare_check_done", title: "Fare check done · LHR → ACC", detail: "Cheapest $742, over your max ($720). Not booked: over budget.", tone: "idle", tripId: t3.id });
    act(-90, { kind: "blocked_by_limit", title: "LIMIT HIT → BLOCKED", detail: "ABV → DXB · $640 is over your Agent Vault limit ($40 per transaction). Nothing was paid.", tone: "bad", tripId: t2.id });
    act(-12, { kind: "cheapest_found", title: "Cheapest valid fare found", detail: "$1,080 total (incl. bags & fees) · 2 of 4 fares broke a rule", tone: "watch", tripId: t1.id });
    act(-11, { kind: "av_signin", title: "Signed in to booking.com through Agent Vault", detail: "Login “booking” · Meno saw placeholder tokens only", tone: "watch", tripId: t1.id });
    act(-11, { kind: "approval_needed", title: "Approval needed", detail: "DOH → LOS · Qatar Airways QR1405 · $1,080. Confirm payment in Agent Vault (enter CVV).", tone: "wait", tripId: t1.id });

    const insN = db.prepare("INSERT INTO notifications (id, user_id, channel, priority, title, status, created_at, sample) VALUES (?, ?, ?, ?, ?, ?, ?, 1)");
    insN.run(newId("n_"), userId, "telegram", "important", "Approval needed · DOH → LOS $1,080", "sent", iso(-11));
    insN.run(newId("n_"), userId, "email", "important", "Approval needed · DOH → LOS $1,080", "sent", iso(-11));
    insN.run(newId("n_"), userId, "telegram", "important", "Blocked: over your limit · ABV → DXB", "sent", iso(-90));
    insN.run(newId("n_"), userId, "email", "routine", "Fare check done · LHR → ACC", "in-summary", iso(-140));
  });
}
