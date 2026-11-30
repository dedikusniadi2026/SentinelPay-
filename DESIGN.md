# SentinelPay Design System

**Document type:** Product design system and frontend UI standard  
**Applies to:** `apps/web` (React 19 + TypeScript + Vite + React Router + TanStack Query)  
**Version:** 1.0  
**Last updated:** 2026-11-07  
**Status:** Active — the normative reference for all new UI work  
**Owner:** Product Design / Frontend Engineering

---

## 0. How to use this document

### 0.1 What this document is

This is the design and interface standard for SentinelPay. It is written against the **actual implementation** in `apps/web`, not as a greenfield concept. Every value marked **Implemented** was read from the repository; every value marked **Proposed** is a target that must be adopted deliberately, without rewriting working screens in one pass.

The goal is not visual novelty. The goal is a financial product that a customer can trust at 2 a.m. while moving real money, and that an operations team can use for eight hours without fatigue.

### 0.2 Source-of-truth order

When documents and code disagree, resolve in this order:

1. `apps/web/src/index.css` — colour, theme, global focus, base typography.
2. This document — layout, component, interaction, and page rules.
3. `apps/web/src/components/layout/layout.css` — application shell and shared primitives.
4. `apps/web/src/features/shared/pages.css` — shared page/component primitives.
5. Feature CSS (`admin.css`, `wallets.css`, `transfers.css`, …) — page-local composition only.

Feature CSS is never allowed to redefine a global token or fork a shared component for visual preference.

### 0.3 Status legend

| Marker | Meaning |
|---|---|
| **Implemented** | Present in the repository and usable today. |
| **Partial** | Present but incomplete, inconsistent, or missing required states. |
| **Proposed** | Approved target in this document; not yet implemented. Do not claim it exists. |
| **Forbidden** | Must not be added. |

### 0.4 Naming reconciliation: SentinelPay identifiers

| Layer | Current value | Rule |
|---|---|---|
| Repository, product, engineering, security documentation | **SentinelPay** | Stable. Do not rename packages, env vars, API paths, DB identifiers, cookies, audit events, or storage keys. |
| Customer-facing display brand | **SentinelPay** (`BRAND_NAME` in `apps/web/src/components/brand/brand-mark.tsx`) | Display copy only. Must come from the brand module, never be hard-coded into CSS or scattered strings. |
| Package scope | `@sentinelpay/*` | Never changed for branding. |
| Session cookie | `sentinel.sid` | Never changed for branding. |
| UI preference storage | `sentinelpay-theme`, `sentinelpay.locale` | UI preferences only. Never store tokens or session identifiers. |
| Webhook signature header | `X-SentinelPay-Signature` | Protocol identifier. Never changed for branding. |

**Branding is content, not architecture.** A future rename must be a change to brand constants, document titles, and translation copy — not a sweeping find-and-replace across identifiers.

### 0.5 Current implementation snapshot

| Area | Status | Evidence |
|---|---|---|
| Colour tokens and dual theme | **Implemented** | `index.css` defines dark (`:root`) and light (`:root[data-theme="light"]`) palettes. |
| No-flash theme bootstrap | **Implemented** | Inline script in `index.html` sets `data-theme` before paint; `use-theme.ts` persists `sentinelpay-theme`. |
| Application shell | **Implemented** | 248 px sidebar, 72 px sticky topbar (60 px ≤ 640 px), 1480 px content cap, breadcrumbs, skip link, mobile drawer. |
| Permission-aware navigation | **Implemented** | `navigation.ts` + `visibleNavGroups(user)` + `can()` in `lib/permissions.ts`. Server remains authoritative. |
| Shared page primitives | **Implemented** | Panels, tables, forms, badges, stats, tabs, notifications, receipt, summary panels, empty/error in `pages.css`. |
| Component abstraction layer | **Partial** | Most primitives are still CSS classes applied in TSX; reusable `Dialog`, `ConfirmDialog` and `Toast` live in `components/ui`. |
| Modal, drawer (non-nav), toast, tooltip, dropdown, pagination, skeleton, sortable data grid | **Partial** | Portal `Dialog` with focus trap, `ConfirmDialog`/`useConfirm`, and `ToastProvider`/`useToast` are implemented. Tooltip, dropdown, pagination, skeleton and sortable grid remain standards only. |
| Spacing / radius / type-scale tokens | **Implemented** | `index.css` defines `--space-1…8`, `--radius-xs…full`, `--text-2xs…xl`, `--duration-*`, elevation, focus and layout tokens. |
| Inter font loading | **Not implemented** | No `@font-face` or font `<link>`; Inter is used only if installed on the device. |
| Localization | **Partial** | English-keyed dictionary with Indonesian; primary customer pages localized, several admin/support surfaces still mixed. |
| Automated accessibility testing | **Partial** | Manual/static evaluation in `docs/ACCESSIBILITY.md`; no axe-core or screen-reader run. |
| Charts | **Partial** | One real money-flow chart; no shared chart component. |

### 0.6 Current inconsistencies to stop repeating

These are observed in the codebase and are explicitly out of bounds for new work:

- Three button visual families: `.sp-button`, `.sp-btn-primary` (auth), `.tp-button` (transfers).
- Four CSS prefixes with no shared layer: `sp-` (shell/shared), `pg-` (page primitives), `ap-` (admin), `tp-`/`wp-` (feature pages).
- Radius values of 7, 8, 10, 11, 12, 14, 16, 20, 24 px used without a documented scale.
- Gradients on credit cards, balance panel, auth aside, avatar, and primary auth button.
- Decorative radial circles in `dashboard.css` (`::after` on credit cards) and `auth.css`.
- Hard-coded hex values outside tokens: `#3a79ff`, `#7b5cff` (avatar), `#ffffff` on brand buttons.
- Orphaned legacy stylesheet `apps/web/src/App.css`, not imported by `main.tsx`. Do not add rules to it.
- Mixed English/Indonesian on secondary and admin pages.
- Font sizes below 10 px used for labels (9–9.5 px table headers, type pills).

The standards below resolve these by rule, not by a risky global refactor. Existing screens are migrated when they are next touched.

---

## 1. Design philosophy

### 1.1 The product promise

SentinelPay is the place where a person checks whether their money is safe, moves it, and proves what happened. Every screen must answer one of three questions instantly:

1. **How much do I have, and in what currency?**
2. **What is happening to my money right now?**
3. **What do I need to do next?**

If a screen does not answer one of these, it is decoration and does not belong.

### 1.2 Principles

| # | Principle | What it means in the interface |
|---|---|---|
| 1 | **Money first** | The amount is the largest, clearest element on any financial screen. Currency is never omitted. |
| 2 | **Trust through completeness** | Every screen has loading, empty, error, success, partial-failure, and permission states designed before it ships. An undesigned state is a broken screen. |
| 3 | **Calm by default** | Neutral surfaces dominate. One accent colour per view. Colour is reserved for meaning, not mood. |
| 4 | **Dense, but rhythmic** | Financial users need information density. Density comes from a strict grid, consistent row heights, and clear hierarchy — not from shrinking text below legibility. |
| 5 | **Predictable beats clever** | The same action has the same label, position, and confirmation pattern everywhere. No surprise navigation, no reordering per page. |
| 6 | **Explicit before irreversible** | Reversible actions are fast. Money movement, permission changes, and destructive actions are explicit, reviewed, and confirmed. |
| 7 | **Show the real thing** | Real balances, real statuses, real timestamps. No sample data, no placeholder charts, no fabricated metrics. |
| 8 | **Accessible is the baseline** | WCAG 2.2 AA is the floor, not an enhancement. Keyboard, contrast, focus, zoom, and reduced motion are part of "done". |
| 9 | **Restraint is the brand** | The product feels credible because it refuses decoration that does not carry information. |
| 10 | **The user stays in control** | Never trap, never pre-check consent, never hide a fee, never make "cancel" ambiguous. |

### 1.3 The five-second test

Before a page is approved, a first-time user must be able to answer within five seconds:

- Where am I? (breadcrumb + page title)
- What is the state of my money? (primary figure or primary table)
- What changed recently? (activity or status)
- What can I do next? (one primary action, clearly labelled)

If any answer requires scrolling or guessing, the hierarchy is wrong.

### 1.4 Non-goals

- SentinelPay is not a marketing site inside the authenticated shell.
- It is not a showcase for gradients, 3D cards, glass panels, or motion.
- It does not use gamification, streaks, confetti, or celebratory animation for money events.
- It does not imitate consumer social apps. It is a financial tool with a human tone.

---

## 2. Visual identity

### 2.1 Direction: quiet authority

The visual language is a **restrained institutional fintech**: near-black and off-white surfaces, one confident blue, precise typography, hairline borders, and generous but disciplined spacing. It should read as an established financial institution that modernized its software — not as a startup landing page and not as a crypto exchange.

Three adjectives govern every choice: **understated, exact, dependable**.

### 2.2 Colour system

All colours are CSS custom properties in `apps/web/src/index.css`. Components consume tokens only.

#### 2.2.1 Surface and text tokens

| Token | Dark | Light | Use |
|---|---|---|---|
| `--bg` | `#0a0a0b` | `#f4f6fa` | App background. |
| `--bg-elevated` | `#101012` | `#ffffff` | Auth card, elevated content. |
| `--surface` | `#151517` | `#ffffff` | Panels, cards, inputs on tinted backgrounds. |
| `--surface-2` | `#1a1a1d` | `#f2f5f9` | Secondary buttons, tabs track, input fill. |
| `--surface-3` | `#212125` | `#e7ebf2` | Hover on secondary surfaces, scroll thumb. |
| `--border` | `rgba(255,255,255,.07)` | `rgba(15,23,42,.08)` | Default hairline. |
| `--border-strong` | `rgba(255,255,255,.12)` | `rgba(15,23,42,.14)` | Input borders, emphasized dividers. |
| `--text` | `#f4f5f7` | `#0f172a` | Primary text. |
| `--text-secondary` | `#c2c4cc` | `#334155` | Table cells, secondary body. |
| `--text-muted` | `#8b8d97` | `#5f6b7e` | Descriptions, metadata. |
| `--text-faint` | `#8a8d98` | `#66707f` | Micro-labels, timestamps. Never for essential body copy. |

#### 2.2.2 Brand tokens

| Token | Dark | Light | Use |
|---|---|---|---|
| `--brand` | `#2f6bff` | `#2f6bff` | Primary button fill, focus border, selected controls. |
| `--brand-strong` | `#1f5cf0` | `#1f5cf0` | Primary hover/active. |
| `--brand-hover` | `#6b98ff` | `#1f5cf0` | Focus ring, light-mode hover. |
| `--brand-text` | `#7ba3ff` | `#1f5cf0` | Brand-coloured text and links (contrast-safe). |
| `--brand-soft` | `rgba(47,107,255,.14)` | `rgba(47,107,255,.09)` | Selected nav background, soft highlight. |
| `--brand-border` | `rgba(47,107,255,.24)` | `rgba(47,107,255,.22)` | Selected borders. |
| `--brand-accent` | `#6b98ff` | `#2f6bff` | Wordmark accent and data emphasis. |
| `--brand-mark-bg` / `--brand-mark-fg` | `#ffffff` / `#0a0a0b` | `#0f172a` / `#ffffff` | Brand mark inversion. |

#### 2.2.3 Semantic tokens

| Meaning | Token | Dark | Light | Reserved for |
|---|---|---|---|---|
| Success / completed | `--green` | `#37c98b` | `#0b7d55` | Completed transfers, successful saves, positive confirmation. |
| Danger / failed | `--red` | `#ff5d6c` | `#e11d48` | Failed transactions, destructive actions, errors, security alerts. |
| Warning / pending | `--amber` | `#f2b84b` | `#b45309` | Pending, review required, limits, expiring items. |
| Informational accent | `--violet` | `#a78bfa` | `#7c3aed` | Neutral informational badges and one secondary chart series. Never success or danger. |

Soft and border variants exist for each (`--green-soft`, `--red-border`, `--amber-soft`, `--violet-soft`, …). Use the soft token for backgrounds and the solid token for text/icons; never put solid text on its own soft background without checking contrast.

#### 2.2.4 Colour rules

- **MUST** maintain the palette in both themes. Adding a token to one theme is an incomplete change.
- **MUST** use `--brand-text`, not `--brand`, for text and icons on dark surfaces.
- **MUST** pair colour with text or shape for status. Colour alone never communicates state.
- **MUST** keep semantic colours semantic. Green is not decoration; red is not emphasis; violet is not "premium".
- **SHOULD** keep the neutral-to-brand ratio around 85–90% neutral, 8–12% brand, under 5% semantic.
- **MUST NOT** introduce a new accent colour for a feature. A feature that needs its own colour needs a better hierarchy.
- **MUST NOT** use pure black (`#000`) or pure white (`#fff`) as a page background in dark mode.
- **MUST NOT** use gradients on text, buttons, badges, stat tiles, or table headers.

#### 2.2.5 Approved gradient exceptions

Gradients are permitted only where they represent a **single branded hero surface** and nowhere else:

1. The authentication aside (`auth.css`) — unauthenticated brand moment.
2. One balance/wallet hero per page (`.pg-balance-panel`, credit-card treatment).
3. The primary authentication submit button.

Everything else is flat. A page may contain at most **one** gradient surface. Two gradients on one screen is a defect.

#### 2.2.6 Contrast requirements

Measured pairs from `docs/ACCESSIBILITY.md`:

