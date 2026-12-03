# Meno

**Meno is an AI travel agent on Celo.** It watches flight fares, picks the cheapest one that fits your rules, and sends you the booking link on Telegram and email. It also pays people in Nigeria in digital naira. You book flights yourself, and you approve every payment. Meno never sees your card or password.

Built for Celo's *Agents Open for Business* hackathon. Meno enters two tracks: **Agent Vault** (Self Labs) and **Stablecoin Corridors** (Textile FX).

## Who it's for
- People living away from home who don't know when to buy a flight.
- People who send money to family and friends in Nigeria.

## Named user story

Terhemba is a Nigerian living in Doha, Qatar. He built Meno for two jobs of his own.

**Paying people back home.** Before Meno, he sent money through a friend or agent in Doha who had naira. It cost roughly $3–10 each time and took 1–2 days. On 3 December 2026 he used Meno to pay a family member 2,881 cNGN and a friend 2,867 cNGN. The second payment arrived 16 seconds after he pressed Approve. His family receives cNGN and may pay a fee to change it to bank naira.

**Finding a flight home.** Before Meno, he checked airline websites a few times a week and never knew when to buy. Meno made 3 paid checks (0.023 USD₮ each) and, later, free checks for Doha to Lagos. On 28 November it picked Qatar Airways QR 1407 at $959. On 3 December it found the same flight at $1,064 and sent him the booking link.

He funded and approved both payments himself. The two people who got the money are not on the team. A second person signed in and connected their own Agent Vault, but made no payment. There are no independent paying users yet.

## Verify in 1 minute

