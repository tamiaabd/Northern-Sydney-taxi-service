# Safari UI audit — 8 October 2026

## Result

Tested the production export with **WebKit 26.6 on Windows**, using touch/mobile Safari profiles and a desktop Safari profile. All **665 route/viewport checks across 133 exported routes** and **33 focused UI checks** passed after the fixes. The error page was excluded.

- Every route: 320 × 568, 375 × 812, 812 × 375, 1024 × 768, and 1440 × 900.
- Home and both airport heroes: also checked at 390 × 844 and 768 × 1024. Images loaded, selected the appropriate mobile/desktop artwork, retained a visible image area, and produced no page-level horizontal overflow.
- Booking checks: home booking navigation, airport-mode activation, each airport's preset and form scroll, outbound and return date fields, date-edit focus, expanded contact inputs, minimum 16px text input fonts on touch devices, and payment dropdown placement.
- Privacy and navigation checks: expanded choices remain within a short phone screen; the landscape menu scrolls and its last link remains reachable; the privacy panel has its intended white background.
- Contact checks: the page fits a 320px phone and the submit button renders white text on navy.
- The production build, typecheck, and 38 relevant booking, confirmation, contact, consent, and analytics unit tests passed. Two native-picker fallback regression cases were added.

Raw evidence: [baseline report](../artifacts/safari-audit/baseline/report.json), [final report](../artifacts/safari-audit/final/report.json), [audit runner](../artifacts/safari-audit/audit.mjs).

## Fixes

1. Capped the privacy panel to the viewport and enabled internal scrolling. Previously its top was **159px above** a 375 × 568 screen when choices were expanded.
2. Corrected its unsupported `bg-white/98` class to `bg-white/[0.98]`. Previously the panel's background was transparent, allowing its text to overlap the hero and header behind it. Also corrected three unsupported `bg-navy/8` icon backgrounds to the explicit 8% opacity syntax.
3. Capped public and shared-admin mobile menus to the viewport below their header. The public menu previously ended at **441px** on a **320px-high** landscape screen.
4. Allowed the legal/contact grid to shrink and long contact details to wrap. The Contact page previously had a **394px** document width on a **375px** screen.
5. Focused the scheduled date input before invoking its native picker. WebKit can expose `showPicker()` without focusing the input; unavailable/throwing picker APIs retain the focus-and-click fallback.
6. Replaced undefined Contact button colour tokens with the existing navy background and gold focus ring. The white button text now has a rendered background on touch screens.

Added document-level landscape safe-area padding, matching padding for fixed privacy/admin navigation overlays, safe-area anchor scroll padding, and a viewport height cap for the booking cancellation dialog. Existing iOS date input sizing and input font rules were retained.

## Limits and remaining verification

- This is WebKit engine testing, **not a physical iPhone, iPad, or Mac Safari session**. Playwright's WebKit is built from WebKit sources and can differ from released Safari; Apple platform fonts, native picker presentation, keyboard/browser-bar transitions, actual notch inset values, VoiceOver, and installed-web-app behavior still need Apple-device verification. See [Playwright browser documentation](https://playwright.dev/docs/browsers) and [WebKit's safe-area guidance](https://webkit.org/blog/7929/designing-websites-for-iphone-x/).
- Admin route checks cover **sign-in screens only**. Authenticated admin layouts were inspected statically, including menu, bottom navigation, date controls, range controls, and dialog sizing. No admin session was used or simulated.
- External services were blocked during browser tests. No bookings, contact messages, payments, admin updates, or measurement events were sent. Address search, real network error handling, and payment-provider pages were outside this UI audit.
- Lint passes for the changed components other than the existing `steps.tsx` issues: the contact auto-open effect's `react-hooks/set-state-in-effect` error and an `aria-invalid` warning on its selector button. Those predate this audit and were retained.
- Changes are local; no deployment was performed.

## Screenshots

| Before: privacy panel background | After: background and viewport cap |
| --- | --- |
| ![Transparent panel overlaps the hero](../artifacts/safari-audit/overlay-before-background-fix.png) | ![White privacy panel fits the short viewport](../artifacts/safari-audit/final/privacy-short-iphone.png) |

[Landscape menu](../artifacts/safari-audit/final/menu-landscape.png) · [Home](../artifacts/safari-audit/final/home-iphone.png) · [Sydney Airport](../artifacts/safari-audit/final/sydney-airport-iphone.png) · [Western Sydney Airport](../artifacts/safari-audit/final/western-sydney-airport-iphone.png) · [Contact page](../artifacts/safari-audit/final/contact-iphone.png)

## Reproduce

The audit runner uses an isolated installation of Playwright and its matching WebKit binary, without changing application dependencies. In PowerShell, after building the app and installing Playwright/WebKit:

```powershell
$env:SAFARI_PLAYWRIGHT_MODULE = 'C:/path/to/playwright/index.mjs'
node artifacts/safari-audit/audit.mjs final
```

The runner starts its own local server for `out/`, blocks external requests, and writes reports and screenshots under `artifacts/safari-audit/final/`. An authenticated admin test or real-device session should be a separate run.