| Pair | Ratio | Result |
|---|---:|---|
| Dark body `#f4f5f7` on `#0a0a0b` | 18.14:1 | Pass |
| Dark secondary `#c2c4cc` on `#151517` | 10.47:1 | Pass |
| Dark muted `#8b8d97` on `#151517` | 5.52:1 | Pass |
| Dark faint `#8a8d98` on `#151517` | 5.51:1 | Pass |
| Dark brand text `#7ba3ff` on `#0a0a0b` | 8.03:1 | Pass |
| Light body `#0f172a` on `#f4f6fa` | 16.50:1 | Pass |
| Light secondary `#334155` on `#fff` | 10.35:1 | Pass |
| Light muted `#5f6b7e` on `#fff` | 5.40:1 | Pass |
| Light faint `#66707f` on `#f4f6fa` | 4.63:1 | Pass |
| White on brand `#2f6bff` | 4.50:1 | Pass (at threshold) |

Minimums: **4.5:1** normal text, **3:1** large text (≥ 24 px or ≥ 18.66 px bold), icons, and essential control boundaries. Placeholder text is exempt from the text minimum but must remain distinguishable; it is never a label.

### 2.3 Typography

#### 2.3.1 Family

```css
font-family: Inter, "Segoe UI", Arial, sans-serif;
```

**Current:** Inter is referenced but not loaded; devices without Inter fall back to Segoe UI/Arial, producing inconsistent metrics.  
**Proposed:** self-host Inter (weights 400, 500, 600, 700) with `font-display: swap` and preload the 400/600 subsets. Do not add a remote font dependency without a privacy and availability review.

No second display typeface. No serif. No condensed variant. Numerals always use `font-variant-numeric: tabular-nums` when aligned in columns or compared.

#### 2.3.2 Type scale

| Role | Size | Weight | Letter-spacing | Line-height | Current usage |
|---|---|---:|---:|---:|---|
| Auth display | `clamp(36px, 4.2vw, 52px)` | 750 | −1.6px | 1.04 | `.sp-auth-headline` |
| Auth title | 28px (25px ≤ 960px) | 720 | −0.7px | 1.15 | `.sp-auth-title` |
| Page title (H1) | `clamp(21px, 2.2vw, 25px)` | 600 | −0.5px | 1.2 | `.sp-page-title` |
| Section title (H2) | 18px | 600 | −0.3px | 1.3 | `.sp-block-title` |
| Card title (H3) | 14px | 600 | 0 | 1.35 | `.pg-panel-title` |
| Body | 13.5px | 400 | 0 | 1.55 | Shell/nav body |
| Body small | 12.5px | 400 | 0 | 1.6 | Descriptions, table cells |
| Caption | 11.5px | 400–500 | 0 | 1.5 | Metadata, helper text |
| Label | 10.5px | 600 | 0.8–1.1px | 1.3 | Uppercase group labels, stat labels |
| Micro | 10px | 600 | 0.7px | 1.3 | Timestamps, pill text; never essential copy |

Rules:

- **MUST** keep one `h1` per page, matching the breadcrumb leaf.
- **MUST** keep body copy at ≥ 11.5 px. Labels may be 10.5 px only when uppercase and short. **Forbidden:** body text below 11.5 px and labels below 10 px.
- **MUST** use tabular numerals for money, quantities, dates in tables, and column-aligned figures.
- **MUST** use sentence case for titles, labels, and buttons. Uppercase is reserved for micro-labels and eyebrow text.
- **SHOULD** keep headings to three weights: 600, 700, and the single 750 auth display. Weight 650 appears in current CSS for card names; do not add new intermediate weights.
- **MUST NOT** use more than five distinct font sizes on one screen.
- **MUST NOT** letter-space body text. Positive tracking is only for uppercase micro-labels.

#### 2.3.3 Money typography

| Context | Treatment |
|---|---|
| Hero balance | 26–34 px (current `clamp(26px, 3vw, 34px)`), weight 700, tabular, currency label 10 px uppercase beside it. |
| Wallet card balance | 17 px / 700 / tabular; wallet name 16 px / 650. |
| Table amount | 11.5–12 px / 600 / tabular, right-aligned. |
| Receipt total | `clamp(28px, 3.4vw, 38px)` / 700 / tabular. |
| Fee or secondary amount | Same size as body, muted colour, never smaller than 11.5 px. |

Amount strings come from the API as decimal strings and are rendered with `formatMoney()` from `lib/money.ts`. Never parse money into `number`.

### 2.4 Spacing scale

A 4 px base grid. Use the named steps; do not invent intermediate values.

| Token | Value | Typical use |
|---|---:|---|
| `--space-1` | 4px | Icon-to-label gap, tight inline pairs. |
| `--space-2` | 8px | Badge padding vertical, compact stacks. |
| `--space-3` | 12px | Grid gaps, form field gaps, button padding horizontal. |
| `--space-4` | 16px | Panel inner spacing on compact screens, list padding. |
| `--space-5` | 20px | Panel padding (current `.pg-panel`). |
| `--space-6` | 24px | Section separation, dialog padding. |
| `--space-7` | 32px | Page padding horizontal, major section gaps. |
| `--space-8` | 40px | Page bottom padding, auth card padding. |
| `--space-9` | 48px | Auth field height, large vertical rhythm. |
| `--space-10` | 64px | Landing/auth section spacing only. |

Exceptions already in the codebase:

- Shell content padding is `26px 32px 40px` desktop, `22px 24px 34px` ≤ 1180 px, `20px 18px 30px` ≤ 900 px, `18px 12px 26px` ≤ 640 px. The 26/22/18 px values are approved shell exceptions.
- Topbar uses 18 px gaps. Approved.
- Gaps of 14 px (dashboard grid, stat grid) are approved for card grids; new work should prefer 12 or 16.

Rules:

- **MUST** align to the 4 px grid. A half-step (2 px) is allowed only for optical icon alignment.
- **MUST** use one spacing rhythm per page. Do not mix 14 px and 18 px gaps in sibling grids.
- **MUST** give panels 20–24 px internal padding on desktop and 16 px below 640 px.
- **MUST NOT** use margin to fake a grid. Use `display: grid`/`flex` with `gap`.

### 2.5 Radii, borders, elevation

#### 2.5.1 Radius scale

| Token | Value | Use |
|---|---:|---|
| `--radius-xs` | 6px | Tiny chips, inline code. |
| `--radius-sm` | 8px | Small badges, compact controls. |
| `--radius-md` | 10px | Buttons, inputs, selects, search, tabs track. |
| `--radius-lg` | 12px | Auth fields, topbar icon buttons, larger controls. |
| `--radius-xl` | 16px | Panels, cards. |
| `--radius-2xl` | 20px | Dialogs, mobile auth card. |
| `--radius-pill` | 999px | Status badges, count pills, toggles. |

Current values of 7 px, 11 px, 14 px, and 24 px are legacy. New work uses the scale above. The auth card's 24 px is the single approved exception.

Rules:

- **MUST** use at most three radii per screen.
- **MUST** use `--radius-xl` for content panels and `--radius-md` for controls. Nested rounded containers are forbidden.
- **MUST NOT** use pill radii for buttons, inputs, or cards.
- **MUST NOT** exceed 20 px for dialogs or 24 px anywhere except the auth card.

#### 2.5.2 Borders

- Default hairline: 1 px `var(--border)`.
- Interactive/input boundary: 1 px `var(--border-strong)`.
- Selected: 1 px `var(--brand-border)`.
- Error: 1 px `var(--red-border)`.
- Borders carry structure. Do not remove a border and replace it with a shadow on dark surfaces.

#### 2.5.3 Elevation

| Token | Dark | Light | Use |
|---|---|---|---|
| `--card-shadow` | `none` | `0 1px 2px rgba(15,23,42,.04)` | Panels and cards. |
| `--shadow-md` (Proposed) | `0 8px 24px rgba(0,0,0,.32)` | `0 8px 24px rgba(2,8,23,.12)` | Dropdowns, popovers, mobile sheets. |
| `--shadow-lg` (Proposed) | `0 24px 64px rgba(0,0,0,.50)` | `0 24px 64px rgba(2,8,23,.20)` | Dialogs. |
| `--tooltip-shadow` | existing token | existing token | Tooltips only. |

Rules: dark mode is **flat by default**; separation comes from surface steps and borders. Shadows indicate a floating layer, not importance. Never stack shadows on static cards.

### 2.6 Iconography

Library: **lucide-react** (already a dependency). No icon font, no hand-drawn SVG icon set, no emoji.

| Size | Stroke | Use |
|---:|---:|---|
| 14px | 2.1 | Chevrons, inline status. |
| 16px | 2 | Field affixes, dense table actions. |
| 18px | 1.9 | Sidebar navigation, standard actions. |
| 20px | 1.9 | Topbar actions, panel actions. |
| 24px | 1.75 | Page-level illustration substitute, empty states. |
| 38–46px | 1.5 | Auth trust points, receipt/empty-state containers. |

Rules:

- **MUST** pair every navigation icon with a visible text label on desktop. Icon-only navigation is forbidden.
- **MUST** mark decorative icons `aria-hidden="true"`; give icon-only buttons an `aria-label`.
- **MUST** use one icon per concept: `ArrowUpRight` for outgoing, `ArrowDownLeft` for incoming, `Wallet`, `Receipt`, `ShieldCheck`, `Bell`, `Settings`, `Users`, `ScrollText`.
- **MUST NOT** use emoji as icons, status, or decoration.
- **MUST NOT** fill icons unless the library style is consistent; SentinelPay uses outline icons.

### 2.7 Motion

| Duration | Easing | Use |
|---:|---|---|
| 120ms | `ease` | Hover colour, focus, chevron. |
| 140ms | `ease` | Buttons, inputs, nav items. |
| 160ms | `ease` | Theme/background transitions, card lift. |
| 200ms | `ease-out` | Drawer, dialog, popover entry. |

Rules:

- Motion explains a state change; it never decorates.
- Hover lift is limited to 2 px and only on interactive cards. It is not applied to panels.
- **MUST** honour `prefers-reduced-motion: reduce` by removing transitions and animations (already implemented in `layout.css` and `auth.css`).
- **MUST NOT** autoplay, loop, bounce, pulse for attention, or animate numbers counting up.
- **MUST NOT** animate balance values, table rows, or page transitions.
- Loading shimmer is permitted only inside skeletons and progress indicators.

### 2.8 Imagery and illustration

The product uses no photography and no decorative illustration. Empty states use a contained lucide icon in a soft surface, a short title, one sentence, and an action. Auth is the only surface allowed a branded atmospheric background.

**Forbidden:** stock photos of people smiling at phones, 3D coins, abstract blobs, isometric credit cards, generated mascots, noise textures, floating orbs.

---

## 3. Layout system

### 3.1 Application shell

```
┌────────────────────────────────────────────────────────────────────┐
│ Sidebar 248px │ Topbar 72px (sticky, blurred)                     │
│               ├────────────────────────────────────────────────────┤
│ Brand         │ Breadcrumbs                                        │
│ Nav groups    │ Page header: eyebrow / h1 / description / actions  │
│               │                                                    │
│ Logout        │ Page content                                       │
└───────────────┴────────────────────────────────────────────────────┘
```

Implemented in `DashboardLayout.tsx`, `Sidebar.tsx`, `Topbar.tsx`, `layout.css`.

### 3.2 Dimensions

| Element | Value |
|---|---|
| Sidebar width | 248px (fixed) |
| Sidebar padding | `20px 12px 16px` |
| Brand block bottom margin | 24px |
| Main offset | `margin-left: 248px` |
| Topbar height | 72px desktop / 72px ≤ 900px / 60px ≤ 640px |
| Topbar padding | `0 32px` → `0 24px` → `0 12px` |
| Content padding | `24px 32px 40px` → `20px 24px 32px` → `16px 20px 24px` → `12px 12px 20px` |
| Content max width | 1480px, centred, retaining the responsive gutters |
| Dashboard grid | `minmax(0, 1fr) 322px`, gap 18px |
| Standard panel gap | 14–16px |
| Page title to content | 18–24px |

The content column is capped at 1480 px in the shell (`--content-max`, applied once in `.sp-content`). On ultra-wide monitors this keeps line lengths readable and prevents tables from over-stretching.

### 3.3 Breakpoints

| Range | Name | Behaviour |
|---|---|---|
| ≥ 1481px | Wide desktop | Content capped at 1480px; dashboard rail 322px. |
| 1181–1480px | Desktop | Full 248px sidebar, 72px topbar, 32px gutters. |
| 901–1180px | Compact desktop | Sidebar stays; content padding 24px; stat grids 2 columns; wide/rail grids begin to compress. |
| 641–900px | Tablet | Sidebar becomes off-canvas; topbar stays 72px; all two-column page grids collapse to one; page header stacks left-aligned; topbar subtitle hidden. |
| 321–640px | Mobile | Topbar 60px; content 12px gutters; stat grid 1 column; forms stack; toolbar stacks; tables switch to stacked label/value rows; actions become full-width where primary. |
| < 320px | Unsupported | `min-width: 320px` is enforced on `html, body, #root`. |

Only these four breakpoints exist: **1180, 900, 640**, plus the **1480 max-width**. Do not add page-specific breakpoints (1099, 1023, 768). If a component breaks between them, fix the layout, not the breakpoint.

### 3.4 Page header standard

Order and structure:

1. Optional eyebrow (`.sp-eyebrow`, uppercase 10px).
2. `h1` page title, sentence case.
3. One-sentence description, max-width 520px, max two lines.
4. Primary action, then secondary actions, right-aligned on desktop.
5. Optional status/meta row (last updated, environment, account scope).

Rules:

- One `h1` per page; it is the page title, not the brand.
- The breadcrumb leaf and `h1` describe the same destination.
- Primary action is visually singular. Two competing primary buttons is a defect.
- On mobile, the header stacks left-aligned: title → description → actions. Destructive and primary actions may become full width; secondary actions stay inline.
- The header stacks with `align-items: flex-start` at ≤ 900px; it must never fall back to the right-aligned desktop axis.
- Never put a page title inside a card.

### 3.5 Grids

