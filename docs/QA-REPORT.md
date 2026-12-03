# QA report

Checked on 2 December 2026, before the demo video. Live site: https://meno-sand.vercel.app

**No payments, card fills or on-chain transactions were made.** No paid fare check was allowed during the test. The scheduler, card fills and the Booking.com sign-in stayed off.

## Pages

Every page was opened in light and dark mode, at 1440 and 390 pixels wide, with your account and a throwaway account (now deleted).

| Page | Result | Notes |
| --- | --- | --- |
| Sign-in, Sign-up | Pass | A wrong email address is refused. Google sign-in opens Google. |
| Overview | Fixed | Links are easier to tap. "Coming soon" text removed. |
| Trips, New trip | Fixed | Impossible or past dates are refused. "Price history" is easier to tap. |
| Fare watch | Pass | |
| Bookings | Pass | The old practice booking was deleted. |
| Approvals | Pass | |
| Activity: Timeline | Fixed | Celoscan links are easier to tap. No `[MOCK]` entries. |
| Activity: Notifications | Fixed | Text was cut off on phones. The 8 old `[MOCK]` alerts were deleted. |
| My ID (Self) | Pass | The page works. A real Self scan was not tested. |
| Spending rules | Fixed | The page title was cut off on phones. |
| Wallet | Fixed | It waits at most 3 seconds for the balance. |
| Settings, Security | Fixed | Links are easier to tap. Wrong values are refused. |
| Get started | Pass | |
| Privacy, Terms, Approve link page, 404 | Fixed | Old wording in Terms replaced. |

## Features

| Feature | Result | Notes |
| --- | --- | --- |
| Code checks | Fixed | 0 lint problems, 0 type errors, 127 tests passed on this run, the build works. |
| Known package security problems | Fixed | 6 before, 0 now. |
| Secrets in the repo and its history | Pass | None found. `.env.local` is ignored by git. |
| Private pages and routes | Pass | All refuse visitors who are not signed in. |
| Other people's data | Pass | The throwaway account could not see your trip. |
| Scheduled fare-check route | Pass | Refuses a missing or wrong secret. |
| Approve / Decline safety | Pass | Automatic tests: one use, 30 minutes, signed, confirm page. |
| Decline in Telegram | Pass | Done by the owner on 2 December. |
| Two-factor sign-in | Pass | Wrong code refused live. Backup codes and try limits covered by automatic tests. |
| Sign out, expired session | Pass | Both lead back to sign-in. |
| Page older than the server | Pass | Shows "Meno was updated" and a Reload button. |
| Error messages | Fixed | Plain words, never raw answers. |
| Security headers | Fixed | Other sites can't show Meno inside a frame. |
| Speed | Fixed | The site now runs next to its database. Pages answer in about 0.3 s and finish in under 1 s. The first visit after a quiet time takes 2 to 3 s or more. |
| Links | Pass | App, README and registration links open. Unsplash blocks automatic checks but opens in a browser. Celoscan links were only checked for an answer. |
| Telegram bot | Pass | A linked chat gets help. A stranger gets no answer, on purpose. |
| Test alert | Needs Terhemba | One Telegram message and one email were sent. Decline was pressed in Telegram. The email buttons still need a press. |
| Text | Fixed | Most text was read and corrected. Not every sentence was checked one by one. |

## Full live test, second run

This run finished completely on 2 December 2026, after the fixes above.

| Check | Result |
| --- | --- |
| Page visits | 128: 19 different pages, light and dark, computer and phone sizes |
| Problems found | 1: cut-off text in Notifications on phones. Fixed and checked again. |
| Console errors, failed requests, pages too wide | 0 |
| `[MOCK]`, "undefined", "NaN" or "coming soon" on screen | 0 |
| Links that don't open | 0 of 49 |
| Page speed | Half of the pages loaded in under 1.3 s. 13 of 128 took over 3 s, measured on the owner's computer. |
| Another user's trip | Hidden |
| Another user's wallet | Hidden |
| A daily cap of 99 | Refused. 0.10 was saved for that user only. |
| Sign-out and expired sign-in | Both lead to the sign-in page |
| "Meno was updated" message | Shown |

