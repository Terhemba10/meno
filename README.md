# Meno

**Meno remembers to book your flight.** It watches fares for any route, picks the cheapest one inside your budget, and asks you on Telegram and email. You tap **Approve**, then book on the site yourself. It pays for fare data from your own **Agent Vault** wallet and never sees your card or password.

Built for Celo's *Agents Open for Business* hackathon. Meno enters two tracks: **Agent Vault** (Self Labs) and **Stablecoin Corridors** (Textile FX). It also uses Self Agent ID.

## Who it's for
- It's 10 pm, you're home tired after work, and your December trip slipped your mind. At 11:40 pm Telegram buzzes: *"Doha → Lagos, Dec 20, 23:40, $1,080, cheapest this week. Approve?"*
- A student in exam season who forgot the flight home for the holidays.
- Someone who's been saying "I'll book it tomorrow" for two weeks.
- A busy son flying his mum from Abuja to Dubai: set it once, approve when Meno finds the cheapest night flight in budget.

## Named user story

> Placeholders. They are filled in only after a real booking.

**[NAME]** needed **[TRIP, e.g. Doha → Lagos]** on **[DATES]**. Meno checked the fares **[NUMBER]** times, found **[FARE FOUND]**, and asked first. [NAME] pressed Approve. Booking reference: **[BOOKING REF]**.

## Verify in 1 minute