| Grid | Definition | Use |
|---|---|---|
| Page main + rail | `minmax(0,1fr) 344px` | Dashboard, overview, detail pages with context. Collapses to one column ≤ 900px. |
| Two equal panels | `1fr 1fr` | Related settings or summaries. Collapses ≤ 900px. |
| Wide + narrow | `1.65fr 1fr` | Primary content plus context panel. Collapses ≤ 900px. |
| Stat grid | 4 columns, gap 12px | Summary metrics. 2 columns ≤ 1100px, 1 column ≤ 640px. Maximum four; more requires a different pattern. |
| Form grid | 1 column by default; 2 columns only for short paired fields | Auth, transfer compose. Stack ≤ 640px. |
| Table | Full width, horizontal scroll wrapper on desktop; stacked label/value rows ≤ 640px | Ledger pages. Never squeeze columns below usable widths. |

Rules:

- **MUST** use `minmax(0, 1fr)` so long values cannot blow out the grid.
- **MUST** keep the dashboard rail at 344 px until it collapses; do not let it drift.
- **MUST NOT** create a three-column card layout for content that is really a list.
- **MUST NOT** nest cards inside cards to create a grid.

### 3.6 Sidebar states

| State | Behaviour |
|---|---|
| Expanded desktop | 248px, groups expanded by default, active item has surface background + 3px brand bar. |
| Collapsed group | Group header persists; items hidden; chevron rotates; `aria-expanded="false"`. State is local, not persisted. |
| Active route | Exactly one active item; parent group marked active. Active is determined by `isNavItemActive`, not string matching in components. |
| Permission-filtered | Items without permission are absent, not disabled. `visibleNavGroups(user)`. |
| Mobile drawer | Off-canvas, `translateX(-100%)`, opens to 0; overlay 45; close button. Focus move-in, focus trap, Escape, and focus return are **Proposed**; the current drawer does not implement them. |
| Icon-only rail | **Proposed, not implemented.** Do not add until labels, tooltips, persistence, and keyboard behaviour are designed. |

Navigation rules:

- Labels come from `navigation.ts` and pass through `t()`.
- Maximum 8 visible items per group before introducing a sub-group.
- Group order is stable: Overview, Financial, Account, Assistance, Administration.
- Admin-only groups never flash for customers while permissions load; render the nav after the user is known.
- Logout is pinned at the bottom and uses danger colour on hover only.

### 3.7 Topbar

Contents, left to right:

1. Mobile menu button ( ≤ 900px).
2. Page context: short greeting or page name, secondary line (hidden ≤ 900px).
3. Spacer.
4. System status indicator (hidden ≤ 640px).
5. Language toggle.
6. Theme toggle.
7. Notifications (only with `self:portal`).
8. Identity avatar.

Rules:

- Maximum five utility controls on desktop. More go into an overflow menu.
- Height is fixed; the topbar does not grow with content.
- The translucent background + `backdrop-filter: blur(16px)` is the only permitted glass effect.
- Every icon-only control has an accessible name and a visible focus ring.
- Theme and language toggles reflect current state, not just an action.

### 3.8 Z-index scale

| Layer | Current | Target |
|---|---:|---:|
| Base content | auto | 0 |
| Sticky table header | — | 20 |
| Topbar | 30 | 30 |
| Overlay | 45 | 40 |
| Sidebar / drawer | 50 | 50 |
| Toast | — | 100 |
| Dialog | — | 110 |
| Tooltip | — | 120 |
| Skip link | 200 | 200 |

Do not invent values between layers. A component that needs a new layer requires a design-system change.

### 3.9 Responsive composition rules

- Content order in the DOM is the mobile reading order. Do not use CSS `order` to rearrange primary content.
- Tables either scroll horizontally with a visible affordance or convert to stacked label/value rows. Never hide the amount, status, or date.
- Sticky footers for primary actions are allowed on mobile forms when the form exceeds one viewport; include safe-area padding.
- Page actions do not float over content. They live in the header or a sticky action bar.
- Dialogs become bottom sheets ≤ 640px; drawers become full-height sheets with a visible close control.
- Test at 390×844 and 1440×1000 in both themes before approval.

---

## 4. Component design system

### 4.1 Composition rules that apply to every component

- **Current architecture:** semantic CSS classes applied directly in TSX (`sp-`, `pg-`, `ap-`, `tp-`, `wp-`). There is no UI component package.
- **Target architecture:** shared primitives in `components/ui/` with the existing `.sp-`/`.pg-` classes, adopted incrementally (see §8.4). No third-party UI framework.
- Every interactive component defines: default, hover, active, focus-visible, disabled, loading (where async), error (where input), and empty (where data) states.
- State is exposed with native attributes where possible: `disabled`, `aria-busy`, `aria-invalid`, `aria-expanded`, `aria-selected`, `data-state`.
- All controls are native elements first. A `div` with `onClick` is never a button.

### 4.2 Buttons and actions

**Purpose:** trigger an action or navigation.  
**Current:** `.sp-button`, `.sp-button--primary`, `.sp-button--secondary` (min-height 38px, padding 0 15px, radius 10px, 12px/600); auth uses a separate `.sp-btn-primary/.sp-btn-secondary`; transfers uses `.tp-button`.

**Target API:** one `Button` component with `variant` and `size`.

| Variant | Appearance | Use |
|---|---|---|
| `primary` | `--brand` fill, white text | The single main action on a screen or dialog. |
| `secondary` | `--surface-2` fill, `--border`, primary text | Supporting actions. |
| `ghost` | Transparent, hover `--surface-2` | Tertiary actions, icon buttons in dense areas. |
| `danger` | Transparent with `--red` text/border, or `--red` fill for final confirmation | Destructive actions only. |
| `link` | Text-only, `--brand-text` | Inline navigation inside copy. |

| Size | Height | Font | Padding |
|---|---:|---|---|
| `sm` | 32px | 11.5px/600 | 0 10px |
| `md` | 38–40px | 12px/600 | 0 15px |
| `lg` | 44–48px | 13.5px/600 | 0 18px (auth/mobile primary) |

States:

- Hover: one surface step or brand-strong. No lift, no glow.
- Active: 1px translate at most, or a darker fill.
- Focus-visible: global 2px `--brand-hover` outline with 2px offset (already global).
- Disabled: `opacity: .55`, `cursor: not-allowed`, no hover.
- Loading: spinner 14px, label preserved, width preserved, `aria-busy="true"`, disabled.

Accessibility:

- Native `<button>` with explicit `type`.
- Icon-only buttons require `aria-label`; icon is `aria-hidden`.
- Minimum target 24×24px (WCAG 2.2); 44×44px for primary mobile actions.
- Destructive button labels name the action ("Remove card"), never just "Yes" or "OK".

Forbidden: multiple primary buttons in one view; gradient buttons except auth; pill buttons; buttons inside table rows without a label; loading that replaces the label with only a spinner.

### 4.3 Text inputs and form fields

**Purpose:** capture text, money, search, and secrets.  
**Current:** `.pg-input/.pg-select` at 40px/radius 10; auth `.sp-field-input` at 48px/radius 12.

Anatomy: visible label → control → hint → error. Error replaces hint, never both.

| Property | Standard |
|---|---|
| Height | 40px desktop, 44px mobile; auth 48px approved |
| Padding | `0 12px` (auth `0 14px`) |
| Radius | 10px (auth 12px) |
| Background | `--surface-2` (auth uses same) |
| Border | 1px `--border-strong` |
| Focus | border `--brand` + `0 0 0 3px var(--brand-soft)` |
| Error | border `--red`; message 12px `--red`; `aria-invalid="true"` |
| Disabled | `opacity: .55`, no hover, not focusable via tab |
| Placeholder | `--text-faint`; example only, never a label |

Rules:

- Label is always visible, associated with `htmlFor`/`id`, and sentence case.
- Hints explain format before the user fails. Errors explain what happened and how to fix it.
- Error text is linked with `aria-describedby`; the field is not identified by colour alone.
- `autocomplete` is set for identity, email, phone, password, and one-time codes.
- Passwords include a visibility toggle with an accessible name; toggling does not submit.
- Textareas are resizable vertically, minimum 3 rows, with a character count when a limit exists.
- Money fields use `inputmode="decimal"`, `type="text"`, and keep the value as a string. Never `type="number"` for money.
- OTP/PIN fields use a single accessible input or a group with `inputmode="numeric"`, `autocomplete="one-time-code"`, and paste support. Do not build six independent boxes without arrow/backspace handling.

Current gap: there is no shared `Field` wrapper. New forms must still render label, hint, and error consistently; extract the wrapper when the second consumer appears.

### 4.4 Selects

**Purpose:** choose one or more options from a known set.

- Prefer a native `<select>` for form data. It is keyboard- and screen-reader-correct by default.
- Style to match `.pg-input` (40px, radius 10, surface-2, 12px).
- Include a disabled placeholder option ("Select a wallet") and validate on submit.
- Group options when there are more than 8; do not present 30 options in a flat list.
- Custom listboxes are **Forbidden** unless they implement the full ARIA combobox/listbox pattern, type-ahead, Escape, arrow keys, and focus return. No such component exists today.
- A select that changes the meaning of the page (filter, account scope) may sit in the toolbar; a select inside a form follows field rules.

### 4.5 Search and filter toolbar

**Current:** `.pg-toolbar`, `.pg-search` (40px, radius 10), `.pg-filter`, in `pages.css`.

Anatomy: search input (icon left, clear button right) → filter controls → optional result count → primary action.

Rules:

- Search placeholder names the searchable fields ("Search by reference or recipient").
- Debounce 300ms; do not search on every keystroke.
- Clear button appears only when the field has content and is keyboard reachable.
- Filters preserve state in URL query parameters so back/forward and refresh work.
- Active filters are visible as chips or selected controls, with a single "Clear all".
- Result count uses neutral copy ("24 transactions"), not exclamation.
- On mobile, the toolbar stacks; advanced filters open in a drawer, not a modal.
- Empty-filter results and no-data-at-all are different states.

### 4.6 Tables and data grids

**Current:** `.pg-table` (11.5–13px body, 10px uppercase headers, 12px cell padding, hover rows, horizontal scroll wrapper on desktop). At ≤ 640px, `.pg-table--stack` turns rows into label/value blocks using each cell's `data-label`, so the ledger never forces horizontal page scroll. Static rendering only; no sorting, selection, or pagination component.

**Purpose:** the primary pattern for ledgers: transactions, audit logs, users, wallets, cases.

Anatomy: optional caption → header row → body rows → empty/loading/error row → pagination footer.

| Property | Standard |
|---|---|
| Header | 10px/600 uppercase, `--text-faint`, 0.7px tracking, 1px bottom border |
| Row height | 44–52px; dense log views may use 40px |
| Cell padding | `10px 12px` |
| Body text | 11.5–12.5px; primary cell 600 weight |
| Alignment | Text left; money and numerics right; status centred or left with consistent width |
| Hover | `--row-hover`; no elevation |
| Divider | 1px `--border` between rows; no zebra striping |
| Sticky header | Required above 20 rows; `z-index: 20` |
| Scroll | Wrapper `overflow-x: auto`; never clip a column |
| Mobile | `.pg-table--stack` ≤ 640px: `thead` hidden, each row becomes a block, each `td[data-label]` shows its label before the value. The page must not scroll horizontally. |

Column rules:

- First column identifies the entity (reference, name, date+type).
- Amount column is right-aligned, tabular, includes currency only when rows can differ in currency.
- Status is a badge with text, not a coloured dot alone.
- Date uses a consistent format and time zone label in the header or page description: `07 Nov 2026, 14:32 WIB`.
- Actions: at most two inline icon buttons plus an overflow menu. Destructive actions live in the overflow menu and require confirmation.
- No more than 7 columns on desktop; secondary fields move to a detail view or expandable row.

Sorting (Proposed component): header is a `<button>` inside `<th>`, `aria-sort="ascending|descending|none"`, one active sort, stable default (newest first).

Selection (Proposed): checkbox column with a header select-all and indeterminate state; bulk action bar appears above the table and states the count; selection clears on filter change.

Pagination (Proposed): 25 rows default, options 10/25/50/100; shows "1–25 of 143"; previous/next plus page numbers on desktop; URL-driven; changing filters resets to page 1.

Loading: skeleton rows matching the column widths; `aria-busy="true"` on the table.  
Empty: one row spanning all columns with the empty-state component.  
Error: one row spanning all columns with a retry action; do not clear the toolbar.  
Accessibility: `<caption>` (visually hidden allowed), `scope="col"`, no layout tables for data, announce result-count changes with `role="status"`.

### 4.7 Panels and cards

**Current:** `.pg-panel` (20px padding, radius 16, surface, 1px border), dashboard panels, credit cards, stat cards. `.pg-summary` (+ `.pg-summary-head`, `.pg-summary-items`) is the horizontal summary panel used at the top of operational pages: a short heading, optional trailing action, then a divided row of label/value pairs. It is a section, not a card and not a stat grid.

Rules:

- A panel exists to group related content that shares a heading or action. It is not a default wrapper.
- One panel per logical block. Do not place a panel inside a panel.
- Panel header: title (14px/600) + optional description + optional action. No decorative icons unless they identify the object.
- Panel body uses 14–20px spacing; no arbitrary dividers.
- All panels on a page share the same radius, border, and padding.
- A page must not be a vertical stack of identical cards. Use lists, tables, and sections for repeated items.

**Forbidden:** card soup (every heading in its own rounded box), coloured card backgrounds per section, gradient stat cards, cards with drop shadows on dark, cards used purely to add whitespace.

### 4.8 Stat tiles and metrics

**Current:** `.pg-stat-grid` (4 columns, 12px gap), `.pg-stat` (16px padding, radius 14, label 10.5px, value 20px/700).

Anatomy: label → value → optional delta/context → optional sparkline (only with real series).

Rules:

