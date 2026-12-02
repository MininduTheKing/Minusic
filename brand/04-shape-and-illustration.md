# 04 — Shape & Illustration Language

Nature is abstracted into **four primitives**. Combine them; don't draw realistic plants.

| Primitive | Meaning | Construction |
|---|---|---|
| **Leaf (vesica)** | Brand signature | Two mirrored cubic curves meeting at tip and base; optional midrib + 2–4 veins |
| **Rings** | Ripples, sound, tree rings | Concentric circles, 2px stroke, fading opacity |
| **Dunes / hills** | Horizon, calm | Layered smooth bezier bands, light to dark |
| **Waves** | Rhythm, breath | Parallel sine-like strokes, decreasing opacity |

Plus a **sun/moon dot**: one flat `#E6EDE3` circle used as the single focal point.

## Two illustration modes
1. **Line-art leaves** (banners, empty states): 1.3px strokes in `#0E1A15` at 40–55% opacity over a gradient, arranged as fans from corners. See `assets/banner-leaf-pattern.svg`.
2. **Solid shapes** (cover art, onboarding): flat fills from the brand palette at 35–90% opacity, overlapping for depth. See `assets/cover-0*.svg`.

## Cover-art system (auto-generated playlist/album art)
Pick a template by hashing the playlist id, so art stays stable.
| Template | File | Mood |
|---|---|---|
| Leaves | `cover-01-leaves.svg` | Acoustic, organic |
| Rings | `cover-02-rings.svg` | Ambient, focus |
| Dunes | `cover-03-dunes.svg` | Chill, daytime |
| Waves | `cover-04-waves.svg` | Lo-fi, flow |

Rules: max 3 shape layers, max 1 focal dot, always within the palette, no text on covers.

## Motifs in the UI
- **Banner**: gradient + corner leaf fans + bottom fade into `bg-1`.
- **Empty states**: one large leaf or ring set at 20% opacity, centred, with a one-line message.
- **Loading**: a leaf outline whose midrib draws in (stroke-dashoffset), 1.2s ease-in-out loop.
- **Now-playing visual**: rings expanding from the album art at low opacity, tied to playback.
- **Dividers/background**: avoid patterns behind lists. Keep rows clean.

## Don'ts
Photos of plants, detailed botanical drawings, drop shadows on shapes, more than two hues in one illustration, emoji leaves.
