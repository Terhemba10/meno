# QA report

Checked on 2 December 2026, before the demo video. Live site: https://meno-sand.vercel.app

**No payments, card fills or on-chain transactions were made.** The paid fare-check allowance stayed at 0. The scheduler, card fills and the Booking.com sign-in stayed off.

## Pages

Every page was opened in light and dark mode, at 1440 and 390 pixels wide, with your account and a throwaway account (now deleted).

| Page | Result | Notes |
| --- | --- | --- |
| Sign-in, Sign-up | Pass | A wrong email address is refused. Google sign-in opens Google. |
| Overview | Fixed | Links are easier to tap. "Coming soon" text removed. |
| Trips, New trip | Fixed | Impossible or past dates are refused. "Price history" is easier to tap. |
| Fare watch | Pass | |
| Bookings | Needs Terhemba | One old practice booking is still saved. |
| Approvals | Pass | |
| Activity: Timeline | Fixed | Celoscan links are easier to tap. No `[MOCK]` entries. |
| Activity: Notifications | Needs Terhemba | 8 old `[MOCK]` alerts are still there. |
| My ID (Self) | Pass | The page works. A real Self scan was not tested. |
| Spending rules | Fixed | The page title was cut off on phones. |
| Wallet | Fixed | It waits at most 3 seconds for the balance. |
| Settings, Security | Fixed | Links are easier to tap. Wrong values are refused. |
| Get started | Pass | |
| Privacy, Terms, Approve link page, 404 | Fixed | Old wording in Terms replaced. |

## Features

| Feature | Result | Notes |
| --- | --- | --- |
| Code checks | Fixed | 0 lint problems, 0 type errors, 127 tests pass, the build works. |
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
| Test alert | Needs Terhemba | One Telegram message and one email were sent. |
| Text | Fixed | Most text was read and corrected. Not every sentence was checked one by one. |

## Known limits

- Screens were checked by script for errors, width, cut-off text and tap size. They were not all looked at by eye.
- Pages were timed from the owner's computer, where a slow connection adds time.
- Accounts without Agent Vault get a practice run, labelled `[MOCK]`.
- The 19:31 failed sign-in on 2 December still shows an old session ID.
- The account time zone is Asia/Riyadh. It has the same time as Asia/Qatar.