- Maximum four stat tiles per page, and only when the numbers are true peer metrics.
- Value uses tabular numerals and the correct currency/unit.
- Deltas always include direction, period, and basis ("+4.2% vs last month"). A bare arrow is forbidden.
- Do not use green for "up" and red for "down" when "up" is bad (e.g., fraud alerts). Semantic colour follows meaning, not direction.
- Tiles are not links unless the whole tile is clickable with a visible affordance; never nest a button inside a clickable tile.
- No icons as the main visual. One optional 18px icon may sit beside the label.
- No fabricated sparkline. If a trend series does not exist, omit it.

### 4.9 Badges, pills, and status

**Current:** pill badges (`border-radius: 999px`, 10.5px/600, positive/neutral/negative), status dots, transfer status badges.

| Status | Colour | Label examples |
|---|---|---|
| Completed / active / verified | Green | Completed, Active, Verified, Paid |
| Pending / processing / review | Amber | Pending, Processing, In review |
| Failed / rejected / frozen | Red | Failed, Rejected, Frozen |
| Reversed / cancelled / closed | Neutral | Reversed, Cancelled, Closed |
| Informational | Violet | New, Scheduled, Info |

Rules:

- Text is mandatory; the dot is supplementary.
- Use one badge per row. Do not stack multiple status pills.
- Badge text is sentence case, ≤ 2 words, and matches the backend status vocabulary.
- Do not use a badge for categories that are not statuses (e.g., "Transfer").
- Pills are not buttons. Filter chips are buttons and need focus/hover states.
- Never rely on colour alone; include the word.

### 4.10 Tabs

**Current:** `.pg-tabs` segmented control (surface-2 track, radius 10, active surface with subtle shadow).

- Use for 2–5 views of the same object (Overview / Activity / Settings), not for page-level navigation.
- Active tab is reflected in the URL (`?tab=activity`).
- ARIA: `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls`; arrow keys move focus; `Home`/`End` supported.
- Panels use `role="tabpanel"` and `aria-labelledby`.
- Do not use tabs when the user needs to compare views side by side; use two panels.
- Do not hide required information behind a tab without a visible cue.

### 4.11 Dialogs and modals

**Status:** Implemented (`components/ui/dialog.tsx`, `confirm-dialog.tsx`).

**Purpose:** focused decisions that must interrupt: confirm a transfer, revoke a session, change a role, approve a refund.

| Size | Width | Use |
|---|---:|---|
| `sm` | 400px | Simple confirmation. |
| `md` | 520px | Standard form or detail. |
| `lg` | 720px | Multi-field review. |
| `xl` | 960px | Complex case review; avoid on mobile. |

Anatomy: overlay (`--overlay`) → dialog surface (`--bg-elevated`, radius 20, padding 24, `--shadow-lg`) → title → description → content → footer actions.

Behaviour:

- Use native `<dialog>` with `showModal()` where possible; otherwise implement focus trap, `role="dialog"`, `aria-modal="true"`.
- `aria-labelledby` points to the title; `aria-describedby` points to the description when present.
- Focus moves to the first meaningful control (or the dialog itself for destructive confirmations), and returns to the trigger on close.
- Escape closes non-destructive dialogs. Destructive dialogs may still close on Escape only if no irreversible work has started.
- Backdrop click closes only non-destructive dialogs. Destructive confirmations require an explicit choice.
- Scroll lock on the page; dialog body scrolls internally; footer stays visible.
- Never nest dialogs. If a flow needs two steps, use a stepper inside one dialog or a dedicated page.
- Maximum height 85vh; on ≤ 640px become a bottom sheet with safe-area padding.

Confirmation dialog content rules:

- Title states the action ("Transfer Rp 250.000?").
- Body states the consequence, recipient, fee, and irreversibility in that order.
- Primary action repeats the verb ("Transfer", "Revoke session"), never "Yes".
- Cancel is always present and visually secondary; it is never disguised.
- For high-risk actions include a typed confirmation or step-up authentication (see §6.4).

### 4.12 Drawers

**Current:** the mobile sidebar is the only drawer.  
**Proposed:** a reusable side sheet for filters, transaction detail peek, and contextual settings.

- Desktop width 360–480px, anchored right; full-height; overlay 40; radius 0 (edge-attached) or 16px on the inner edge only.
- Mobile: full-screen sheet with a sticky header and close button.
- Focus trap, Escape, focus return, `aria-modal`, labelled heading.
- Sticky footer for actions; body scrolls independently.
- Do not use a drawer for destructive confirmation; use a dialog.

### 4.13 Tooltips

**Status:** Proposed.

- Trigger on hover and focus; 300ms open delay; dismiss on Escape and blur.
- Max width 240px; 11.5px text; dark/light tokens `--tooltip-bg`, `--tooltip-text`, `--tooltip-shadow`.
- Tooltips supplement a visible label. They never contain the only copy of essential information and never contain interactive controls.
- Do not use tooltips on mobile-only flows; use inline helper text.
- Charts may use tooltips for exact values, but an accessible table/summary must exist.

### 4.14 Dropdown menus

**Status:** Proposed.

- Trigger: `<button aria-haspopup="menu" aria-expanded>`.
- Menu: `role="menu"`, items `role="menuitem"`; roving focus with Arrow keys, Home/End, Escape; close on outside click and selection.
- Maximum 8 items; group with separators; destructive item last, separated, in danger colour.
- Icons are optional and never replace labels.
- Never place a form inside a dropdown menu.

### 4.15 Pagination

Covered in §4.6. Additional rules: current page is text, not only a filled button; focus moves to the table caption or first row after page change; the range text is announced via `role="status"`.

### 4.16 Notifications

**Current:** `.pg-notification` rows, unread state, type pills, time labels; notifications page and preferences panel.

- Each row: icon/type → title → one-line body → timestamp → optional action.
- Unread uses a small dot plus `--brand-soft` background; read rows are neutral.
- Type pill is uppercase 9–10px and explains the category (Security, Transfer, System). Do not use more than one pill per row.
- Timestamps are relative under 24 hours ("2 hours ago") with an absolute value in `title`; absolute after 24 hours.
- New notifications announced with `role="status"` / `aria-live="polite"` only when the user is on the notifications surface; otherwise use the unread badge.
- Clicking marks read and navigates to the referenced entity. Do not mark all read on page load.
- Empty state distinguishes "no notifications yet" from "no unread notifications".
- Preferences are explicit, per channel, saved with feedback; never pre-check marketing consent.

### 4.17 Toasts

**Status:** Implemented (`components/ui/toast.tsx`, `ToastProvider`/`useToast`).

- Position: top-right desktop, bottom-centre mobile, below the topbar.
- Types: success (4s), info (4s), error (8s, dismissible, role `alert`).
- Maximum three stacked; newest on top; pause timer on hover/focus.
- Include an action only when it is directly useful ("View receipt").
- Never use a toast as the only record of a financial result. The result must also exist inline or on a receipt/detail page.
- Never auto-dismiss an error that requires user action.
- Do not use toasts for validation errors; those belong next to the field.

### 4.18 Skeletons and loading

**Current:** spinners and text-only loading states; no skeleton component.

- Skeletons match the final layout's geometry (same heights, column widths, radii).
- Use for initial page/data load. Use inline spinners for actions.
- Apply `aria-busy="true"` to the region and hide skeleton shapes from assistive tech.
- Shimmer 1.2s; static under `prefers-reduced-motion`.
- Never show a full-page spinner after the shell has rendered; the shell stays usable.
- Never replace a known value with a skeleton on refetch. Keep the previous value and indicate refresh subtly (e.g., a small "Updating" label).
- Show loading per block, not one global spinner, so a failing rail does not block the main content.

### 4.19 Empty, error, and permission states

Four distinct states; never reuse copy across them.

| State | Meaning | Content |
|---|---|---|
| Zero data | The feature is working; the user has none yet. | Icon, title, one sentence, primary action to create/start. |
| No results | Filters/search returned nothing. | Icon, "No results", show active filters, "Clear filters". |
| Error | Data failed to load. | Icon, what failed, retry button, reference ID when available. |
| Permission denied | The user may not view this. | Neutral lock icon, "You don't have access", contact-admin guidance; no data leak. |

Rules:

- Empty states are left-aligned inside panels and centred only when the panel is a standalone full-page surface.
- One action maximum in an empty state, plus an optional text link.
- Error copy never exposes stack traces, SQL, internal hostnames, or raw API messages.
- Preserve user input on error; never reset a form because the request failed.
- Do not use sad-face emoji or playful illustrations.

### 4.20 Confirmation and step-up dialogs

**Status:** Implemented for confirmation via `components/ui/confirm-dialog.tsx` + `useConfirm()`; step-up authentication still uses the existing security flow and API contract.

See §6.4 for the action matrix. Visual rules:

- Destructive primary is red; the cancel action is the default focused element.
- The dialog repeats the exact object (last 4 digits, recipient name, amount) so the user can verify.
- High-risk actions require either a typed phrase, transaction PIN, or TOTP; the dialog states which.
- After success, close the dialog, show a result state, and refresh the affected query. Do not leave the dialog open with a spinner.

### 4.21 Charts

**Current:** `money-flow-chart.tsx` with chart tokens (`--chart-grid`, `--chart-guide`, `--chart-line`, `--chart-point-ring`) and `--tooltip-*`.

Rules:

- Use a line chart for change over time; bars for comparison across categories. No 3D, no donut for more than four categories, no dual axes without explicit labels.
- Bar charts start at zero. Line charts may use a non-zero baseline only when labelled.
- Maximum four series; beyond that, use a table or small multiples.
- Currency and time zone are explicit in the axis or caption.
- Grid lines use `--chart-grid`; axis text 10–11px `--text-faint`; series colour uses `--chart-line` and at most one violet secondary.
- No decorative area fills, glow, or gradient strokes.
- Every chart has a text summary and a toggleable data table for accessibility.
- Empty state: "No activity for this period", not an empty grid.
- **Forbidden:** fabricated series, placeholder trends, animated draw-on for decoration, chart used as page ornament.

### 4.22 Financial-specific components

**Amount display**

- Always pairs value and currency; uses tabular numerals.
- Positive/negative sign is explicit for ledger rows; colour supplements but never replaces the sign.
- Masking applies to card numbers, not balances.

**Transfer review panel**

- Sticky on desktop, inline above the confirm button on mobile.
- Rows: recipient, destination, amount, fee, total debited, estimated arrival, reference/note.
- Fee is shown before confirmation, never after. Total is the sum in minor units, computed with BigInt.
- Editing any field returns to the review step; the user cannot submit a stale review.

**Status timeline / stepper**

- Four states: created → processing → completed | failed.
- Current step is labelled; completed steps are subdued; failed shows the reason and next action.
- No animation beyond a small progress indicator.

**Receipt**

- Centred, max 420px, amount `clamp(28px, 3.4vw, 38px)`, caption uppercase 10px.
- Includes reference, timestamp with time zone, parties, fee, total, status, and a print/download action.
- The receipt is reachable later from the transaction detail; a toast is not a receipt.

**Progress (savings goals)**

- Native `<progress>` or an ARIA progressbar with `aria-valuenow/min/max`.
- Label states current/target and percentage; no confetti on completion.

---

## 5. Page standards

### 5.1 Archetypes

Repeating the same "four stat cards + three panels" layout on every page is the primary AI-template failure mode. Each page uses one of these archetypes, chosen by the user's job:

| Archetype | Shape | Used by |
|---|---|---|
| **Command center** | Main content + context rail; one hero figure; recent activity; next actions | Customer Dashboard, Admin Overview |
| **Ledger** | Toolbar + dense table + detail view; totals in a single summary row, not four cards | Transactions, Audit Logs, Transfer Monitoring, Statements history |
| **Portfolio** | Object cards or list with per-object status and one primary action; detail page per object | Wallets, Payment Methods, Savings Goals, Transfer Templates |
| **Workbench** | Form → review → confirm; sticky summary; result receipt | Transfers, Withdrawals, KYC submission |
| **Case queue** | Queue table + case detail with timeline, decision panel, and audit trail | Support, Refunds, Compliance, Fraud, KYC review |
| **Matrix / config** | Grouped settings or permission matrix; change review; explicit save | Roles & Permissions, System Configuration, Profile & Settings, Security |
| **Feed** | Reverse-chronological list with filters and read state | Notifications |
| **Document** | Date range + format + generated artifact history | Statements & Reports, Reports & Analytics |

Rules:

- A page declares its archetype before design review. Mixing archetypes is allowed only when a page has two genuinely separate jobs.
- Only Command center and Portfolio may use object cards prominently. Ledger pages do not get a row of stat cards.
- Every page has one primary action. Secondary actions do not compete.

---

### 5.2 Customer pages

#### 5.2.1 Dashboard (`/`)

- **Archetype:** Command center.
- **Job:** "How much do I have, what happened, what should I do next?"
- **Layout:** `1fr 344px`; main column: page header, per-currency balance summary, wallet cards (up to 3 visible + "View all"), recent activity (7–10 rows), money-flow chart; rail: quick actions, notifications/insights, security or verification prompt.
- **Must include:** per-currency totals (never sum IDR and USD), wallet names, real balances, one primary action ("Transfer"), activity with status and timestamp, rail content that is actionable.
- **States:** block-level skeletons; per-block error with retry (a failed chart must not blank the page); zero wallets state with "Add wallet"; new-account state without fake activity.
- **Avoid:** greeting as the largest text, four identical stat cards, decorative gradient cards beyond the approved hero, fake trends, duplicated totals (hero + cards + stat tiles all showing the same number).
- **Rules:** the hero balance is the largest number on the page. Do not show a combined total across currencies. The credit-card gradient treatment is limited to wallet cards and must remain one visual family.

#### 5.2.2 My Wallets (`/wallets`, `/wallets/:id`)

