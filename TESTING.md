# Meno testing

Automated checks so far:

| Command | What it proves |
| --- | --- |
| `npm run check:contrast` | Every text/background token pair passes WCAG AA (4.5:1 text, 3:1 non-text) in **both** light and dark themes. Covers the status colours, sidebar, accent, chart lines and the approval count badge. |
| `npm run typecheck` | TypeScript compiles. |
| `npm run lint` | ESLint (Next + React hooks rules). |
| `npm run build` | Production build, including prerender rules. |

The full test plan (cases 1–17 from the brief) is added as each phase lands.

## Manual checklist: themes (Phase 2, checked in the browser 28 Nov 2026)

- [x] With no saved choice, the theme follows the OS (System): light OS → light, dark OS → dark.
- [x] The sun/moon toggle in the top bar switches light ↔ dark instantly.
- [x] The choice is saved (`localStorage["meno-theme"]`) and survives a reload and navigation.
- [x] Settings → Appearance offers Light / Dark / System.
- [x] No flash of the wrong theme on load (next-themes sets the class before first paint).
- [x] Checked in both themes: Overview, Fare watch (chart and budget lines), Get started wizard, Approvals, and the sign-in / code screens.
- [ ] Saving the theme on the user account: Phase 3 (needs accounts).

## Manual checklist: layout (Phase 2)

- [x] At 375 px wide: the sidebar collapses to a menu button; the menu opens, closes with Escape, and causes no horizontal scroll.
- [x] Approve in one tap on a phone (full-width button on Approvals).
- [x] The 6-digit code boxes fit at 375 px; "Resend code" counts down from 60 s.
- [x] Self step: Nigeria + ID card shows "Not available for your country yet - use your passport".
- [x] Wizard progress is kept across reloads, and setup resumes at the first unfinished step.