## Known limits

- Screens were checked by script for errors, width, cut-off text and tap size. They were not all looked at by eye.
- Pages were timed from the owner's computer, where a slow connection adds time.
- Accounts without Agent Vault get a practice run, labelled `[MOCK]`.
- The 19:31 failed sign-in on 2 December still shows an old session ID.
- The account time zone is Asia/Riyadh. It has the same time as Asia/Qatar.

## Every user's own limits (2 December 2026)

Tested on the live site with a throwaway account (now deleted). Nothing was paid.

| Check | Result |
| --- | --- |
| Shared paid-check number | Removed |
| Automatic paid checks per day | Each user's own. Starts at 0. 50 refused, 2 saved. The owner's number did not change. |
| 0 automatic checks | Meno asks and pays nothing, also in scheduled checks (automatic tests) |
| Daily number with 10 checks at the same moment | Never exceeded (automatic test) |
| Max booking price | Each user's own. -5 refused, 900 saved. |
| Fare above the max | Meno says so and asks for nothing. Also when the max is lowered after Meno asked (automatic test). |
| Sign-in page | Google only. The owner can still use an email code at `/sign-in?with=email`. |
| Another person asks for an email code | Refused. No code is made or sent. |
| Notifications settings | "Email alerts need a verified domain – use Telegram." No email switches. |
| Email alerts for another user | Marked "not sent" with the reason. Never shown as sent. |
| The owner's email settings | Unchanged |
| Sign-in, card-fill and scheduler switches | Still for everyone, owner only, all off |
| Automatic tests | 137 pass |

