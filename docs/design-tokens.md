# AgroBridge design tokens — v3 "Field Ledger"

Source of truth: `apps/web/src/tokens.css` (light), `apps/web/src/dark.css` (`html[data-theme="dark"]`),
`apps/web/tailwind.config.js` (utility names → variables), and `apps/web/src/lib/motion.ts` (motion in JS).
This page describes those files; when they disagree, the CSS wins and this page is stale.

## Principles

1. **Paper, not glass.** Flat surfaces, hairline borders and minimal shadow. No gradients, no glassmorphism,
   no glow. The one exception is the header, which uses a near-opaque blur so content scrolling under it
   stays legible.
2. **One action colour.** Green `--color-action` marks the primary action, and only that. Everything else is
   neutral stone.
3. **Colour carries meaning, never decoration.**
   - Amber means "needs you".
   - Red means "stopped or destructive".
   - Teal means "AI-generated".
   - Workflow status goes through `statusTone()` (`src/lib/status-tone.ts`).
4. **Bangla first.** Every `text-*` size reads its line-height from `--lh-*`, which switches to the looser
   `--leading-bn-*` pairs under `html[lang="bn"]`.
5. **Calm motion.**
   - One entrance per page: the shell's fade plus a 6 px rise.
   - Short, eased state changes.
   - Nothing moves for users who ask for reduced motion.

## Colour

| Token | Light | Use |
|---|---|---|
| `--color-action` / `-hover` / `-active` | #1d6b3c / #175632 / #113f25 | Primary buttons, selected chips, active nav pill text. White on action is 6.5:1. |
| `--color-brand-50 … 950` | #eff6f0 … #0a2817 | Brand ramp. 600 (#2a7a4b, 5.3:1) is for icons and the focus ring; 50/100 are tints. |
| `--color-stone-50 … 900` | #faf9f6 … #1c1b18 | Warm neutrals. 900 for headings, 700 for body, 500 (#6f6b5f, 4.9:1 on the page) is the lightest text allowed. |
| `--color-surface-bg` | #f6f5f0 | Page. |
| `--color-surface-card` | #ffffff | Cards, sheets, the header. |
| `--color-surface-card-subdued` | #f1f0ea | Quiet panels inside a card. |
| `--color-surface-border` / `-strong` | #e6e4dc / #d3d0c5 | Hairlines; control borders. |
| `--color-ai-indigo` / `-light` | #0f6a73 / #e9f4f4 | AI surfaces (name kept for compatibility; the hue is teal). White on it is 6.3:1. |
| `--color-critical` / `-strong` | #d92d20 / #b42318 | Danger accent / filled danger with a white label (6.6:1). |
| `--color-{success,warning,danger,info}-{bg,border,text}` | see `tokens.css` | Badge and banner triplets. Every text-on-bg pair is AA. |

Dark mode re-points the same names in `dark.css`. Components never branch on the theme.

Tailwind: `bg-action`, `text-stone-700`, `bg-surface-card`, `border-surface-border`,
`bg-enterprise-ai-light text-enterprise-ai`, and so on. Raw hex in TSX is rejected by `scripts/preflight.mjs`.

## Type

| Step | Size | Latin leading | Bangla leading |
|---|---|---|---|
| `2xs` | 11px | 16px | 18px |
| `xs` | 12px | 18px | 19px |
| `sm` | 13px | 20px | 21px |
| `md` | 15px | 22px | 24px |
| `base` | 16px | 25px | 26px |
| `lg` | 18px | 28px | 29px |
| `xl` | 22px | 32px | 35px |
| `2xl` | 28px | 38px | 40px |
| `display` | 34px | 44px | 46px (numerals only) |

- Headings use 600 weight; nothing heavier.
- The heading roles `.h1`, `.h2`, `.card-title` and `.stat` live in `index.css`.
- Numbers in tables and figures are `tabular-nums`.
- All user-visible numbers go through `formatNumber`, money through `formatBDT`, dates through
  `formatDate` / `formatDateTime` / `formatTime` / `formatLongDate`, which render in Asia/Dhaka.

## Shape and elevation

| Token | Value | Use |
|---|---|---|
| `--radius-card` | 16px | Cards, sheets (`rounded-card`) |
| `--radius-button` / `--radius-input` | 12px | Buttons, inputs, selects |
| `--radius-chip` | 999px | Chips, pills |
| `--shadow-card` | 0 1px 2px / 4% | Resting cards (nearly flat) |
| `--shadow-cardHover` | — | `Card variant="interactive"` hover only |
| `--shadow-float` | layered | Toasts, dialogs, the account menu |

## Layout

- The shell's `main` is `max-w-7xl`, with `px-4 sm:px-6 lg:px-8`.
- Forms sit in `max-w-2xl`.
- Main plus aside uses `lg:grid-cols-[minmax(0,1fr)_340px]`.
- Phone: a 72 px docked bottom bar (`--shell-nav-offset`) plus the device inset. `main` clears both.
- Desktop (md and up): a grouped sidebar (Farming, Trade, Account) and no bottom bar.
- Touch targets are at least 44 px. Inputs and selects are 48 px.

## Motion

| Token | Value | Use |
|---|---|---|
| `--motion-micro` | 120ms | Colour and border feedback |
| `--motion-short` | 200ms | Hover, small state changes |
| `--motion-medium` | 280ms | Sheets, dialogs |
| `--motion-long` | 420ms | Rare, large transitions |
| `--ease-standard` | cubic-bezier(0.2, 0, 0, 1) | State changes |
| `--ease-enter` | cubic-bezier(0.05, 0.7, 0.1, 1) | Things arriving |
| `--ease-exit` | cubic-bezier(0.3, 0, 0.8, 0.15) | Things leaving |

In JS, use `motionTokens` from `src/lib/motion.ts` (durations, eases, the `sheet` spring) with framer-motion's
`m` component. Do not use `motion` or the `layout` prop: only `domAnimation` is loaded.

`MotionConfig reducedMotion="user"` and the CSS reduced-motion rule cover every animation.

## Primitives (`src/components/ui.tsx`)

| Category | Primitives |
|---|---|
| Actions | `Button` (primary, cta, soft, outline, ghost, danger; sm, md, lg; `loading`), `IconButton` |
| Surfaces | `Card` (default, static, subdued, interactive) |
| Forms | `Input`, `Select`, `Field`, `Label` |
| Status | `Badge` (default, brand, success, warning, danger, info, ai, outline) |
| Choices | `Chip`, `ChipRow` |
| Loading and empty | `Skeleton`, `EmptyState`, `Spinner` |
| Errors | `ErrorBanner`, `BlockError` |
| Page structure | `PageHeader`, `SectionHeader`, `StatTile`, `Stepper` |
| Navigation | `BottomNav`, `Sidebar` |
| Overlays and feedback | `Modal` (a bottom sheet on phones), `useConfirm`, `useToast` |

Toasts sit above dialogs. They have a close button and pause on hover or focus.
