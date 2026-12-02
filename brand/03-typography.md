# 03 — Typography

Your mockup pairs a bold transitional serif for display with a clean UI sans. Both below are free (Google Fonts).

| Role | Font | Weights |
|---|---|---|
| Display / wordmark / playlist titles | **Newsreader** (fallback: Source Serif 4, Georgia) | 600, 700 |
| UI / body / labels | **Inter** (fallback: system-ui) | 400, 500, 600 |
| Numerals (times, track #) | Inter with `font-variant-numeric: tabular-nums` | 400 |

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Newsreader:opsz,wght@6..72,600;6..72,700&display=swap" rel="stylesheet">
```
```css
--font-display: 'Newsreader','Source Serif 4',Georgia,serif;
--font-ui: 'Inter',system-ui,-apple-system,'Segoe UI',sans-serif;
```
*(If you ship a desktop app, bundle the font files locally instead of using the CDN.)*

## Scale
| Token | Size / line | Font | Use |
|---|---|---|---|
| `display` | 56 / 60, -0.02em | Display 700 | Playlist hero title |
| `h1` | 32 / 38 | Display 600 | Page titles |
| `h2` | 22 / 28 | Display 600 | Section titles |
| `body` | 15 / 22 | UI 400 | Track titles, default |
| `body-sm` | 13 / 18 | UI 400 | Artist, album |
| `label` | 12 / 16, +0.08em, uppercase | UI 500 | "PLAYLIST", column headers |
| `mono-time` | 12 / 16 | UI tabular | Durations, progress times |

## Rules
- Serif is for **names and moments** (titles, brand). Never for dense lists or buttons.
- Max one display-size heading per screen.
- Track title `text-1`, artist/album `text-2`. Truncate with ellipsis, never wrap in rows.