- **Archetype:** Portfolio.
- **Job:** see each wallet's balance and currency, fund or withdraw, open the ledger.
- **Layout:** summary header → wallet list/grid → wallet detail with balance hero, actions (Add money, Withdraw, Transfer), recent ledger, limits.
- **Must include:** currency badge, available balance, wallet status, last activity, per-wallet actions. Detail includes account/reference identifiers and funding instructions where applicable.
- **States:** loading skeleton cards; empty state with "Add wallet"; frozen/restricted wallet explains why and what to do; funding pending shows pending, not success.
- **Avoid:** showing a single "total balance" without currency; converting currencies; exposing full account numbers without masking; credit-card gradients on more than one family of surfaces.
- **Rules:** wallet card ordering is stable (primary first). Actions are unavailable, with a reason, when the wallet is frozen. Amount input currency is fixed to the wallet.

#### 5.2.3 Transfers (`/transfers`)

- **Archetype:** Workbench.
- **Job:** move money safely and prove it happened.
- **Flow:** choose source wallet → recipient → amount and note → review → authenticate (PIN/TOTP as required) → result.
- **Layout:** two-column on desktop (form + sticky review/summary); single column mobile; stepper or progress label; page header with "New transfer" and history link.
- **Must include:** available balance, fee, total debited, limits, recipient verification, reference, estimated arrival, clear back/edit path at review, receipt with reference.
- **States:** field validation inline; insufficient funds before submit; limit exceeded with exact remaining limit; duplicate-submit prevention; processing state that cannot be double-submitted; failed state with reason and retry; pending state with what happens next.
- **Avoid:** hiding fees until after confirmation; enabling submit before required fields; resetting the form on a failed request; using a modal for the entire transfer flow; celebrating success with confetti.
- **Rules:** review is mandatory. Confirmation repeats amount, recipient, fee, and total. The submit action is disabled while pending and shows a spinner. Idempotency is handled by the API; the UI must not generate a new request on retry without indicating it.

#### 5.2.4 Transactions (`/transactions`, `/transactions/:id`)

- **Archetype:** Ledger.
- **Job:** find a transaction, understand its state, open the evidence.
- **Layout:** page header → toolbar (search, type/status/date filters, export) → table → pagination; detail page or drawer with summary, parties, timeline, fee, reference, receipt.
- **Must include:** date/time (WIB), description, counterparty, amount with sign and currency, status badge, reference, running context where useful.
- **States:** 0 results vs no transactions; loading rows; row-level error with retry; detail not found; permission denied.
- **Avoid:** four stat cards above a ledger; hiding the reference; colour-only status; truncating amounts; horizontal scroll that hides status or amount without a cue.
- **Rules:** newest first by default. Export respects active filters and states the row count. Clicking a row opens the detail; the row itself is not a button containing other buttons. Filters are URL-backed as a target; the current customer page keeps them in local state.

#### 5.2.5 Savings Goals (`/savings-goals`)

- **Archetype:** Portfolio + progress.
- **Job:** create a goal, contribute, withdraw, see progress.
- **Layout:** summary (total saved per currency, active goals) → goal cards with progress bar → goal detail with ledger-backed contributions.
- **Must include:** target amount, current amount, currency, target date, progress percentage, source wallet, contribution/withdraw actions.
- **States:** no goals; completed goal; overdue/paused goal; contribution pending/failed; insufficient wallet balance.
- **Avoid:** fake projected interest or "expected returns"; progress that is not backed by ledger entries; green confetti; combining currencies.
- **Rules:** the displayed saved amount is the ledger-derived value, never a local counter. Withdrawal cannot exceed the goal balance. Completed goals remain visible with a clear closed state.

#### 5.2.6 Payment Methods (`/payment-methods`)

- **Archetype:** Portfolio.
- **Job:** manage funding instruments and defaults.
- **Layout:** list of methods (card/bank), default marker, add method, remove; detail shows masked identifier, holder, expiry, status.
- **Must include:** masked PAN (last 4 only), method type, default state, verification state, added date.
- **States:** no methods; verification pending; expired; removal confirmation; provider error without exposing raw provider payloads.
- **Avoid:** displaying full card numbers, CVV, or any secret; storing card data in the browser; a fake "Add card" success without provider confirmation.
- **Rules:** removal requires confirmation and explains the effect on scheduled transfers. Setting a default is immediate and announced. No card imagery or brand logos beyond a neutral label.

#### 5.2.7 Statements & Reports (`/statements`)

- **Archetype:** Document.
- **Job:** produce an accurate statement for a period and format.
- **Layout:** period selector (month/range) → account/wallet scope → format (CSV/PDF) → generate → history table with status and download.
- **Must include:** period, time zone, scope, generated timestamp, row count, file format, status.
- **States:** generating (poll or async status), ready, failed with retry, expired download, empty period.
- **Avoid:** fake instant downloads; generating a file in the browser from partial data; unlabeled currency mixing; silent failures.
- **Rules:** the download reflects server data for the stated period and scope. Show the exact range and scope on the artifact row. Large exports do not block the UI.

#### 5.2.8 Notifications (`/notifications`)

- **Archetype:** Feed.
- **Job:** see what happened, act on it, control channels.
- **Layout:** header with "Mark all as read" (secondary) → filter tabs (All / Unread / Security / Transfers) → list → preferences link/panel.
- **Must include:** type, title, body, timestamp, read state, deep link, channel preferences.
- **States:** no notifications; no unread; preferences saved/failed; permission-denied deep link.
- **Avoid:** marking everything read on open; toast-only security alerts; unbounded lists without pagination; marketing content in the security category.
- **Rules:** unread count is accurate. Preferences are opt-in for non-essential channels. Security alerts cannot be disabled if they are required for account safety; the UI explains that.

#### 5.2.9 Security Center (`/security`)

- **Archetype:** Matrix/config + status.
- **Job:** understand account security posture and change it safely.
- **Layout:** security score/status summary (only if real) → sections for password, MFA/TOTP, transaction PIN, sessions/devices, login history, recovery codes, alerts.
- **Must include:** current state per control, last changed, last login, device/session metadata, revoke actions, recovery-code status.
- **States:** enabled/disabled, pending verification, lockout, no sessions, no login history, step-up required, success/failure.
- **Avoid:** showing secrets after initial display; disabling MFA with a single click; hiding recovery-code regeneration; fake "security score" without a defined calculation.
- **Rules:** disabling MFA, changing PIN, revoking all sessions, and regenerating recovery codes require confirmation and step-up authentication. Recovery codes are shown once, with a warning and a copy/download action. Session metadata includes device, approximate location, IP (masked where policy requires), and last active.

#### 5.2.10 Profile & Settings (`/profile`)

- **Archetype:** Matrix/config.
- **Job:** maintain identity, contact, locale, theme, and password.
- **Layout:** grouped sections: Personal information, Contact, Preferences (language, theme, time zone), Password, Sessions link; each with its own save action and feedback.
- **Must include:** current values, verification state for email/phone, explicit save, unsaved-changes handling, success/error feedback.
- **States:** loading; read-only fields; verification pending; save success; validation error; session expired during save.
- **Avoid:** one giant form with one save button for unrelated data; auto-saving sensitive fields; changing email without verification; theme/language toggles that require a save.
- **Rules:** preferences apply immediately and persist. Identity changes require verification. The password change form requires current password and revokes other sessions or explains the choice.

#### 5.2.11 Support & Help (`/support`, `/help`)

- **Archetype:** Case queue (customer side) + document.
- **Job:** resolve an issue or answer a question.
- **Layout:** Support: ticket list + new-ticket form + ticket thread with status and attachments. Help: searchable FAQ categories, article detail, contact escalation.
- **Must include:** ticket status, category, last update, response expectation, attachments, reference; FAQ search and clear answers.
- **States:** no tickets; open/pending/resolved/closed; attachment upload progress/failure; empty search; article not found.
- **Avoid:** hiding the "contact human" path; fake response-time promises; an FAQ that duplicates UI labels without answering questions; attaching files without type/size limits.
- **Rules:** ticket status vocabulary matches admin. Customers can reopen or reply only when policy allows. Never request full card numbers, passwords, OTPs, or PINs in support messages, and state that in the form.

#### 5.2.12 Additional customer surfaces

| Page | Archetype | Standard |
|---|---|---|
| Identity Verification (`/kyc`) | Workbench | Document upload, liveness/verification status, rejection reasons, resubmission; never claim approval before the provider confirms. |
| Privacy & Data (`/privacy`) | Matrix/config | Export and deletion requests with explicit consequences, confirmation, and status history. |
| Spending Insights (`/insights`) | Document | Real aggregated data only, per currency, with period and category definitions; no inferred "financial advice". |
| Transfer Templates (`/transfer-templates`) | Portfolio | Named recipients/templates, usage, edit/delete confirmation. |
| Auth screens | Focused task | See §5.4. |
| Not found (`*`) | Standalone | Explain the missing page, offer Dashboard and Support; no fake search. |

### 5.3 Administration pages

Admin surfaces are denser and more operational. They share the shell but use the `ap-`/`pg-` primitives. Every admin page must show **scope** (environment, tenant, date range) and **data freshness** (last updated) where relevant. Every mutation records a reason and an audit event.

#### 5.3.1 Admin Overview (`/admin`)

- **Archetype:** Command center, operational.
- **Job:** surface what needs attention now.
- **Layout:** alert/queue summary → operational metrics (real, defined) → recent high-risk activity → system/job status → quick links.
- **Must include:** counts by actionable state (not vanity totals), oldest pending age, failed jobs/webhooks, recent security events, links to queues.
- **States:** partial data source failure must be visible per block; no-data "all clear" state; loading skeletons.
- **Avoid:** generic four-card KPI strip, charts without decisions, green "all systems operational" unless health checks actually pass.
- **Rules:** metrics state their definition and time window. Clicking a metric opens the filtered queue, not a decorative detail.

#### 5.3.2 User Management (`/admin/users`, `/admin/users/:id`)

- **Archetype:** Ledger + workbench detail.
- **Job:** find a user, inspect state, perform permitted account actions.
- **Layout:** toolbar (search, role/status filters) → table (user, role, status, created, last active) → user detail with profile, wallets, sessions, risk/KYC summary, audit trail, actions.
- **Must include:** stable user identifier, role, status, verification, MFA state, created/last active, linked accounts, action history.
- **States:** no results; suspended/frozen; pending verification; permission denied; action pending/failed.
- **Avoid:** inline editing of balances; silent role changes; destructive actions without reason and confirmation; showing secrets; exposing another user's data to a support role without permission.
- **Rules:** role changes and status changes require confirmation, a reason (audit note), and server permission. The last super-admin cannot be demoted. Impersonation, if present, must be explicit, time-boxed, audited, and visually indicated in the shell.

#### 5.3.3 Role & Permissions (`/admin/roles`)

- **Archetype:** Matrix/config.
- **Job:** define what each role can do.
- **Layout:** role list → permission matrix grouped by domain (users, wallets, transactions, risk, support, system) → role detail with description, member count, and save/review.
- **Must include:** permission name and description, group, effective state, unsaved-change count, impact summary ("14 users affected"), audit reason.
- **States:** read-only system roles; conflict/duplicate role; save pending; save failed; no changes.
- **Avoid:** a flat list of 100 checkboxes; toggling permissions without review; client-only enforcement claims; deleting a role in use.
- **Rules:** permissions are additive and server-enforced. The UI never invents a permission. High-risk permissions (refund approval, role management, system config) are visually grouped and require confirmation. Role changes show affected user count before save.

#### 5.3.4 Audit Logs (`/admin/audit`)

- **Archetype:** Ledger, read-only.
- **Job:** prove who did what, when, and from where.
- **Layout:** filters (actor, action, entity, date range, outcome) → dense table → detail with before/after, correlation ID, IP/user agent, reason.
- **Must include:** timestamp (WIB and UTC available), actor, action, target, outcome, correlation ID, source.
- **States:** no results; long-range query warning; export in progress; permission denied.
- **Avoid:** editable rows; truncated critical fields without a detail view; client-side filtering of a partial dataset presented as complete; colour-only outcomes.
- **Rules:** logs are immutable. The table defaults to newest first. Export is server-generated and audited. Sensitive values are redacted at the source, not hidden only in CSS.

#### 5.3.5 Transfer Monitoring (`/admin/transactions`)

- **Archetype:** Ledger + monitor.
- **Job:** detect and act on abnormal transfer activity.
- **Layout:** live-ish filters (status, amount range, currency, risk, time) → table with risk indicator → detail with timeline, ledger entries, risk signals, actions (hold, review, reverse if permitted).
- **Must include:** amount/currency, sender/recipient, status, risk score with reasons, age, last update, action history.
- **States:** data freshness timestamp; polling paused/error; no anomalies; high-volume warning; action in progress.
- **Avoid:** claiming real-time without a real stream; auto-refreshing and reordering rows under the user's pointer; colour-only risk; one-click reversal.
- **Rules:** refresh preserves filters, scroll, and selection. New rows are indicated without stealing focus. Every intervention requires a reason and is audited. Reversal follows the refund/reversal permission model.

#### 5.3.6 Fraud & Risk (`/admin/fraud`, `/admin/fraud/cases/:id`)

- **Archetype:** Case queue + explainability.
- **Job:** triage risk signals and resolve cases.
- **Layout:** queue (severity, age, type, subject, status) → case detail with signals, score explanation, linked transactions, customer history, decision panel, notes/timeline.
- **Must include:** why the case exists, contributing signals, score and threshold, evidence links, SLA/age, assignee, decision history.
- **States:** open/in review/escalated/closed; no cases; stale data; concurrent claim by another reviewer; decision failure.
- **Avoid:** opaque scores with no factors; auto-approval UI; destructive freeze without confirmation and reason; mixing severity colour with generic brand colour.
- **Rules:** decisions require a reason. Freeze/unfreeze requires step-up and is audited. Conflicting reviewers are detected server-side; the UI surfaces the conflict rather than overwriting.

#### 5.3.7 System Configuration (`/admin/system`, `/admin/settings`)

