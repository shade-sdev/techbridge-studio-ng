---
name: "TechBridge Studio"
description: "Modern glassmorphism design system for an electronic parts and equipment e-commerce storefront and backoffice operations platform."
---

## Overview

TechBridge Studio is a modern glassmorphism e-commerce platform built for electronic parts and equipment. The visual language balances technical precision with airy, translucent depth: frosted glass panels float over cool atmospheric gradients, anchored by deep navy typography, electric cobalt blue primary actions, and signal orange status highlights.

The system serves two distinct yet unified environments: a high-conversion **Storefront** designed for visual product discovery and spec comparison, and a high-clarity **Backoffice** designed for inventory, order fulfillment, and revenue telemetry. Both share identical glass surface treatments, typographic hierarchy, and component tokens.

## Colors

The palette derives directly from the TechBridge Studio mark: **Electric Cobalt** (`#005CE6`) for primary brand presence and interactive focus, **Deep Navy** (`#071A38`) for authoritative headings and dark anchors, and **Signal Orange** (`#FF6B00`) reserved for live indicators, flash deals, and high-priority operational alerts. Light mode is the default polarity, using cool-tinted alabaster surfaces (`#FAF8FF` to `#ECEDF9`) that allow frosted glass layers (`bg-light-surface-container-lowest/75`) to remain legible and luminous.

- **Primary:** Electric Cobalt (`#0046B4` for AA text/button contrast, `#005CE6` for containers and brand accents).
- **Secondary:** Slate Navy (`#4E5E80` / `#081B39`) for supporting chrome, secondary buttons, and metadata.
- **Tertiary / Signal:** Warm Amber-Orange (`#863500` accessible text, `#FF6B00` decorative/badge accent) for stock alerts and featured tags.
- **Semantic Status:** Green (`#15803D`) for in-stock and fulfilled states; Crimson (`#BA1A1A`) for out-of-stock and failed orders.

```yaml
colors:
  brand-navy: "#071A38"
  brand-blue: "#005CE6"
  signal-orange: "#FF6B00"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  light:
    primary: "#0046B4"
    on-primary: "#FFFFFF"
    primary-container: "#005CE6"
    on-primary-container: "#FFFFFF"
    secondary: "#4E5E80"
    on-secondary: "#FFFFFF"
    secondary-container: "#D7E2FF"
    on-secondary-container: "#081B39"
    tertiary: "#863500"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#FFDBCC"
    on-tertiary-container: "#351000"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FAF8FF"
    on-background: "#191B23"
    surface: "#FAF8FF"
    surface-dim: "#D8D9E5"
    surface-bright: "#FAF8FF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F2F3FF"
    surface-container: "#ECEDF9"
    surface-container-high: "#E7E7F3"
    surface-container-highest: "#E1E2ED"
    on-surface: "#191B23"
    surface-variant: "#DFE2F4"
    on-surface-variant: "#424655"
    outline: "#737686"
    outline-variant: "#C2C6D7"
    inverse-surface: "#2E3039"
    inverse-on-surface: "#EFF0FC"
    inverse-primary: "#B3C5FF"
  dark:
    primary: "#B3C5FF"
    on-primary: "#002B74"
    primary-container: "#005CE6"
    on-primary-container: "#DEE4FF"
    secondary: "#B6C7ED"
    on-secondary: "#20304F"
    secondary-container: "#364767"
    on-secondary-container: "#D7E2FF"
    tertiary: "#FFB693"
    on-tertiary: "#561F00"
    tertiary-container: "#AD4600"
    on-tertiary-container: "#FFDED0"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#11131B"
    on-background: "#E1E2ED"
    surface: "#11131B"
    surface-dim: "#11131B"
    surface-bright: "#373942"
    surface-container-lowest: "#0B0E16"
    surface-container-low: "#191B23"
    surface-container: "#1D1F28"
    surface-container-high: "#272A32"
    surface-container-highest: "#32343D"
    on-surface: "#E1E2ED"
    surface-variant: "#424655"
    on-surface-variant: "#C2C6D7"
    outline: "#8C90A1"
    outline-variant: "#424655"
    inverse-surface: "#E1E2ED"
    inverse-on-surface: "#2E3039"
    inverse-primary: "#0055D5"
```

## Typography

TechBridge Studio pairs **Space Grotesk** for geometric, hardware-inspired headlines with **Geist** for crisp, legible product copy and **Geist Mono** for SKUs, technical specifications, pricing alignment, and backoffice order IDs. All numeric data—prices, stock counts, percentages, and timestamps—must use `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Space Grotesk"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 54px
    letterSpacing: -0.025em
  display-lg-mobile:
    fontFamily: "Space Grotesk"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: "Space Grotesk"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: "Space Grotesk"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: "Space Grotesk"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.01em
  title-lg:
    fontFamily: "Geist"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.005em
  title-md:
    fontFamily: "Geist"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Geist"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Geist"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Geist"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.01em
  label-lg:
    fontFamily: "Geist"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.005em
  label-md:
    fontFamily: "Geist"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.02em
  label-sm:
    fontFamily: "Geist"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.03em
  mono-md:
    fontFamily: "Geist Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Geist Mono"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.02em
```

## Layout & Spacing

Desktop layouts use a 12-column fluid grid inside a `1280px` max-width container with `24px` outer page margins (`16px` on mobile). The storefront employs generous vertical rhythm (`48px` section gaps) to frame hero hardware photography, while the backoffice uses a persistent `240px` frosted sidebar and tighter `16px`–`24px` bento grid gutters for scannable operational telemetry. Spacing strictly follows a `4px` base unit (`4px`, `8px`, `12px`, `16px`, `24px`, `32px`, `48px`).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
  page-margin-mobile: 16px
```

## Elevation & Depth

Depth is achieved through **layered glassmorphism**: translucent frosted panels (`bg-light-surface-container-lowest/75` with `backdrop-blur-md` or `backdrop-blur-xl`) sit above soft radial atmospheric gradients (`light-primary-container/10` and `light-secondary-container/25`). Every glass surface is defined by a crisp 1px specular border (`border-light-outline-variant/60` or `border-white/70`) and a diffused, cool-tinted ambient shadow rather than heavy dark drop shadows. Sticky headers and floating navigation docks use higher blur (`backdrop-blur-xl`) and `z-30`+ layering so scrolling product cards remain softly visible underneath.

## Shapes

Hardware-inspired precision meets modern softness. Primary cards, product tiles, and backoffice panels use `lg` (`16px`) or `xl` (`24px`) corners, nested elements step down to `md` (`12px`) or `DEFAULT` (`8px`), and interactive pills, search bars, and primary CTAs use `full` (`9999px`) or `md` (`12px`) depending on density.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel crisp, optical, and immediate—like a precise, well-engineered control. Micro-interactions (hover, focus rings, button press) resolve in `120ms`, while glass panels, drawers, and modal sheets enter with a smooth `240ms` deceleration curve. Only `transform`, `opacity`, and color properties animate; never animate layout geometry.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 1, 1)
```

## Voice & Content Strategy

Copy is **concise, technical, and direct**—avoiding marketing fluff ("Reimagine", "Elevate"). Product titles lead with product type and key spec (e.g., `Digital Oscilloscope 200 MHz, 4-Channel`, `Programmable DC Power Supply 30 V / 5 A`). Headings use sentence case in the backoffice and crisp title case for storefront collections. Action buttons always use specific verb phrases (`Add to Cart`, `Export Orders CSV`, `Restock SKU`, `Compare Specs`). Currency displays with `$` and two decimal places when cents are non-zero, or whole dollars otherwise (`$2,499`), always formatted with `tabular-nums`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