| What | Proof |
| --- | --- |
| ERC-8004 agent #10176 | [Registration transaction](https://celoscan.io/tx/0xc35ddd7e07da36a768bb84f70b28bfa8f1d4dbfac9cc9f25bee5cd25ceb0ddbc) and [registration file](https://meno-sand.vercel.app/agent-registration.json) |
| Attribution tag | `celo_3b809d9d0629`, in that same transaction |
| x402 payment 1 | [`0xe0ba…0e1c`](https://celoscan.io/tx/0xe0ba869ef59f468d15cd3f9e192899195c8cb0a9bfa23e972abf364225fa0e1c) |
| x402 payment 2 | [`0x351e…b226`](https://celoscan.io/tx/0x351ead301fac05b5a7da74d732f1af1814005e1a38adf87216b2b3555c55b226) |
| x402 payment 3 | [`0x8b58…11fa`](https://celoscan.io/tx/0x8b5804556455b68fa2e53c723319b959045869a57f8fd0b1abfc9849f55911fa) |
| Agent Vault sign-in log | Two real test sign-ins, 2 Dec 2026, 19:29 and 20:27 (Riyadh). Test — Booking.com automation since disabled (terms A15.2). |
| $40 limit block | Agent Vault refused a $77 hotel with `limit_reached`. Test — Booking.com automation since disabled (terms A15.2). |
| Second-user test | [QA report](docs/QA-REPORT.md): another person signed in and connected their own Agent Vault. No payment. |
| x402 seller endpoint | [`POST /api/x402/fare-check`](https://meno-sand.vercel.app/agents). No sale yet. |
| Self Agent ID changes the product | [`src/server/seller/seller.ts`](src/server/seller/seller.ts): free checks per person, or refused. Tests: [`tests/seller.test.ts`](tests/seller.test.ts) |

## Pay in Nigeria (Stablecoin Corridors, Textile FX)

Pay a person in Nigeria in digital naira (cNGN) from USD₮, with one Approve on Telegram.

1. Save the person: name, Celo wallet, note.
2. Type an amount in naira or USD₮. Meno shows Textile's live price.
3. Press Approve or Decline on Telegram or in the app. Each answer works once, for 30 minutes.
4. Meno swaps USD₮ to cNGN on Textile FX, then sends the cNGN to the person.
5. Activity shows every Celoscan link. The shareable receipt has no names.

Safety: Celo mainnet only. Only the owner can send at launch. 10 USD₮ a day by default. The price may move 1% at most. Meno approves only the exact amount, only for Textile's contract. Each transaction is saved before it is sent, so a crash can't pay twice. Every transaction carries `celo_3b809d9d0629`. Code: [`src/server/payout`](src/server/payout). Tests: [`tests/payout.test.ts`](tests/payout.test.ts).

| Proof | Transaction |
| --- | --- |
| Wallet that swaps and sends | [`0x5a18…1330`](https://celoscan.io/address/0x5a181D2a9eFa45Acb158f0c8A0b78A1F733B1330) (ERC-8004 #10176) |
| Tagged USD₮ approval | [NOT MADE YET] |
| Tagged Textile FX swap, USD₮ → cNGN | [NOT MADE YET] |
| Tagged cNGN transfer to a person outside the team | [NOT MADE YET] |

Honest notes: no real payment has been made yet. [Textile's terms](https://app.textilecredit.com/terms) allow use except in listed places. We could not find cNGN's terms of use. Turning cNGN into bank naira is done by the person, under the rules of the service they use.

## Meno sells fare checks to other agents

Rules and examples: [/agents](https://meno-sand.vercel.app/agents).

| Caller | Rule |
| --- | --- |
| Valid Self Agent ID | 5 free checks a day **per person** (all their agents share them), then 0.03 USD₮ |
| No Self Agent ID | Always 0.03 USD₮, up to 10 paid requests an hour |
| Fake, old or reused proof | Refused (401) |

- Meno sells its own analysis: one pick, price drops and the 14-day low. It credits the source (MrScraper data, bought through Buy). The list of fares isn't sold, because the reselling terms are unclear.
- Payments go to Meno's agent wallet through Celo's x402 facilitator. No fares means no charge.
- Answers are saved for 15 minutes. Fresh checks from the owner's wallet have a daily cap, 0 by default.
- The total is fare + bags + seats when the source lists them. If not, Meno says "fees unknown".
- Payments open once the owner adds an `X402_API_KEY`.

## Book this (you book it yourself)

Meno finds the deal, checks your max booking price and asks Approve or Decline. After a yes, it gives you the link. You book and pay on the site yourself.

## Honest note about Booking.com

On 2 December 2026 we tested Booking.com sign-in and one hotel page through Agent Vault. We had not read Booking.com's terms first. [Section A15.2](https://www.booking.com/content/terms.html) forbids automated assistants without written permission, for sign-in, search and booking.

On 3 December 2026 we removed all of it. Meno can no longer open, read or fill in any website. The old log entries are kept and marked "test — Booking.com automation since disabled (terms A15.2)". No booking was made with it.

## How judges can test Self Agent ID
1. Open **https://meno-sand.vercel.app** and sign up with **Continue with Google**.
2. Go to **My ID**, choose **Passport** (or an EU ID card / Aadhaar), then **Verify with Self**.
3. Scan the QR code with the **Self app** (or tap *Open in the Self app* on your phone) and hold your document to the phone so it reads the chip.
4. Keep the page open: it turns **Verified human owner ✓** by itself. Your Self Agent ID appears in the sidebar and on My ID.
5. Click **Send a signed test request**: Meno signs a request with your Self Agent ID and Meno's public verifier (`POST /api/self/verify`) checks the signature against the Self registry on Celo.

What it changes: Meno signs its requests with your Self Agent ID and checks that the trip's passenger name matches your Self-verified name before booking. Unverified owners can still use Meno (labelled *Unverified owner*); **Settings → Only book when I'm Self-verified** makes it required.

Privacy: Meno keeps only Self's proof result, your Self Agent ID and your verified name. It never sees or stores document numbers, photos or birth dates. Coverage: [Self's map](https://map.self.xyz) (passports from many countries; ID cards: EU and Aadhaar).

## Wallets and on-chain identity (Celo mainnet)
| Role | Address | |
| --- | --- | --- |
| **Meno agent wallet**: the Loops House agent wallet; sends Meno's tagged transactions, including the ERC-8004 registration | `0x5a181D2a9eFa45Acb158f0c8A0b78A1F733B1330` | [Celoscan](https://celoscan.io/address/0x5a181D2a9eFa45Acb158f0c8A0b78A1F733B1330) |
| **Agent Vault wallet**: pays Meno's x402 fare checks (0.023 USD₮ each) through Agent Vault's `pay_request`; Agent Vault holds its key | `0x74e934471c5f603592baa1283e6a030a978a4f17` | [Celoscan](https://celoscan.io/address/0x74e934471c5f603592baa1283e6a030a978a4f17) |

Why two wallets: Agent Vault's wallet can only pay Buy x402 routes (its only wallet tool is `pay_request`; it never signs arbitrary transactions or messages), so it can't send ERC-8004's `register()` or sign `setAgentWallet`. Meno's agent wallet registers the identity; the registration file links the Agent Vault wallet as Meno's x402 payer.

**ERC-8004 identity:** registry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` ([Celoscan](https://celoscan.io/address/0x8004A169FB4a3325136EB29fA0ceB6D2e539a432)); registration file: [`/agent-registration.json`](https://meno-sand.vercel.app/agent-registration.json) (`x402Support: true`, Agent Vault wallet under `services`). **Agent ID: [#10176](https://celoscan.io/tx/0xc35ddd7e07da36a768bb84f70b28bfa8f1d4dbfac9cc9f25bee5cd25ceb0ddbc)**, registered 28 Nov 2026 from the Meno agent wallet (owner and `agentWallet`), transaction [`0xc35d…ddbc`](https://celoscan.io/tx/0xc35ddd7e07da36a768bb84f70b28bfa8f1d4dbfac9cc9f25bee5cd25ceb0ddbc) (tagged; `verifyTx` → `celo_3b809d9d0629`, `celo_7b343ec80401`).

**Photos** (Unsplash licence): plane wing by [Johny Goerend](https://unsplash.com/photos/KB9r_hTzyeQ), airport terminal by [Artur Tumasjan](https://unsplash.com/photos/KZSNMN4VxR8), travellers by [Briana Tozour](https://unsplash.com/photos/rUXh5USKfUQ).

**Sign-in security:** optional two-factor sign-in (authenticator app with backup codes, or an email code). Keys are encrypted; codes are stored only as hashes.

**Your own limits:** every user sets their own budget for each trip, daily x402 cap, automatic paid checks per day (0 by default) and max booking price. With 0 automatic checks, Meno sends Approve and Decline buttons before every paid check. Each approval works once, for 30 minutes, and pays only from that user's own Agent Vault wallet. Agent Vault's own approvals always happen in Agent Vault.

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
**https://meno-sand.vercel.app** (Vercel + Turso). Real x402 fare checks run from production, each one approved by the owner. Accounts that haven't connected Agent Vault get a practice run, clearly labelled MOCK, with no payment.

## Run locally
```powershell
npm.cmd install
npm.cmd run dev
```
Copy `.env.example` to `.env.local` and fill it in. Local dev uses a SQLite file (`DATABASE_URL=file:data/meno.db`, then `npm.cmd run db:migrate`); production uses Turso (`npm.cmd run db:migrate:turso`). Checks: `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run check:contrast`.

Airport data: [OurAirports](https://ourairports.com/data/) (public domain), built into `data/airports.json` by `scripts/build-airports.mjs`.