- **Archetype:** Matrix/config, high-risk.
- **Job:** change platform behaviour safely.
- **Layout:** grouped sections (limits, fees, providers, notifications, jobs, feature availability) → current value → proposed value → change reason → review diff → confirm.
- **Must include:** current value, effective scope, last changed by/at, validation, impact description, rollback guidance for critical settings.
- **States:** read-only environment settings; invalid value; unsaved changes; save pending; save conflict; applied with propagation delay.
- **Avoid:** free-text JSON editors without validation; saving secrets into the UI; hidden environment differences; immediate apply for high-risk changes without review.
- **Rules:** never render secret values; show "configured" state instead. High-risk changes require a reason and confirmation. The UI states whether a change applies immediately or on next deploy. Do not expose production-only controls in non-production without a clear environment label.

#### 5.3.8 Other administration surfaces

| Page | Archetype | Standard |
|---|---|---|
| Admin Wallets | Ledger | Wallet state, balances per currency, freeze/unfreeze with reason. No balance editing. |
| Refunds | Case queue | Requester/approver separation, amounts in minor units, decision reason, audit trail. |
| Support Desk | Case queue | Queue SLA, assignment, thread, internal notes, attachments, status. |
| Compliance Cases | Case queue | Evidence, decisions, escalation, retention rules. |
| Reconciliation | Ledger + document | Run status, unmatched entries, resolution actions, audit. |
| Security Events | Ledger | Severity, actor, source, outcome, correlation ID; no editing. |
| Operations & Monitoring | Command center | Job/webhook/outbox health from real checks; failures link to detail. |
| Reports & BI | Document | Defined metrics, date range, export; no vanity charts. |
| Privacy & Retention | Matrix/config | Retention policy changes with confirmation and audit. |
| Platform Settings | Matrix/config | Same rules as System Configuration. |

### 5.4 Authentication pages

- **Archetype:** Focused task, split shell.
- **Layout:** brand aside (desktop) + card (max 440px); single column ≤ 960px with mobile brand.
- **Must include:** title, one-sentence description, labelled fields, primary action, secondary recovery link, legal/security note where required.
- **States:** idle, submitting, field error, form error, success, expired link, locked account, MFA required, rate-limited.
- **Avoid:** gradient overload beyond the aside, marketing copy inside the card, social login that does not exist, password rules hidden until failure.
- **Rules:** the primary action reflects the task ("Sign in", "Create account", "Send reset link"). Error messages do not reveal whether an email exists. Password fields support show/hide. The page sets `lang` and localized copy. Never pre-fill credentials.

---

## 6. UX interaction principles

### 6.1 Validation

| Timing | Rule |
|---|---|
| On change | Only for format feedback that helps (character count, password strength). Do not show errors while the user is still typing a valid value. |
| On blur | Validate the field, show an inline message, keep focus. |
| On submit | Validate all fields, focus the first invalid field, summarise when more than three errors exist. |
| Server error | Map to a field when possible; otherwise show a form-level message with a correlation ID. Never discard input. |

Copy formula: **what happened + why + what to do next.** Example: "Amount exceeds your daily limit. You have Rp 4.500.000 remaining today. Enter a smaller amount or try again tomorrow."

Money validation:

- Reject non-numeric input at parse time; accept a decimal separator according to locale but normalise before sending.
- Validate precision to the currency's minor units.
- Check available balance, minimum, maximum, and fee before enabling review.
- Never round silently. If rounding is required, show the rounded value in the review.

### 6.2 Loading and progress

| Situation | Pattern |
|---|---|
| Initial shell/auth | Branded loading state; no layout shift. |
| Page data | Block-level skeletons matching final geometry. |
| Button action | Inline spinner, preserved width, disabled, `aria-busy`. |
| Background refresh | Keep previous data; small "Updating" indicator. |
| Long-running job (export, statement) | Status row with queued/running/ready/failed and a timestamp; poll with backoff. |
| Upload | Progress bar with percentage and cancel when supported. |

Never block the entire app for a single widget. Never show a spinner and a "no data" message at the same time.

### 6.3 Success and failure feedback

- Success: confirm the outcome, state what changed, and offer the next relevant action ("View receipt", "View transaction").
- Financial success also exists as a durable record (receipt/detail), not only a toast.
- Failure: explain in plain language, keep data, offer retry when safe, and show a reference ID for support.
- Partial failure: report which part succeeded. Example: "Transfer created. The receipt could not be loaded."
- Never say "Something went wrong" without a next step.

### 6.4 Confirmation and authentication matrix

| Action | Confirmation | Step-up |
|---|---|---|
| Sign in | None | Password; TOTP when enabled |
| Submit transfer | Review screen + dialog | Transaction PIN/TOTP as required by policy |
| Add/remove payee or template | Inline confirm for removal | No |
| Add payment method | Provider flow | No |
| Remove payment method | Dialog with affected schedules | PIN |
| Change password | Form + dialog | Current password |
| Enable MFA | Setup flow + verify code | Password |
| Disable MFA | Dialog explains risk | PIN/TOTP |
| Revoke one session | Inline confirm | No |
| Revoke all sessions | Dialog | PIN/TOTP |
| Regenerate recovery codes | Dialog | PIN/TOTP |
| Change email/phone | Form + verification | Password |
| Request data export/deletion | Dialog with consequences | Password/PIN |
| Change role/permissions | Review with impact + reason | Step-up for high-risk |
| Refund approve | Review + reason | Permission + step-up |
| System config change | Diff review + reason | Step-up for high-risk |
| Close account | Typed confirmation + reason | PIN/TOTP |

Rules:

- Confirmation is not a substitute for authorization. The server enforces every action.
- Destructive primary actions are never the default focus.
- The dialog names the object, not just the action.
- Step-up challenges expire and are scoped to the action. Do not reuse a challenge silently.

### 6.5 Transaction status model

| Status | User-facing meaning | UI |
|---|---|---|
| Draft / created | Not submitted | Editable form; no receipt. |
| Pending | Accepted, awaiting processing | Amber badge, explanation, no duplicate submit. |
| Processing | In progress | Amber/brand progress, updated timestamp, support path if delayed. |
| Completed | Settled | Green badge, receipt, balance refreshed. |
| Failed | Not completed | Red badge, reason, safe retry, reference. |
| Reversed | Reversed after completion | Neutral/violet badge, linked reversal entry. |
| Cancelled | Cancelled before processing | Neutral badge, no balance impact. |

The UI never derives status from colour alone, never invents intermediate statuses, and never labels a pending item as completed optimistically.

### 6.6 Empty vs zero vs error vs denied

- **Zero:** "You haven't created a savings goal yet." Action: Create goal.
- **No results:** "No transactions match these filters." Actions: Clear filters.
- **Error:** "Transactions could not be loaded." Action: Try again; reference ID.
- **Denied:** "You don't have access to audit logs." Action: Back to dashboard; contact administrator.

Do not use the same icon, title, or action for all four.

### 6.7 Search, filter, sort, pagination

- Search is explicit (button or debounce), never on every keystroke.
- Filters are combinable, visible, and resettable. Show the active count.
- Date filters state the time zone and whether the range is inclusive.
- Sorting defaults to newest/most relevant. Only one sort is active; the header indicates direction.
- Pagination is server-driven for large datasets. Do not paginate a fully loaded list in the client and call it complete.
- Changing a filter resets to page 1 and clears selection.
- URL state is the source of truth for shareable views (filters, tab, page). **Current:** customer transaction filters are local state; only the admin transaction page reads a `userId` query parameter. URL-backed filters are a target, not an existing capability.
- Export uses the active filter set and states it in the confirmation.

### 6.8 Permission denied

- Hide navigation items the user cannot access (`visibleNavGroups`).
- Do not render an empty shell for an unauthorized route; show a dedicated 403 state with a safe path back.
- Do not reveal whether a hidden entity exists (return 404-style copy when appropriate).
- Disabled controls are used only for actions the user can see but temporarily cannot perform; include the reason. Security-related absence is hidden, not disabled.
- The client is never the enforcement point. Every route and API call is authorized server-side.

### 6.9 Session expiry

- Warn before expiry when the session policy allows (e.g., 2 minutes remaining) with a dialog offering "Stay signed in".
- On expiry, preserve the current route and unsaved non-sensitive form data where safe; do not preserve secrets.
- Redirect to sign-in with a return path, then resume.
- Never silently discard a completed financial action; confirm whether it was submitted before retrying.
- Session identifiers and tokens are never written to `localStorage`; the session cookie is HttpOnly.

### 6.10 Responsive interaction

- Desktop: hover and right-click are enhancements only; all actions are reachable by click and keyboard.
- Touch: minimum 44×44px for primary actions, 24×24px absolute minimum for any target; spacing prevents accidental destructive taps.
- Tables: horizontal scroll must be discoverable (visible scrollbar or edge fade); sticky first/last columns only when tested.
- Forms: one column on mobile; sticky submit only when the form is long; keyboard type matches input (`inputmode`).
- Dialogs: bottom sheets with a drag handle or close button; never a modal taller than the viewport without internal scroll.
- Navigation: the mobile drawer closes on navigation. Returning focus to the menu trigger is **Proposed** and must be implemented with the shared drawer primitive.

### 6.11 Keyboard and focus

- Tab order follows visual order.
- The skip link is the first focusable element and targets `#main-content` (implemented).
- Focus is never trapped outside a dialog; dialogs trap focus while open and restore it on close.
- Focus-visible uses the global 2px `--brand-hover` outline with 2px offset.
- Escape closes popovers, menus, tooltips, drawers, and non-destructive dialogs.
- Arrow keys operate tabs, menus, radio groups, and segmented controls.
- After an action, focus moves to the result heading or the next logical control, and the result is announced.

### 6.12 Copywriting

- Sentence case. No title case except proper nouns and the brand.
- Verbs, not nouns, for actions: "Transfer", "Add money", "Revoke session".
- Specific over generic: "Amount exceeds your daily limit" beats "Invalid amount".
- Never blame the user. Never use "Oops", "Uh oh", "Whoops", or exclamation marks in errors.
- No hype: "seamless", "revolutionary", "supercharge", "effortless", "next-gen" are forbidden.
- Time zone is `Asia/Jakarta` and is labelled `WIB` where ambiguity matters.
- Currency is formatted per wallet currency with `Intl`; do not hard-code symbols.
- Mask sensitive identifiers consistently: card `•••• 4242`, account `•••• 8891`, email `d***@example.com` in logs and support surfaces.
- Indonesian copy follows the same rules and uses the established glossary (Dompet, Transfer, Transaksi, Target Tabungan, Metode Pembayaran, Laporan, Keamanan, Pengaturan, Bantuan).

---

## 7. Prohibited patterns

These are explicit review failures. Each item states the replacement.

| # | Forbidden | Why | Instead |
|---|---|---|---|
| 1 | Every section wrapped in its own rounded card | Produces card soup and destroys hierarchy | Use page sections with headings and dividers; reserve panels for grouped objects |
| 2 | Multiple gradients on one screen | Reads as a template, not a bank | One approved hero surface maximum; flat everywhere else |
| 3 | Gradient text or gradient buttons (outside auth) | Reduces legibility and brand discipline | Solid `--brand` or `--text` |
| 4 | Random decorative circles, blobs, orbs, noise | Decoration without information | Whitespace, typography, and a single real data visual |
| 5 | Glassmorphism panels | Hurts contrast and performance | Opaque `--surface`; blur only on the topbar |
| 6 | Neon, glow, or coloured shadows | Signal "crypto product" | Borders and surface steps |
| 7 | Drop shadows on static cards in dark mode | Muddy, noisy surfaces | Flat surfaces with 1px borders |
| 8 | A different accent colour per feature | Breaks semantic meaning | One brand accent; semantic colours reserved for state |
| 9 | Oversized marketing headings inside the app | Pushes useful data below the fold | 21–25px page title; content first |
| 10 | Emoji as navigation icons, status, or decoration | Inconsistent and unprofessional | Lucide icons with labels |
| 11 | Four identical stat cards as the default page header | Generic dashboard template | Choose an archetype; use metrics only when they are true peers |
| 12 | Repeated identical dashboard cards on every page | Pages stop communicating their job | Page-specific archetypes (§5.1) |
| 13 | Fake analytics, placeholder charts, dummy numbers | Destroys trust in a financial product | Real data or a designed empty state |
| 14 | Decorative sparklines with no series | Implies data that does not exist | Omit, or use a real series with a summary |
| 15 | Auto-playing carousels, marquees, looping motion | Distracting and inaccessible | Static content; user-controlled navigation |
| 16 | Numbers counting up on load | Delays comprehension and implies theatre | Render the final value immediately |
| 17 | Purpose-less whitespace to look "premium" | Wastes screen space and hides data | 4px-grid rhythm; density with hierarchy |
| 18 | Inconsistent spacing, radii, or alignment between sibling cards | Reads as unfinished | Shared tokens and shared components |
| 19 | Arbitrary radii (13px, 18px, 22px) | Visual noise | Radius scale in §2.5 |
| 20 | More than five font sizes or four weights on a page | Fragmented hierarchy | Type scale in §2.3 |
| 21 | Icon-only desktop navigation | Unlearnable and inaccessible | Icon + visible label |
| 22 | Hover-only actions | Unusable on touch and keyboard | Always-visible or menu-based actions |
| 23 | Full-page spinners after the shell rendered | Blocks context and implies failure | Block-level skeletons |
| 24 | Modal for every interaction | Interrupts flow and stacks poorly | Inline forms, drawers, or pages; dialogs for decisions |
| 25 | Nested dialogs | Focus traps break | Multi-step inside one dialog or a page |
| 26 | Colour-only status | Fails WCAG and colour-blind users | Text + icon + colour |
| 27 | Hiding fees, limits, or exchange details until after confirmation | Dark pattern; erodes trust | Show all costs before review |
| 28 | Pre-checked consent, confirmshaming, disguised cancel | Manipulative and often unlawful | Explicit opt-in; neutral cancel |
| 29 | Placeholder text used as a label | Disappears on input; inaccessible | Visible label |
| 30 | Marketing hero, testimonials, or pricing inside the authenticated shell | Off-task and untrustworthy | Task-first layout |
| 31 | Fake real-time claims ("Live") without a stream | Misrepresents data freshness | Show "Updated 14:32 WIB" |
| 32 | Editing balances or ledger entries from an admin table | Violates financial integrity | Ledger-backed operations only, with audit |
| 33 | Storing tokens, session IDs, or secrets in `localStorage` | XSS exposure | HttpOnly session cookie; UI preferences only |
| 34 | Client-side-only permission checks presented as security | Bypassable | Server authorization; UI gating is convenience only |