**Tested by a second user (2 December 2026, live site, confirmed in Meno's records):** they signed in with Google, connected their own Agent Vault and pressed "Check fares now". Meno saw no wallet in their Agent Vault yet. They created no trip, connected no Telegram, gave no approval and made no payment.

Not tested: a paid check by a second user, and a real paid check under the new rules.

### What a judge sees

1. **Sign-in:** one button, Continue with Google.
2. **Overview and Get started:** their own empty account. They can't see the owner's trips or wallet.
3. **Without Agent Vault:** they create a trip and run a practice check. It is marked `[MOCK]` and pays nothing.
4. **With their own Agent Vault:** Meno asks before every real check. Approve pays 0.023 USD₮ from their own wallet.
5. **Settings:** their own automatic checks (0), max booking price and daily cap.
6. **Alerts:** on Telegram, once they connect it. No email.
7. **Booking.com sign-in and card payments:** switched off. The sign-in button is grey and says why.

## Selling fare checks, true total and Book this (3 December 2026)

Nothing was paid, filled or booked. All switches stayed off.

| Check | Result |
| --- | --- |
| Automatic tests | 191 pass (54 new) |
| Caller with Self Agent ID | 5 free, then 402. Two agents of one person share the 5. Ten calls at once still get 5. |
| Caller without Self Agent ID | Always pays. The 11th paid request in an hour gets 429. |
| Fake, expired, future or replayed proof | Refused with 401, also together with a payment |
| Fresh-check cap 0 | Never buys. No charge and no free check used. |
| Eight callers at once with a cap of 2 | 2 bought |
| Wrong price, receiver, token or chain | Refused |
| Same payment twice at once | One answer, one charge |
| Payment fails or the answer is lost | No fares given; the payment can't be used again |
| What is sold | Meno's own pick and price signals, with credit. Never the list of fares (automatic test). |
| True total | Bags and seats added when listed; otherwise "fees unknown" |
| Warnings | Long and overnight layovers, possible self-transfer |
| Fare history | "Lowest in 14 days" and price drops; different travel days are never compared |
| Book this, switched off | Asks nothing; the Agent Vault actions refuse |
| Book this, pretend browser | Hotel and flight finish. The final button is pressed once at most. |
| Book this stops itself | Higher total, total not on the page, zero or two final buttons, limit refusal, decline, lowered max |

Not tested: a real sale, a real Self proof at the seller, and a real booking. The flight form is the least certain: every airline site is different. If Meno isn't sure, it stops and presses nothing.

## Booking.com automation removed (3 December 2026)

Booking.com's terms (A15.2) forbid automated assistants. The sections above about Booking.com sign-in and the automatic "Book this" describe code that no longer exists.

| Check | Result |
| --- | --- |
| Agent Vault actions Meno can use | Only four: list placeholders, pay x402, check a payment, close a session (automatic test) |
| Booking.com addresses and browser actions in the code | None (automatic test) |
| Book this | Asks first, gives the link after a yes, and the user books (automatic tests) |
| Automatic tests | 174 pass. Fewer than before, because the removed code's tests went too. |
| Buy flight search | Switched off by Buy ("disabledForReview"). Real fare checks can't run until it returns. |

## Pay in Nigeria (3 December 2026)

No real transaction was made. The switch is off.

| Check | Result |
| --- | --- |
| Automatic tests | 200 pass (26 new) |
| Crash while sending any of the three transactions | Never pays twice |
| Six tabs at once | One swap and one transfer |
| Daily limit | Checked when asking and again at the yes |
| Worse price, another contract, not enough money | Stops before the swap |
| Failed swap or transfer | Stops, says where the money is, never tries again |
| Not the owner, switched off, paused, declined | Nothing is signed |
| Tag | On every transaction |
| Textile live price | Works (free, nothing signed) |

Not tested: a firm Textile quote, a real swap and a real transfer.

## Self ID removed (3 December 2026)

The owner could not verify with Self, so it was taken out. Older sections that mention My ID, Self or free checks describe code that no longer exists.

| Check | Result |
| --- | --- |
| My ID page, setup step, badges, "Only book when I'm Self-verified" | Removed |
| Seller | Every caller pays 0.03 USD₮, up to 60 paid requests an hour (automatic tests) |
| `@selfxyz/agent-sdk` | Removed |
| ERC-8004 #10176 and Agent Vault | Kept |
| Automatic tests | 183 pass. Fewer, because the removed code's tests went too. |

## First Pay in Nigeria payment (3 December 2026)

| Check | Result |
| --- | --- |
| Approval, swap and transfer | All succeeded on Celo, all with the tag |
| Problem found | After the swap, an old balance was read and Meno stopped. Nothing was lost. |
| Fix | Meno waits until Celo's server has caught up, then reads again (3 new tests) |
| Transfer | Sent once, with a one-time script, after the owner's yes. No second swap. |
| Automatic tests | 195 pass |

Not tested: the fixed flow with a second real payment.

## Kiwi.com as the free fare source (3 December 2026)

| Check | Result |
| --- | --- |
| Automatic tests | 208 pass |
| Real search DOH to LOS, 18 to 22 Dec | 28 fares. Cheapest that fits the trip's rules: Qatar Airways QR 1407, $1,064, direct. |
| Real search DOH to ABV, 17 Dec | 28 fares. Cheapest with one stop at most: Egyptair MS 938 + MS 877, $1,028. |
| Money spent | 0 |
| Buy on again | Meno asks for the paid check, as before (automatic test) |
| Kiwi prices in what Meno sells | Never (automatic test) |

Not tested: "Check fares now" on the owner's own account, and the real Telegram and email alert.

## Automatic fare checks (3 December 2026)

| Check | Result |
| --- | --- |
| Check every | 30 or 40 minutes, 1, 3, 6, 12 hours, or Off. 1 hour for new users. |
| Ten scheduler calls at once | One check per trip and interval |
| Alerts | Only for a first fare, a price drop, a new cheapest fare, or a fare entering the budget |
| Paid checks | Never, unless the user's "Automatic paid checks per day" is above 0 |
| Kiwi.com limits | 60 a day for each user. Waits 30 minutes up to 6 hours when asked to slow down. |
| Wrong scheduler secret | Refused (401) |

# Final check before submission (3 December 2026)

Older sections above describe earlier versions. This is the current state. Nothing was spent.

| Area | Result | Notes |
| --- | --- | --- |
| Lint, types, build | Pass | 0 warnings |
| Automatic tests | Pass | 226 |
| Package security | Pass | 0 known problems |
| Secrets in the repo and its history | Pass | 13 secret values searched for, none found. `.env.local` and `send.mjs` are git-ignored. |
| Leftover code | Fixed | One unused file removed |
| Same alert sent twice by two runs at once | Fixed | Each alert is now taken by one run (new test) |
| Daily summary email | Fixed | Nothing called it. The fare timer does now. |
| README story, claims and dates | Fixed | Matches the real data |
| Pay in Nigeria rules | Pass | Owner only, one Approve each, daily limit, 1% guard, no second swap, tag on every transaction |
| Approvals | Pass | Single use, 30 minutes, email needs the confirm page |
| Scheduler door | Pass | 401 without the right secret, 405 for GET |
| Telegram door | Pass | 401 without its secret |
| Pages: Overview, Trips, Fare watch, Bookings, Approvals, Activity, Spending rules, Pay in Nigeria, Wallet, Settings, setup, agents, privacy, terms | Pass | Live site, 1440 and 390 wide, light and dark: no errors, nothing too wide |
| Links | Pass | 28 links collected; the ones on Meno's own site open |
| Free check, new DOH to DXB trip | Pass | Labelled "source: Kiwi.com", links go to kiwi.com, 0 paid |
| No fare fits | Pass | Says why for each fare |
| Check every | Pass | All 7 choices save |
| Celoscan links | Pass | 3 fare payments, 2 swaps, 2 transfers, 2 approvals and the registration match. All 7 from the agent wallet carry the tag. |
| One test alert | Pass | Sent once on Telegram and once by email |
| Throwaway account | Deleted | |
| Phone screens, real Approve on Telegram, 2FA, timer on cron-job.org | Needs Terhemba | |

## Selling fare checks removed (3 December 2026)

The seller endpoint, its page, settings, tests and packages are gone. Older sections that mention it describe code that no longer exists. Nothing was ever sold.

## AskBots review (3 December 2026, 5/10) and fixes (4 December 2026)

| Finding | Result |
| --- | --- |
| "/" showed only a sign-in wall | Fixed: signed-out visitors get a public front page |
| /llms.txt, /robots.txt, discovery files, openapi.json were 404 | Fixed: all added, plus sitemap, skill.md and public JSON. `ai-plugin.json` (an old OpenAI plugin format) was not added. |
| No exact price | Fixed: /pricing |
| Claims couldn't be checked; cNGN balance showed 0 | Fixed: proof links, code links, and why the balance is zero |
| AI feature couldn't be tested without signing in | Explained on /about. No public AI input was added. |
| Agents can't act without a person | Kept on purpose: no API to act on accounts or spend |
| Privacy page missed recipients, Kiwi.com, Buy and Textile FX; terms and descriptions were out of date | Fixed |
| Automatic tests | 214 pass |

## Scrutiny before submission (4 December 2026)

| Check | Result |
| --- | --- |
| Types, lint, contrast, build | Pass |
| Automatic tests | 217 pass |
| Package security, secrets in repo history | 0 problems, 0 found |
| Free checks that came back empty (13 of 49 on 3 Dec) | Fixed: Meno asks again, and never saves an empty answer as "no flights" |
| Old card-booking wording and sample data | Fixed |
| Live site with a throwaway account (deleted) | 0 problems; sample data adds and removes; a free check found 30 fares; 65 links, none broken on Meno or the repo |
| Real payments | None made |
