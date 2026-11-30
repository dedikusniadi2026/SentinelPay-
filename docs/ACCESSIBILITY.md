# SentinelPay — Accessibility and Localization Evaluation

Last evaluated: 2026-11-06

This document records what was actually checked for WCAG 2.2 AA and bilingual
support. It is an internal evaluation, not an independent certification.

## Scope

- Shared customer and staff shell (sidebar, topbar, breadcrumbs, theme toggle,
  skip link, mobile navigation drawer).
- New/changed pages: customer Privacy & Data (`/privacy`), admin Business
  Intelligence (`/admin/bi`), admin Privacy & Retention (`/admin/privacy`).
- Forms and tables those pages reuse from the shared component CSS.

## What was verified

| Area | Evidence | Status |
|---|---|---|
| Language of page | `<html lang>` follows the selected locale; headless check returned `id` after switching to Indonesian | Pass |
| Skip link | `sp-skip-link` is the first focusable element and jumps to `#main-content` (`DashboardLayout.tsx`) | Pass |
| Focus visibility | Global `:focus-visible` outlines for buttons, links and inputs (`index.css`); drawer and nav items reuse them | Pass by static review |
| Landmarks and headings | Shell uses `header`/`nav`/`main`; panels use `aria-labelledby` pointing at their `h2` | Pass by static review |
| Tables | Data tables use `scope="col"` headers and a visually hidden `<caption>` naming the dataset | Pass |
| Icons | Decorative icons are hidden from assistive tech or paired with visible text labels | Pass by static review |
| Status messages | Save/decision/retention results announce through `role="status"` + `aria-live="polite"` | Pass |
| Forms | Every input/select/textarea has an associated `<label>`; destructive actions require an explicit confirmation checkbox | Pass |
| Keyboard reachability | All actions are native `button`, `input`, `select`, `a` elements (no click-only divs) in the evaluated pages | Pass by static review |
| Reflow | 390 × 844 viewport: `documentElement.scrollWidth === 390`, no horizontal scrolling on `/privacy` | Pass |
| Reduced motion | `prefers-reduced-motion: reduce` disables transitions in `layout.css` | Pass by static review |
| Locale formatting | Dates/times use `Asia/Jakarta` and `Intl`; money uses integer minor units and `Intl.NumberFormat` | Pass |

## Color contrast (calculated from theme tokens)

Contrast ratios use the WCAG relative-luminance formula. Normal text requires
4.5:1; large text and UI boundaries require 3:1.

| Pair | Ratio | Result |
|---|---:|---|
| Dark — body text `#f4f5f7` on `#0a0a0b` | 18.14 | Pass |
| Dark — secondary `#c2c4cc` on `#151517` | 10.47 | Pass |
| Dark — muted `#8b8d97` on `#151517` | 5.52 | Pass |
| Dark — faint `#8a8d98` on `#151517` | 5.51 | Pass (was `#63656f`, 3.4:1) |
| Dark — brand text `#7ba3ff` on `#0a0a0b` | 8.03 | Pass (now a dedicated token) |
| Dark — success `#37c98b` on `#0a0a0b` | 9.32 | Pass |
| Dark — danger `#ff5d6c` on `#0a0a0b` | 6.63 | Pass |
| Light — body text `#0f172a` on `#f4f6fa` | 16.50 | Pass |
| Light — secondary `#334155` on `#ffffff` | 10.35 | Pass |
| Light — muted `#5f6b7e` on `#ffffff` | 5.40 | Pass |
| Light — faint `#66707f` on `#f4f6fa` | 4.63 | Pass (was `#8b95a7`, 3.0:1) |
| Light — brand text `#1f5cf0` on `#ffffff` | 5.46 | Pass (now a dedicated token) |
| Light — success `#0b7d55` on `#ffffff` | 5.15 | Pass (was `#0f9d6a`, 3.5:1) |
| Light — danger `#e11d48` on `#ffffff` | 4.70 | Pass |
| White on brand button `#2f6bff` | 4.50 | Pass (at threshold) |

The token changes above were made because the evaluation found three failures:
`--text-faint` in both themes, brand-colored text links, and the light success
color. Focus and border colors keep the original brand token and pass the 3:1
non-text requirement.

## Localization

- English is the source language; Indonesian is provided for the shared shell
  and the evaluated pages through the project dictionary (`lib/i18n.tsx`).
- The locale switch persists `sentinelpay.locale` in `localStorage` (a UI
  preference only; no tokens or session identifiers are stored there).
- Time zone is fixed to `Asia/Jakarta`; timestamps are rendered with `Intl` and
  labeled in the UI.
- Currency values are formatted per wallet currency and never converted with
  floating-point arithmetic.

## What was not verified

- No automated axe-core/WAVE scan and no screen-reader session (NVDA, JAWS or
  VoiceOver) were run in this environment.
- Keyboard traversal was reviewed statically rather than recorded end to end for
  every page; only the evaluated pages were hand-checked in headless Chrome.
- Contrast was calculated from CSS tokens, not sampled from rendered pixels for
  every component state (hover, disabled, translucent overlays).
- Charts expose text summaries/tables, but a dedicated audio description was not
  produced.
- This evaluation is not a compliance certificate. A production launch should
  include an assisted-technology audit and a manual keyboard walkthrough.