---

## 8. Frontend implementation standards

### 8.1 Technology constraints

| Concern | Standard |
|---|---|
| Framework | React 19.3, function components, hooks |
| Language | TypeScript strict; no `any` in new UI code |
| Build | Vite 8 |
| Routing | React Router 8 |
| Data | TanStack Query 5 |
| Forms | React Hook Form 7 + Zod 4 |
| Styling | Hand-authored CSS with tokens; Tailwind 4 is imported but not the component convention |
| Icons | lucide-react |
| Utilities installed | `clsx`, `tailwind-merge`, `class-variance-authority` (currently unused) |
| UI framework | **None.** Do not add MUI, Chakra, Ant, shadcn, Radix, Headless UI, or Bootstrap without an explicit architecture decision |

### 8.2 CSS architecture

```
apps/web/src/
├── index.css                    # tokens, resets, global focus, brand classes
├── components/layout/layout.css # shell + shared primitives (sp-)
├── features/shared/pages.css    # shared page primitives (pg-)
├── features/auth/auth.css       # auth shell (approved exception)
├── features/dashboard/dashboard.css
├── features/admin/admin.css
├── features/transactions/transfers.css
├── features/wallets/wallets.css
└── features/savings-goals/savings-goals.css
```

Rules:

- **MUST** define every colour in `index.css` under both themes. No new hex values in feature CSS.
- **MUST** consume tokens with `var(--token)`. Hard-coded colour is a review failure.
- **MUST** keep selectors at two classes maximum and avoid IDs. No `!important`.
- **MUST** scope feature CSS to the feature root (`.tp-page`, `.ap-shell`, `.wp-…`) so it cannot leak.
- **MUST** keep state classes consistent: `.is-active`, `.is-open`, `[aria-invalid="true"]`, `[aria-busy="true"]`, `:disabled`.
- **SHOULD** use `data-state="open|closed|loading|error"` on new shared components instead of multiplying modifier classes.
- **MUST NOT** import a feature stylesheet from another feature.
- **MUST NOT** extend the orphaned `App.css`.
- **MUST NOT** introduce a CSS-in-JS runtime for new components.

### 8.3 Token expansion (Proposed)

Current `index.css` contains colour and semantic tokens only. Add the following non-colour tokens when the shared component layer is introduced. They are additive and do not break existing classes.

```css
:root {
  /* Spacing — 4px base */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-7: 32px;
  --space-8: 40px;
  --space-9: 48px;
  --space-10: 64px;

  /* Radius */
  --radius-xs: 6px;
  --radius-sm: 8px;
  --radius-md: 10px;
  --radius-lg: 12px;
  --radius-xl: 16px;
  --radius-2xl: 20px;
  --radius-pill: 999px;

  /* Type */
  --font-display: 48px;
  --font-h1: 25px;
  --font-h2: 18px;
  --font-h3: 14px;
  --font-body: 13.5px;
  --font-body-sm: 12.5px;
  --font-caption: 11.5px;
  --font-label: 10.5px;

  /* Elevation */
  --shadow-md: 0 8px 24px rgba(0, 0, 0, 0.32);
  --shadow-lg: 0 24px 64px rgba(0, 0, 0, 0.50);

  /* Z-index */
  --z-sticky: 20;
  --z-topbar: 30;
  --z-overlay: 40;
  --z-drawer: 50;
  --z-toast: 100;
  --z-dialog: 110;
  --z-tooltip: 120;
  --z-skip-link: 200;
}

:root[data-theme="light"] {
  --shadow-md: 0 8px 24px rgba(2, 8, 23, 0.12);
  --shadow-lg: 0 24px 64px rgba(2, 8, 23, 0.20);
}
```

Adoption rule: introduce the tokens first, then migrate one component family at a time. Do not mass-replace values in a single commit.

### 8.4 Component architecture (Proposed)

Preferred structure when extraction is justified:

```
src/components/ui/
├── button.tsx
├── field.tsx          # label + control + hint/error
├── input.tsx
├── select.tsx
├── checkbox.tsx
├── switch.tsx
├── dialog.tsx
├── drawer.tsx
├── toast.tsx
├── tooltip.tsx
├── dropdown-menu.tsx
├── badge.tsx
├── tabs.tsx
├── table.tsx
├── pagination.tsx
├── skeleton.tsx
├── empty-state.tsx
└── cn.ts
```

Rules:

- Extract only when there are **two real consumers** or the primitive is genuinely global (dialog, toast, tooltip).
- Keep APIs small: `variant`, `size`, `loading`, `disabled`, `invalid`, `className`.
- Compose class names with `cn()` using `clsx` + `tailwind-merge`.
- Use CVA for multi-axis variants; do not build a variant system for a single component.
- React 19: `ref` is a normal prop for function components. Do not add `forwardRef` to new components.
- Use `useId()` for label/error/dialog IDs (already used for the brand gradient).
- Prefer controlled components for shared forms; support uncontrolled only when native semantics require it.
- Export named components; no default exports in `components/ui`.
- Keep components render-only. Data fetching stays in feature hooks/pages; a shared `Button` never calls an API.

Reference shape:

```tsx
import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "link";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
};

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  disabled,
  className,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "sp-button",
        `sp-button--${variant}`,
        `sp-button--${size}`,
        className,
      )}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <span className="sp-spinner" aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  );
}
```

The `sp-button--{variant}` / `--{size}` classes are **targets**; today only `--primary` and `--secondary` exist.

### 8.5 Naming conventions

| Layer | Convention | Example |
|---|---|---|
| Global shell/shared | `sp-` | `.sp-sidebar`, `.sp-page-title` |
| Shared page primitives | `pg-` | `.pg-panel`, `.pg-table`, `.pg-badge` |
| Feature | Short, documented prefix | `ap-` admin, `tp-` transfers, `wp-` wallets |
| Modifier | `--variant` | `.sp-button--primary` |
| State | `.is-*` or native attribute | `.is-active`, `[aria-invalid="true"]` |
| CSS token | `--kebab-case` | `--text-muted`, `--space-4` |
| React component | PascalCase file + export | `Button.tsx` → `Button` |
| Hook | `use` prefix | `useTheme`, `useWallets` |
| Query key | Array, resource first | `["transactions", filters]` |
| Translation key | English source string | `t("Transfer")` |

Do not add a new three-letter prefix for a new page. Reuse `pg-` for shared page composition and add a feature prefix only when the styles are genuinely page-local.

### 8.6 Tailwind CSS 4 guidance

The project imports Tailwind:

```css
@import "tailwindcss";
```

**Current reality:** application screens use semantic CSS classes, not utility classes. This is intentional. Do not migrate working pages to utilities as a side effect of another task.

If Tailwind utilities are used:

- **MUST** map design tokens through `@theme inline` so utilities resolve to the same variables:

```css
@theme inline {
  --color-bg: var(--bg);
  --color-surface: var(--surface);
  --color-surface-2: var(--surface-2);
  --color-border: var(--border);
  --color-text: var(--text);
  --color-text-muted: var(--text-muted);
  --color-brand: var(--brand);
  --color-success: var(--green);
  --color-danger: var(--red);
  --color-warning: var(--amber);
  --radius-md: var(--radius-md);
  --radius-xl: var(--radius-xl);
  --spacing: 4px; /* 4px base scale: p-1 = 4px, p-4 = 16px */
}
```

- **MUST NOT** use arbitrary values: `bg-[#2f6bff]`, `rounded-[13px]`, `text-[13.5px]`, `gap-[18px]`.
- **MUST NOT** mix utility styling and semantic-class styling on the same component; choose one per component.
- **MUST NOT** use Tailwind colour utilities that bypass the theme tokens (e.g., `bg-blue-500`).
- **MUST** verify both themes after any utility change; utilities can silently break token parity.
- Layout-only utilities (`flex`, `grid`, `gap-*`, `items-*`, `min-w-0`) are acceptable for composition in new components once tokens are mapped.

No `tailwind.config.js` exists; Tailwind 4 is CSS-first. Do not add a JS config without a decision record.

### 8.7 Theming and dark mode

- Theme is `data-theme="dark" | "light"` on `<html>`; dark is the default.
- The inline script in `index.html` applies the stored theme or system preference before first paint. Preserve this no-flash behaviour.
- `use-theme.ts` persists `sentinelpay-theme` and updates `<meta name="theme-color">`.
- Every token must exist in both palettes. A missing light value inherits the dark value silently; review both.
- Dark surfaces use stepped near-blacks, alpha borders, no shadows. Light surfaces use white panels on a tinted background, subtle shadows.
- Images and charts must be checked in both themes; do not use a single chart palette that fails on light.
- `color-scheme` is set per theme so native controls match.
- Do not read tokens from JavaScript to style components. CSS owns theming.
- Do not store anything except the theme preference in storage.

### 8.8 Localization

- Source strings are English keys; Indonesian lives in `lib/i18n.tsx` and is selected when `navigator.language` starts with `id` or the user chooses it.
- Use `t("Key")` for every user-facing string in shared/customer surfaces. Do not concatenate translated fragments.
- Placeholders use `{name}` and are passed as variables.
- Set `<html lang>` to the active locale (implemented).
- Dates and times use `Intl` with `Asia/Jakarta`; money uses `formatMoney(amount, currency, locale)`.
- New UI must add both English and Indonesian copy in the same change, or explicitly mark the key as pending.
- Admin-only labels may remain English temporarily, but do not ship a half-translated page without a tracking note.
- Never translate technical status codes; map them to localized labels in one place.

### 8.9 RBAC in the UI

- `can(user, permission)` gates visibility and affordances.
- `visibleNavGroups(user)` filters navigation; hidden items are absent, not disabled.
- Route elements must still be protected server-side; the client gate is not security.
- Use permission constants, never raw strings scattered across components.
- A denied route renders the 403 state; it does not redirect in a loop.
- Do not render a page skeleton before the user is known and then flash unauthorized content.
- Role labels come from `permissions.ts`; do not invent display names in pages.

### 8.10 Data fetching and mutations

- Use TanStack Query for server state. Do not copy server data into component state for editing lists.
- Query keys are stable and specific: `["wallets"]`, `["wallet", id]`, `["transactions", filters]`, `["audit", filters]`, `["me"]`.
- Lists use a sensible `staleTime` (30–60s) and background refetch; money mutations invalidate balances, transactions, and the affected detail.
- Mutations show pending state, disable duplicate submission, and surface server errors.
- Do not optimistically update balances or transaction status. Financial data waits for the server.
- Non-financial preferences (theme, locale, notification read) may update optimistically with rollback on failure.
- API errors are normalised into a user-safe message plus a correlation ID; raw payloads are never rendered.
- On session expiry, the query layer triggers re-authentication rather than showing a generic error.
- Polling is allowed for job status and monitoring, with backoff and a visible "Updated …" label.

### 8.11 Forms

- React Hook Form + Zod resolver; schema mirrors server validation, which remains authoritative.
- One schema per form; shared field schemas live beside the form, not in a global dumping ground.
- Server field errors map to RHF `setError`; form-level errors render in an alert region.
- Submit is disabled only while pending, not merely because the form is untouched (validation messaging should still work).
- Preserve values on failure; never reset the form after a server error.
- Disable browser autocomplete only for sensitive one-time fields; otherwise set correct `autocomplete` values.
- Focus the first invalid field on submit.
- Use `aria-live="polite"` for form-level status and `role="alert"` for blocking errors.
- Money values stay strings end to end.

### 8.12 Money and financial correctness

Use `apps/web/src/lib/money.ts`:

```ts
import { formatMoney, toMinorUnits, calculateWithdrawalFee } from "../../lib/money";

const amount = "250000.00";
const display = formatMoney(amount, "IDR", "id-ID"); // Rp 250.000
const minor = toMinorUnits(amount);                  // 25000000n
const fee = calculateWithdrawalFee(amount, "IDR");   // "2500.00"
```

Rules:

- **MUST** treat API amounts as decimal strings. Never `Number(amount)`, `parseFloat`, or arithmetic on floats.
- **MUST** use BigInt minor units for sums, percentages, fees, and comparisons.
- **MUST** display currency per wallet; never combine currencies into one total.
- **MUST NOT** apply a hard-coded exchange rate. Currency conversion, if ever added, is a server product with explicit rates and timestamps.
- **MUST NOT** derive balances from transaction lists in the UI when the API provides a balance.
- **MUST** show fees before confirmation and include them in the total.
- **MUST** label amounts with sign in ledger context (`+`, `−`) and use semantic colour only as a supplement.

### 8.13 Accessibility implementation