| What | Proof |
| --- | --- |
| ERC-8004 agent #10176 | [Registration transaction](https://celoscan.io/tx/0xc35ddd7e07da36a768bb84f70b28bfa8f1d4dbfac9cc9f25bee5cd25ceb0ddbc) and [registration file](https://meno-sand.vercel.app/agent-registration.json) |
| Attribution tag | `celo_3b809d9d0629`, in that transaction and in all 6 Pay in Nigeria transactions |
| x402 payment 1 | [`0xe0ba…0e1c`](https://celoscan.io/tx/0xe0ba869ef59f468d15cd3f9e192899195c8cb0a9bfa23e972abf364225fa0e1c) |
| x402 payment 2 | [`0x351e…b226`](https://celoscan.io/tx/0x351ead301fac05b5a7da74d732f1af1814005e1a38adf87216b2b3555c55b226) |
| x402 payment 3 | [`0x8b58…11fa`](https://celoscan.io/tx/0x8b5804556455b68fa2e53c723319b959045869a57f8fd0b1abfc9849f55911fa) |
| Agent Vault sign-in log | Two real test sign-ins, 2 Dec 2026, 19:29 and 20:27 (Riyadh). Test — Booking.com automation since disabled (terms A15.2). |
| $40 limit block | Agent Vault refused a $77 hotel with `limit_reached`. Test — Booking.com automation since disabled (terms A15.2). |
| Second-user test | [QA report](docs/QA-REPORT.md): another person signed in and connected their own Agent Vault. No payment. |
| x402 seller endpoint | [`POST /api/x402/fare-check`](https://meno-sand.vercel.app/agents). No sale yet. |

## Where fares come from

| Source | Cost | When |
| --- | --- | --- |
| Buy flight search (x402 on Celo) | 0.023 USD₮, after your Approve | When it is on |
| [Kiwi.com's public search for AI agents](https://mcp.kiwi.com) | Free | While Buy's search is off. Meno goes back to Buy by itself. |

Kiwi results say "source: Kiwi.com" and have an "Open booking link" button. You book on Kiwi yourself. Kiwi's [terms](https://www.kiwi.com/en/pages/content/terms) (2.6.7) don't allow commercial use or reselling, so Kiwi prices never go into the fare checks Meno sells. We found no terms written only for Kiwi's AI search server.

Automatic checks: each user picks 30 or 40 minutes, 1, 3, 6 or 12 hours, or Off. They are free. Meno sends an alert only for a new cheapest fare, a price drop, or a fare that enters the budget. Limits: 60 free checks a day for each user, and Meno waits when Kiwi.com asks it to slow down.

## Pay in Nigeria (Stablecoin Corridors, Textile FX)

Pay a person in Nigeria in digital naira (cNGN) from USD₮, with one Approve on Telegram.

1. Save the person: name, Celo wallet, note.
2. Type an amount in naira or USD₮. Meno shows Textile's live price.
3. Press Approve or Decline on Telegram or in the app. Each answer works once, for 30 minutes.
4. Meno swaps USD₮ to cNGN on Textile FX, then sends the cNGN to the person.
5. Activity shows every Celoscan link. The shareable receipt has no names.

Safety: Celo mainnet only. Only the owner can send at launch. A daily limit (now 5 USD₮). The owner can pause payments with one button. The price may move 1% at most. Meno approves only the exact amount, only for Textile's contract. Each transaction is saved before it is sent, so a crash can't pay twice. Every transaction carries `celo_3b809d9d0629`. Code: [`src/server/payout`](src/server/payout). Tests: [`tests/payout.test.ts`](tests/payout.test.ts).

| Proof | Transaction |
| --- | --- |
| Wallet that swaps and sends | [`0x5a18…1330`](https://celoscan.io/address/0x5a181D2a9eFa45Acb158f0c8A0b78A1F733B1330) (ERC-8004 #10176) |
| Tagged USD₮ approval, 3 Dec 2026 | [`0x365b…ed84`](https://celoscan.io/tx/0x365b79e787c130f4096afff0d1a8ab2ab993599969aa8a7dfcbca482488bed84) |
| Tagged Textile FX swap, 2 USD₮ → 2,881.39816 cNGN | [`0x6335…b00c`](https://celoscan.io/tx/0x6335876054514dd952c27d0ae664429546a56a2a26a27462aae0b0b9885db00c) |
| Tagged transfer of 2,881.39816 cNGN to the owner's family member in Nigeria (not on the team) | [`0xbfe0…2acf`](https://celoscan.io/tx/0xbfe0020237f226a939cdc46d124a83c058bcaa404c8b13a4650f750de4be2acf) |
| Second payment, to a friend of the owner: approval | [`0x2645…70ec`](https://celoscan.io/tx/0x264509fbc070988cc2646e813fca1862a98855b20d0158a723bfbbee8d8970ec) |
| Second payment: swap, 1.99 USD₮ → 2,867.842476 cNGN | [`0xde33…606e`](https://celoscan.io/tx/0xde33a50d11c39388479a52b64a6b16eb0d867557bfc33d3d85822b6efddb606e) |
| Second payment: transfer of 2,867.842476 cNGN | [`0xd88f…afde`](https://celoscan.io/tx/0xd88fa6ec5ff42ad82f0e13a54d28cadb02d032e40c150cbdd93fe66ab9aaafde) |

Honest notes: the first real payment was made on 3 December 2026, funded by the owner. The swap worked, but Meno then read an old balance and stopped. The bug is fixed and tested, and the transfer was sent by hand with the owner's yes, without a second swap. [Textile's terms](https://app.textilecredit.com/terms) allow use except in listed places. We could not find cNGN's terms of use. The second payment ran from start to finish in Meno, with the fixed code. Turning cNGN into bank naira is done by the person, under the rules of the service they use.

## Meno sells fare checks to other agents

Rules and examples: [/agents](https://meno-sand.vercel.app/agents).

Every caller pays 0.03 USD₮ for each answer, up to 60 paid requests an hour.

- Meno sells its own analysis: one pick, price drops and the 14-day low. It credits the source (MrScraper data, bought through Buy). The list of fares isn't sold, because the reselling terms are unclear.
- Payments go to Meno's agent wallet through Celo's x402 facilitator. No fares means no charge.
- Answers are saved for 15 minutes. Fresh checks from the owner's wallet have a daily cap, 0 by default.
- The total is fare + bags + seats when the source lists them. If not, Meno says "fees unknown".
- Payments are open. Nothing has been sold yet.

## Book this (you book it yourself)

Meno finds the deal, checks your max booking price and asks Approve or Decline. After a yes, it gives you the link. You book and pay on the site yourself.

## How Meno got here: Booking.com test → Kiwi.com

**What we tested (2 December 2026, the date in the Agent Vault log).** Meno signed in to Booking.com through Agent Vault. Agent Vault filled the owner's saved login, and Meno never saw the password. Booking.com sent a one-time code, and the owner typed it on Agent Vault's live page. Meno's own "Sign in to Booking.com" button worked from start to finish on 2 December.

**The safety test.** On 2 December, a real $77 hotel checkout on Booking.com was blocked by the owner's $40 Agent Vault limit before any money moved (`limit_reached`). Agent Vault paused the card, and it was turned on again later.

| Date (Riyadh time) | Evidence | Where |
| --- | --- | --- |
| 2 Dec, 18:30, 19:29 and 20:27 | Signed in to Booking.com through Agent Vault | Meno's Activity; pictures 42 and 43 in `docs/demo` |
| 2 Dec, 19:25 and 20:25 | Booking.com asked for a one-time code; the owner typed it | Meno's Activity |
| 2 Dec, 19:08 | Blocked: over the $40 limit | Meno's Activity; picture 41 in `docs/demo` |
| 29 Nov, 00:23 | x402 fare check, 0.023 USD₮ | [`0xe0ba…0e1c`](https://celoscan.io/tx/0xe0ba869ef59f468d15cd3f9e192899195c8cb0a9bfa23e972abf364225fa0e1c) |
| 29 Nov, 00:35 | x402 fare check, 0.023 USD₮ | [`0x351e…b226`](https://celoscan.io/tx/0x351ead301fac05b5a7da74d732f1af1814005e1a38adf87216b2b3555c55b226) |
| 29 Nov, 01:15 | x402 fare check, 0.023 USD₮ | [`0x8b58…11fa`](https://celoscan.io/tx/0x8b5804556455b68fa2e53c723319b959045869a57f8fd0b1abfc9849f55911fa) |

The pictures stay on the owner's computer and are not in this repo, because they show private account pages. They are shown in the demo video with private details hidden. Old log entries are marked "test — Booking.com automation since disabled (terms A15.2)".

**Why we stopped.** [Booking.com's terms](https://www.booking.com/content/terms.html) (A15.2) don't allow automated or AI assistants without written permission, also for bookings. We had not read them before the test. On 3 December we removed all Booking.com automation from Meno.

**Why Kiwi.com.** Buy's flight search, our x402 source, was switched off for review. Kiwi.com publishes a search server for AI agents. Meno now gets live fares from Kiwi.com and sends you the booking link, and you book yourself. Buy (x402 on Celo) comes back on by itself when it returns.

No booking was ever completed by Meno on Booking.com.

## Wallets and on-chain identity (Celo mainnet)
| Role | Address | |
| --- | --- | --- |
| **Meno agent wallet**: the Loops House agent wallet; sends Meno's tagged transactions, including the ERC-8004 registration | `0x5a181D2a9eFa45Acb158f0c8A0b78A1F733B1330` | [Celoscan](https://celoscan.io/address/0x5a181D2a9eFa45Acb158f0c8A0b78A1F733B1330) |
| **Agent Vault wallet**: pays Meno's x402 fare checks (0.023 USD₮ each) through Agent Vault's `pay_request`; Agent Vault holds its key | `0x74e934471c5f603592baa1283e6a030a978a4f17` | [Celoscan](https://celoscan.io/address/0x74e934471c5f603592baa1283e6a030a978a4f17) |

Why two wallets: Agent Vault's wallet can only pay Buy x402 routes (its only wallet tool is `pay_request`; it never signs arbitrary transactions or messages), so it can't send ERC-8004's `register()` or sign `setAgentWallet`. Meno's agent wallet registers the identity; the registration file links the Agent Vault wallet as Meno's x402 payer.

**ERC-8004 identity:** registry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` ([Celoscan](https://celoscan.io/address/0x8004A169FB4a3325136EB29fA0ceB6D2e539a432)); registration file: [`/agent-registration.json`](https://meno-sand.vercel.app/agent-registration.json) (`x402Support: true`, Agent Vault wallet under `services`). **Agent ID: [#10176](https://celoscan.io/tx/0xc35ddd7e07da36a768bb84f70b28bfa8f1d4dbfac9cc9f25bee5cd25ceb0ddbc)**, registered 28 Nov 2026 from the Meno agent wallet (owner and `agentWallet`), transaction [`0xc35d…ddbc`](https://celoscan.io/tx/0xc35ddd7e07da36a768bb84f70b28bfa8f1d4dbfac9cc9f25bee5cd25ceb0ddbc) (tagged; `verifyTx` → `celo_3b809d9d0629`, `celo_7b343ec80401`).

**Photos** (Unsplash licence): plane wing by [Johny Goerend](https://unsplash.com/photos/KB9r_hTzyeQ), airport terminal by [Artur Tumasjan](https://unsplash.com/photos/KZSNMN4VxR8), travellers by [Briana Tozour](https://unsplash.com/photos/rUXh5USKfUQ).

**Sign-in security:** optional two-factor sign-in (authenticator app with backup codes, or an email code). Keys are encrypted; codes are stored only as hashes.

**Your own limits:** every user sets their own budget for each trip, daily x402 cap, automatic paid checks per day (0 by default) and max booking price. With 0 automatic checks, Meno sends Approve and Decline buttons before every paid check you start, and never starts one by itself. Each approval works once, for 30 minutes, and pays only from that user's own Agent Vault wallet. Agent Vault's own approvals always happen in Agent Vault.

**Tested by a second user:** on 2 December 2026 another person signed in on the live site with Google and connected their own Agent Vault. They made no payment.

**Email:** the test sender reaches only the owner. Other users sign in with Google and get alerts on Telegram. A verified domain in `EMAIL_FROM` opens email for everyone.

**Logo:** the plane in the Meno logo is from [Lucide](https://lucide.dev) icons (ISC licence).

**Attribution:** every transaction Meno sends carries the ERC-8021 tag issued by Loops House, `celo_3b809d9d0629` (plus the SDK's repo-derived `celo_7b343ec80401`). x402 payments can't carry tags (the x402 facilitator submits them, not Meno); their Celoscan links are listed here.

**Real x402 payments (Buy flight search, paid from the Agent Vault wallet):**

| When (UTC) | What | Amount | Transaction |
| --- | --- | --- | --- |
| 28 Nov 2026 21:23 | First real fare check, DOH → LOS (owner approved the new seller in Agent Vault) | 0.023 USD₮ | [`0xe0ba…0e1c`](https://celoscan.io/tx/0xe0ba869ef59f468d15cd3f9e192899195c8cb0a9bfa23e972abf364225fa0e1c) |
| 28 Nov 2026 21:35 | Fare check DOH → LOS, 20 Dec: 59 fares, cheapest valid Qatar Airways QR 1407 · $959 | 0.023 USD₮ | [`0x351e…b226`](https://celoscan.io/tx/0x351ead301fac05b5a7da74d732f1af1814005e1a38adf87216b2b3555c55b226) |
| 28 Nov 2026 22:15 | Fare check DOH → LOS, 21 Dec: 32 fares, cheapest valid Qatar Airways QR 1407 · $959 (fully automatic run) | 0.023 USD₮ | [`0x8b58…11fa`](https://celoscan.io/tx/0x8b5804556455b68fa2e53c723319b959045869a57f8fd0b1abfc9849f55911fa) |

## Safety
- Meno never sees, stores or logs card numbers, CVV, site passwords, private keys, ID images or document numbers. It only gets Agent Vault placeholder tokens.
- Email codes and session tokens are stored as hashes only.
- Secrets live in `.env.local` (git-ignored). `.env.example` has empty values.

## Live
**https://meno-sand.vercel.app** (Vercel + Turso). Free fare checks run on the live site for every account. The three paid x402 checks ran there too, each approved by the owner.

## Run locally
```powershell
npm.cmd install
npm.cmd run dev
```
Copy `.env.example` to `.env.local` and fill it in. Local dev uses a SQLite file (`DATABASE_URL=file:data/meno.db`, then `npm.cmd run db:migrate`); production uses Turso (`npm.cmd run db:migrate:turso`). Checks: `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run check:contrast`.

Airport data: [OurAirports](https://ourairports.com/data/) (public domain), built into `data/airports.json` by `scripts/build-airports.mjs`.
