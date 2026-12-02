# 02 — Colour System

Sampled from your mockup, then extended into a full scale. All text pairs below meet WCAG AA on their stated surface.

## Surfaces (dark theme, default)
| Token | Hex | Use |
|---|---|---|
| `bg-0` | `#0B0D0C` | App canvas behind panels, scrims |
| `bg-1` | `#121413` | Sidebar, player bar, main content |
| `bg-2` | `#1A1D1B` | Cards, inputs, search pill |
| `bg-3` | `#242825` | Hover rows, selected nav item |
| `line` | `#2C312E` | Dividers, 1px borders |

## Text
| Token | Hex | Use |
|---|---|---|
| `text-1` | `#E6EDE3` | Titles, track names (mist cream) |
| `text-2` | `#A3ACA5` | Artist, album, secondary |
| `text-3` | `#6F7872` | Hints, disabled, timestamps |

## Brand
| Token | Hex | Use |
|---|---|---|
| `sage-300` | `#A6C7B3` | Hover on primary, highlights |
| `sage-500` | `#8FB59E` | **Primary**: play button, progress, logo, active |
| `sage-600` | `#6F9A82` | Pressed, subtle fills |
| `sage-700` | `#4E7561` | Dunes/shapes, tags |
| `moss` | `#2F4A3C` | Deep brand fill, illustrations |
| `lagoon` | `#6B98A0` | **Secondary**: banner gradients, links |
| `lagoon-deep` | `#3E5F66` | Gradient end, illustration depth |
| `mist` | `#C9D8CC` | Light illustration tone |

## Semantic (muted to stay calm)
`success #8FB59E` · `warning #CBB27A` (dry grass) · `error #C98A82` (clay) · `info #6B98A0`

## Pairing rules
- Text on `sage-500` buttons: `#0B0D0C`.
- Sage only for *one* focal thing per view (play, progress, active item).
- Never pure `#000` / `#fff`.

## Gradients
```css
--grad-banner: linear-gradient(135deg, #7FA08A 0%, #5D8789 55%, #2F4A4F 100%);
--grad-banner-fade: linear-gradient(to bottom, transparent 50%, #121413 100%);
--grad-cover-a: linear-gradient(135deg, #2F4A3C, #6B98A0);
--grad-cover-b: linear-gradient(135deg, #121413, #3E5F66);
--grad-cover-c: linear-gradient(135deg, #C9D8CC, #6F9A82);
```

## CSS variables
```css
:root {
  --bg-0:#0B0D0C; --bg-1:#121413; --bg-2:#1A1D1B; --bg-3:#242825; --line:#2C312E;
  --text-1:#E6EDE3; --text-2:#A3ACA5; --text-3:#6F7872;
  --sage-300:#A6C7B3; --sage-500:#8FB59E; --sage-600:#6F9A82; --sage-700:#4E7561;
  --moss:#2F4A3C; --lagoon:#6B98A0; --lagoon-deep:#3E5F66; --mist:#C9D8CC;
  --success:#8FB59E; --warning:#CBB27A; --error:#C98A82; --info:#6B98A0;
}
```