- WCAG 2.2 AA minimum.
- Use landmarks: `header`, `nav`, `main`, `aside`, `footer`; one `main`.
- Preserve the skip link and `#main-content` target.
- Every input has a label; every icon-only control has an accessible name.
- Errors are announced and associated; status changes use `role="status"` or `role="alert"` appropriately.
- Dialogs: focus trap, initial focus, restore, Escape, `aria-modal`, labelled title.
- Tables: caption, `scope`, sortable headers with `aria-sort`.
- Do not use `aria-label` to duplicate visible text unnecessarily.
- Do not disable zoom (`user-scalable=no` is forbidden).
- Test at 200% zoom and 320px width; content must reflow without horizontal scroll except data tables.
- Target size: 24×24px minimum, 44×44px recommended for primary touch actions.
- Motion respects `prefers-reduced-motion`.
- Contrast: 4.5:1 text, 3:1 large text and essential UI boundaries.
- Do not use colour alone. Do not use placeholder as label. Do not autofocus on mobile (opens keyboard unexpectedly).
- Screen-reader-only text uses a proper visually-hidden class, not `display: none`.

### 8.14 Testing and review

| Layer | Requirement |
|---|---|
| Unit | Money helpers, permission filtering, status mapping, formatting. |
| Component | RTL tests for loading, empty, error, success, disabled, and validation states. |
| Integration | Transfer flow, filters, role-gated rendering, theme/locale switching. |
| Accessibility | Keyboard walkthrough per changed flow; axe-core is **Proposed** and not yet installed. |
| Visual | Manual screenshots at 1440×1000 and 390×844 in dark and light. Automated visual regression is **Proposed**. |
| Build | `pnpm --filter @sentinelpay/web typecheck`, `lint`, `test`, `build` must pass. |

A UI change is not complete because it compiles. It is complete when the primary flow, one failure path, one empty path, mobile, and both themes have been checked.

### 8.15 Performance and loading

- Do not add a font dependency without self-hosting, subsetting, and `font-display: swap`.
- Avoid layout shift: reserve space for charts, skeletons, and images.
- Lazy-load charts and heavy admin views by route.
- Keep CSS in the static stylesheet; do not inject runtime style tags.
- Avoid large icon imports; lucide tree-shakes named imports.
- No animation library for interface motion.
- Measure before optimizing; do not add virtualisation to a 20-row table.

---

## 9. Governance and change process

### 9.1 Adding a component

1. Confirm at least two real use cases or that the primitive is global.
2. Specify anatomy, variants, states, keyboard behaviour, ARIA, and both themes in this document first.
3. Implement with tokens and semantic classes.
4. Add RTL tests for states and keyboard behaviour.
5. Verify 1440/390 and dark/light.
6. Only then migrate existing duplicates; do not leave two live implementations.

### 9.2 Changing a token

- Change both palettes in the same commit.
- Recalculate contrast for affected text pairs.
- Capture before/after screenshots in both themes.
- Check charts, status badges, focus rings, and disabled states.
- Update the token table in this document.

### 9.3 Adding a page

- Declare the archetype.
- Define the primary job and primary action.
- Design loading, empty, error, permission, and success states.
- Specify mobile composition.
- Add navigation entry with permission, label, and breadcrumb.
- Add both languages.
- Complete the page review checklist in Appendix C.

### 9.4 Design review checklist

- [ ] The page answers "how much / what happened / what next" within five seconds.
- [ ] One `h1`, one primary action, one accent colour.
- [ ] No card soup, no extra gradients, no decorative shapes.
- [ ] All numbers are real and correctly formatted with currency.
- [ ] Loading, empty, error, denied, and success states exist.
- [ ] Destructive actions are confirmed and named.
- [ ] Keyboard, focus, labels, and contrast pass.
- [ ] Mobile 390px and desktop 1440px both work.
- [ ] Dark and light both work.
- [ ] Copy is sentence case, specific, and localized.
- [ ] No new colour, radius, font size, or spacing value outside the scales.

---

## Appendix A — Token reference

### A.1 Colour (complete)

| Token | Dark | Light |
|---|---|---|
| `--bg` | `#0a0a0b` | `#f4f6fa` |
| `--bg-elevated` | `#101012` | `#ffffff` |
| `--surface` | `#151517` | `#ffffff` |
| `--surface-2` | `#1a1a1d` | `#f2f5f9` |
| `--surface-3` | `#212125` | `#e7ebf2` |
| `--border` | `rgba(255,255,255,.07)` | `rgba(15,23,42,.08)` |
| `--border-strong` | `rgba(255,255,255,.12)` | `rgba(15,23,42,.14)` |
| `--text` | `#f4f5f7` | `#0f172a` |
| `--text-secondary` | `#c2c4cc` | `#334155` |
| `--text-muted` | `#8b8d97` | `#5f6b7e` |
| `--text-faint` | `#8a8d98` | `#66707f` |
| `--brand` | `#2f6bff` | `#2f6bff` |
| `--brand-text` | `#7ba3ff` | `#1f5cf0` |
| `--brand-strong` | `#1f5cf0` | `#1f5cf0` |
| `--brand-hover` | `#6b98ff` | `#1f5cf0` |
| `--brand-accent` | `#6b98ff` | `#2f6bff` |
| `--brand-soft` | `rgba(47,107,255,.14)` | `rgba(47,107,255,.09)` |
| `--brand-border` | `rgba(47,107,255,.24)` | `rgba(47,107,255,.22)` |
| `--green` | `#37c98b` | `#0b7d55` |
| `--green-soft` | `rgba(55,201,139,.12)` | `rgba(16,157,106,.10)` |
| `--red` | `#ff5d6c` | `#e11d48` |
| `--red-soft` | `rgba(255,93,108,.12)` | `rgba(225,29,72,.08)` |
| `--red-border` | `rgba(255,93,108,.28)` | `rgba(225,29,72,.22)` |
| `--amber` | `#f2b84b` | `#b45309` |
| `--amber-soft` | `rgba(242,184,75,.12)` | `rgba(180,83,9,.10)` |
| `--amber-border` | `rgba(242,184,75,.24)` | `rgba(180,83,9,.22)` |
| `--violet` | `#a78bfa` | `#7c3aed` |
| `--violet-soft` | `rgba(139,92,246,.12)` | `rgba(124,58,237,.09)` |
| `--sidebar-bg` | `#0c0c0d` | `#ffffff` |
| `--topbar-bg` | `rgba(10,10,11,.82)` | `rgba(244,246,250,.85)` |
| `--nav-active-bg` | `var(--surface)` | `#eef2f9` |
| `--row-hover` | `rgba(255,255,255,.02)` | `rgba(15,23,42,.03)` |
| `--overlay` | `rgba(0,0,0,.6)` | `rgba(15,23,42,.35)` |
| `--card-shadow` | `none` | `0 1px 2px rgba(15,23,42,.04)` |
| `--chart-grid` | `rgba(255,255,255,.055)` | `rgba(15,23,42,.07)` |
| `--chart-guide` | `rgba(255,255,255,.24)` | `rgba(15,23,42,.18)` |
| `--chart-line` | `#3b79ff` | `#2f6bff` |
| `--tooltip-bg` | `#f4f5f7` | `#0f172a` |
| `--tooltip-text` | `#101012` | `#f8fafc` |
| `--scrollbar` | `#26262b` | `#c7ced9` |
| `--scrollbar-hover` | `#35353c` | `#aeb7c6` |

### A.2 Scales

| Category | Values |
|---|---|
| Spacing | 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 |
| Radius | 6, 8, 10, 12, 16, 20, 999 (24 auth-only) |
| Font size | 10, 10.5, 11.5, 12.5, 13.5, 14, 16, 18, 20, 25, 28, 34, 48 (clamp) |
| Font weight | 400, 500, 600, 700, 750 (auth display only) |
| Border | 1px |
| Control height | 32, 38, 40, 44, 48 |
| Breakpoints | 640, 900, 1180, 1440 |
| Motion | 120, 140, 160, 200 ms |
| Z-index | 20, 30, 40, 50, 100, 110, 120, 200 |

---

## Appendix B — Implementation status matrix

| Capability | Status | Notes |
|---|---|---|
| Colour tokens, dark/light | Implemented | `index.css` |
| No-flash theme boot | Implemented | `index.html` inline script |
| Shell, sidebar, topbar, breadcrumbs, skip link | Implemented | `layout.css`, layout components |
| Permission-filtered navigation | Implemented | `navigation.ts`, `visibleNavGroups` |
| Shared panel/table/form/badge/tabs/empty/error | Implemented | `pages.css` |
| Auth shell and flows | Implemented | `auth.css`, auth pages |
| Localization (primary customer pages) | Partial | Several admin/support surfaces still mixed |
| Charts | Partial | One real chart; no shared component |
| Spacing/radius/type tokens | Proposed | Values hard-coded today |
| Shared UI component layer | Proposed | No `components/ui` yet |
| Dialog / confirmation | Proposed | Not present |
| Generic drawer | Proposed | Only mobile nav exists |
| Toast | Proposed | Not present |
| Tooltip | Proposed | Not present |
| Dropdown menu | Proposed | Not present |
| Pagination / sortable data grid | Proposed | Static tables only |
| Skeleton component | Proposed | Spinners/text loading only |
| Icon-only sidebar rail | Proposed | Not designed |
| Automated a11y/visual tests | Proposed | Manual evaluation only |

---

## Appendix C — Page review checklist

**Hierarchy**
- [ ] `h1` matches the breadcrumb leaf.
- [ ] Primary figure and primary action are obvious without scrolling.
- [ ] One primary action; secondary actions are visually subordinate.

**Data**
- [ ] Every amount has a currency.
- [ ] No cross-currency totals.
- [ ] Timestamps show `WIB` where ambiguity matters.
- [ ] Statuses use the shared vocabulary and include text.
- [ ] No fabricated data, trends, or metrics.

**States**
- [ ] Loading (block-level).
- [ ] Zero data.
- [ ] No results (filters).
- [ ] Error with retry and preserved input.
- [ ] Permission denied without data leakage.
- [ ] Success with a durable record.
- [ ] Pending/processing with what happens next.

**Interaction**
- [ ] Money movement requires review and confirmation.
- [ ] Double submit is prevented.
- [ ] Destructive actions name the object and consequence.
- [ ] Step-up is required where the matrix says so.
- [ ] Filters/page/tab are reflected in the URL.

**Responsive**
- [ ] 1440×1000 and 390×844 checked.
- [ ] No horizontal page scroll; tables scroll deliberately.
- [ ] Actions remain reachable on touch.
- [ ] Dialog/drawer behaviour on mobile.

**Accessibility**
- [ ] Keyboard reachable in visual order.
- [ ] Focus visible; dialog focus restored.
- [ ] Labels, descriptions, errors associated.
- [ ] Contrast ≥ 4.5:1 / 3:1.
- [ ] Reduced motion respected.
- [ ] 200% zoom and 320px reflow.

**Visual**
- [ ] One accent colour; one gradient maximum.
- [ ] No decorative circles/blobs/glow.
- [ ] Radii and spacing from the scale.
- [ ] Both themes checked.
- [ ] No emoji.

**Copy**
- [ ] Sentence case.
- [ ] Specific errors with next step.
- [ ] No hype or blame.
- [ ] Both English and Indonesian where applicable.

---

## Appendix D — Pull request checklist

- [ ] Uses existing tokens; no new hex values.
- [ ] No new font size, radius, spacing, or z-index outside the scales.
- [ ] No new UI framework or dependency.
- [ ] Shared component reused where one exists.
- [ ] Loading/empty/error/denied states included.
- [ ] Dark and light verified.
- [ ] 1440 and 390 verified.
- [ ] Keyboard path verified.
- [ ] Money uses `lib/money.ts`; no floats.
- [ ] Permissions use `can()` and are enforced server-side.
- [ ] Copy localized in both languages.
- [ ] `typecheck`, `lint`, `test`, and `build` pass.
- [ ] No secrets, tokens, or session identifiers added to storage or logs.
- [ ] Documentation updated if a token or shared component changed.

---

## Appendix E — Glossary

| English | Indonesian | Notes |
|---|---|---|
| Wallet | Dompet | Currency-scoped account. |
| Balance | Saldo | Never combine currencies. |
| Transfer | Transfer | Primary money-movement action. |
| Transaction | Transaksi | Ledger entry. |
| Reference | Referensi | Stable identifier shown to users. |
| Savings goal | Target Tabungan | Ledger-backed goal. |
| Payment method | Metode Pembayaran | Funding instrument. |
| Statement | Laporan | Period-based document. |
| Notification | Notifikasi | User-facing event. |
| Security center | Pusat Keamanan | MFA, PIN, sessions. |
| Profile & settings | Profil & Pengaturan | Identity and preferences. |
| Support | Bantuan | Tickets and help. |
| Audit log | Log Audit | Immutable staff action record. |
| Role & permissions | Peran & Izin | RBAC configuration. |
| Transfer monitoring | Pemantauan Transfer | Operational ledger. |
| Fraud & risk | Fraud & Risiko | Case queue and signals. |
| System configuration | Konfigurasi Sistem | Platform settings. |
| Pending | Menunggu | Accepted, not settled. |
| Processing | Diproses | In progress. |
| Completed | Selesai | Settled. |
| Failed | Gagal | Not completed. |
| Reversed | Dibalik | Reversal after completion. |
| Cancelled | Dibatalkan | Cancelled before processing. |
| Frozen | Dibekukan | Restricted by risk/compliance. |

---

## Appendix F — Related documents

- `README.md` — setup, architecture, and operations.
- `docs/ACCESSIBILITY.md` — WCAG 2.2 AA evaluation and contrast measurements.
- `docs/SECURITY.md` — authentication, sessions, RBAC, and security controls.
- `docs/LAPORAN_AKHIR.md` — engineering maturity report (Indonesian).
- `docs/PRODUCTION_CHECKLIST.md` — production readiness.
- `apps/web/src/index.css` — colour and theme source of truth.
- `apps/web/src/components/layout/layout.css` — shell implementation.
- `apps/web/src/features/shared/pages.css` — shared page primitives.
- `apps/web/src/components/layout/navigation.ts` — navigation and RBAC structure.
- `apps/web/src/lib/money.ts` — financial formatting and arithmetic.

---

**End of document.** Changes to tokens, shared components, or page archetypes require review against this document and the checklists above.
