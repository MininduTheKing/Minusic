# 05 — UI Tokens & Component Specs

Matches your mockup. Use with the variables in `02-color-system.md`.

## Tokens
```css
:root {
  /* radius */ --r-sm:8px; --r-md:12px; --r-lg:16px; --r-pill:999px;
  /* spacing (4px base) */ --s-1:4px; --s-2:8px; --s-3:12px; --s-4:16px; --s-5:24px; --s-6:32px; --s-7:48px;
  /* motion */ --ease:cubic-bezier(.2,.7,.2,1); --t-fast:120ms; --t-base:200ms; --t-slow:400ms;
  /* elevation (use sparingly) */ --shadow-pop:0 8px 24px rgba(0,0,0,.45);
  /* layout */ --sidebar-w:240px; --player-h:88px;
}
```

## Tailwind (v3) extension
```js
// tailwind.config.js
theme: { extend: {
  colors: {
    bg: { 0:'#0B0D0C', 1:'#121413', 2:'#1A1D1B', 3:'#242825' },
    line:'#2C312E',
    ink: { 1:'#E6EDE3', 2:'#A3ACA5', 3:'#6F7872' },
    sage: { 300:'#A6C7B3', 500:'#8FB59E', 600:'#6F9A82', 700:'#4E7561' },
    moss:'#2F4A3C', lagoon:{ DEFAULT:'#6B98A0', deep:'#3E5F66' }, mist:'#C9D8CC',
  },
  fontFamily: { display:['Newsreader','Source Serif 4','Georgia','serif'], ui:['Inter','system-ui','sans-serif'] },
  borderRadius: { sm:'8px', md:'12px', lg:'16px' },
}}
```

## Components
**Sidebar** – width 240, `bg-1`, padding 24. Logo lockup top. Nav items 40px tall, icon 20px + label `body`, `text-2`. Hover `bg-3`; active `bg-3` + `text-1` + icon `sage-500`. "Playlists" is a `label` heading.

**Playlist banner** – radius 16, height ~240, `--grad-banner` + leaf fans + fade. Centred: `label` "PLAYLIST", `display` title, `body` description, `body-sm` meta (creator name in `text-1`).

**Primary play button (hero)** – 64px circle, `sage-500`, icon `#0B0D0C`. Hover `sage-300` + scale 1.04. Pressed `sage-600`. Secondary icon button: 40px, `bg-2`, icon `text-1`.

**Search pill** – height 40, radius pill, `bg-2` at 80%, 1px `line`, icon `text-3`. Focus: 1px `sage-500` ring.

**Track table** – header: `label`, `text-3`, bottom border `line`. Rows 48px, radius 8, columns `#`(48) / Title / Artist / Album / duration. Hover: `bg-3`, `#` swaps to a 28px play circle (`bg-3` fill, `text-1` icon). Playing row: title in `sage-500`, small animated 3-bar eq in place of `#`. Durations tabular, right-aligned, `text-2`.

**Player bar** – height 88, `bg-1`, top border `line`. Left: 52px art (radius 8) + title/artist. Centre: shuffle · prev · **play 40px sage** · next · repeat, below them a progress row (time · bar · time). Right: volume, queue, fullscreen. Icons 20px `text-2`, hover `text-1`, active `sage-500`.

**Progress / volume bar** – track 4px `bg-3`, filled `sage-500`, thumb 12px `sage-300` (visible on hover/drag, glow `0 0 0 4px rgba(143,181,158,.18)`).

**Icons** – outline style, 1.5px stroke, rounded caps. Use Lucide (`lucide-react`) to match your mockup.

## Motion
Hover/press `--t-fast`; panel and page transitions `--t-base` with `--ease`; banner/art fades `--t-slow`. No bounce, no spin. Respect `prefers-reduced-motion`.

## Accessibility
- Visible focus ring: 2px `sage-300` outline, 2px offset.
- Hit targets ≥ 40px; icon-only buttons need `aria-label`.
- Keep text on banners over a darkened area; if contrast drops under 4.5:1, add a `rgba(11,13,12,.35)` scrim.

## Light theme (optional, later)
Invert surfaces to `#F3F6F1 / #E8EEE6 / #DDE5DA`, text `#1B211D / #4A554E`, keep `sage-600` as primary. Build dark first.
