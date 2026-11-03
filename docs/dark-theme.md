# Dark theme reference

This document records the borderless English storefront before dark mode is removed. It is a historical design reference, not a requirement to keep dark mode enabled.

## Visual rules

The hardware catalogue uses near-black backgrounds, neutral text, and large product photography on the home page. Category pages use compact rows with aligned specifications and prices.

- All interface text is English.
- Geist Sans is the interface font. Geist Mono is used for product codes and counts. Both fonts are self-hosted.
- Cards, inputs, buttons, and sections have no decorative borders or dividers. Hover states never add borders.
- Keyboard focus retains a blue outline. Reduced-motion preferences disable transitions.
- Missing photographs use component icons and a "No image" label. Images from other products are not substitutes.

## Colour tokens

| Role | Value |
| --- | --- |
| Page | `#0a0a0a` |
| Section | `#111111` |
| Raised control | `#1a1a1a` |
| Hover | `#242424` |
| Pressed | `#303030` |
| Main text and primary action | `#ededed` |
| Secondary text | `#a3a3a3` |
| Keyboard focus | `#52a8ff` |
| Product photograph background | `#f0f0f0` |

## Gradients and interaction

The page combines two radial gradients. Blue `rgb(0 112 243 / 0.17)` sits at `80% 8rem` in a `56rem 30rem` ellipse. Violet `rgb(126 65 210 / 0.1)` sits at `20% 12rem` in a `40rem 24rem` ellipse. Both fade to transparent at 70%.

Section backgrounds use a 145-degree gradient from `#181818` to `#101010` at 70%. Photograph backgrounds use a 135-degree gradient from `#fafafa` to `#dcdcdc`.

Product rows change background on hover. Their "View specs" action inverts to light grey with dark text. Background transitions take 160 ms. Product images do not move or scale.

## Implementation snapshot

`tokens.css` owns colours, gradients, and font families. `src/styles/global.css` owns shared interaction styles. `uno.config.ts` maps semantic utilities and enables the daisyUI light and dark presets.

`BaseLayout.astro` applies the stored theme before first paint, otherwise follows the system preference. `SiteHeader.astro` contains the theme toggle. The stored choice uses the `comp3500-theme` key.

The first commit containing this document preserves that implementation. The following commit removes dark mode and keeps the light palette.
