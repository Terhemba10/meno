# Meno testing

Automated checks so far:

| Command | What it proves |
| --- | --- |
| `npm run check:contrast` | Every text/background token pair passes WCAG AA (4.5:1 text, 3:1 non-text) in **both** light and dark themes. Covers the status colours, sidebar, accent, chart lines and the approval count badge. |
| `npm run typecheck` | TypeScript compiles. |
| `npm run lint` | ESLint (Next + React hooks rules). |
| `npm run build` | Production build. |
| `npm test` | Vitest: email codes (case 14), user isolation (case 15), trip validation, settings whitelist, card-number guard, sessions, plain DB rows, airport search. 30 tests. |

The full test plan (cases 1–17 from the brief) is added as each phase lands.

## Manual checklist: themes (Phase 2, checked in the browser 28 Nov 2026)

- [x] With no saved choice, the theme follows the OS (System): light OS → light, dark OS → dark.
- [x] The sun/moon toggle in the top bar switches light ↔ dark instantly.
- [x] The choice is saved (`localStorage["meno-theme"]`) and survives a reload and navigation.
- [x] Settings → Appearance offers Light / Dark / System.
- [x] No flash of the wrong theme on load (next-themes sets the class before first paint).
- [x] Checked in both themes: Overview, Fare watch (chart and budget lines), Get started wizard, Approvals, and the sign-in / code screens.
- [x] The theme is saved on the account and re-applied on a new device (checked 28 Nov: toggle → users.theme = light).

## Manual checklist: layout (Phase 2)

- [x] At 375 px wide: the sidebar collapses to a menu button; the menu opens, closes with Escape, and causes no horizontal scroll.
- [x] Approve in one tap on a phone (full-width button on Approvals).
- [x] The 6-digit code boxes fit at 375 px; "Resend code" counts down from 60 s.
- [x] Self step: Nigeria + ID card shows "Not available for your country yet - use your passport".
- [x] Wizard progress is kept across reloads, and setup resumes at the first unfinished step.

## Manual checklist: data and accounts (Phase 3, checked in the browser 28 Nov 2026)

- [x] Signed-out visitors are redirected to /sign-in.
- [x] Requesting a code for an address Resend's test sender can't reach shows "Meno can't email this address yet… Use Continue with Google". A failed send doesn't start the cooldown.
- [x] A new account lands on Get started, sees the "Verify with Self (recommended)" banner and the "Unverified owner" label.
- [x] Trip form: airport search (doha → DOH, LOS → Lagos), the server rejects a great-deal price above the max, and a valid trip is saved, listed and logged in Activity.
- [x] Add/remove sample data: every sample row is labelled "Sample data"; no invented tx hashes.
- [x] Fare watch chart and fare table come from the database.
- [x] Wallet: paste the address once → QR code, copy button, live balance read from Celo (3.42 USD₮).
- [x] The browser time zone is adopted on the first visit.
- [x] Wizard progress is stored on the account (skip/resume), not in the browser.
- [ ] Email-code sign-in end to end with the owner's email (needs the owner's inbox).
- [ ] Continue with Google (needs GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).
