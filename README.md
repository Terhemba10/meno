# Meno

**Meno remembers to book your flight.** It watches fares for any route, picks the cheapest one inside your budget, prepares the booking through **Agent Vault**, and pings you on Telegram and email to approve payment, without ever seeing your card or password. You do one thing: tap **Approve**.

Built for Celo's *Agents Open for Business* hackathon (Self Labs tracks: **Agent Vault** and **Self Agent ID**).

> Work in progress. Full README (architecture diagram, x402 tx links, ERC-8004 ID, demo video) comes with the submission kit.

## Who it's for
- It's 10 pm, you're home tired after work, and your December trip slipped your mind. At 11:40 pm Telegram buzzes: *"Doha → Lagos, Dec 20, 23:40, $1,080, cheapest this week. Approve?"*
- A student in exam season who forgot the flight home for the holidays.
- Someone who's been saying "I'll book it tomorrow" for two weeks.
- A busy son flying his mum from Abuja to Dubai: set it once, approve when Meno finds the cheapest night flight in budget.

## How judges can test Self Agent ID
1. Open Meno and **sign up** (Continue with Google, or email code).
2. Go to **My ID** → choose **Passport** (or an EU ID card / Aadhaar) → **Verify with Self**.
3. Scan the QR code with the **Self app** and hold your document to the phone so it reads the chip.
4. Meno shows **Verified human owner ✓** with your Self Agent ID in the sidebar. From then on Meno signs its requests with that Self Agent ID and checks the passenger name before booking.

Check whether your document is supported on [Self's coverage map](https://map.self.xyz). Unverified owners can still use Meno (with an "Unverified owner" label); turning on **Only book when I'm Self-verified** makes verification required.

*(The Self flow is wired in Phase 6; until then the My ID screen shows the UI.)*

## Safety
- Meno never sees, stores or logs card numbers, CVV, site passwords, private keys, ID images or document numbers. It only gets Agent Vault placeholder tokens.
- Email codes and session tokens are stored as hashes only.
- Secrets live in `.env.local` (git-ignored). `.env.example` has empty values.

## Live
**https://meno-sand.vercel.app** (Vercel + Turso). Integrations still being built are labelled *coming soon* / MOCK, and no payments run from production yet.

## Run locally
```powershell
npm.cmd install
npm.cmd run dev
```
Copy `.env.example` to `.env.local` and fill it in. Local dev uses a SQLite file (`DATABASE_URL=file:data/meno.db`, then `npm.cmd run db:migrate`); production uses Turso (`npm.cmd run db:migrate:turso`). Checks: `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run check:contrast`.

Airport data: [OurAirports](https://ourairports.com/data/) (public domain), built into `data/airports.json` by `scripts/build-airports.mjs`.
