# CurioCrate Materials: teacher-side design system

From the ui-ux-pro-max skill (style search: "Soft UI Evolution" + "Bento Box Grid"), adapted to the brand rules that
already stand: CurioCrate blue, Gabarito headings, Lexend body, light and dark (DECISIONS D10). The skill's default
pick (black and gold, liquid glass, Baloo/Comic Neue) was rejected: off-brand, and glass hurts text contrast.

## Style
- **Soft UI Evolution**: soft layered shadows, clear contrast (4.5:1+), radius 14-20px on cards, 200-300 ms motion,
  visible focus rings (3px, accent ring token).
- **Bento layout** on the teacher home: modular cards of different sizes, one hero card, generous gaps (16-24px).
- Colour only from `--sx-*` tokens. One accent (blue) for primary actions; kit caps (teal / indigo / violet) only to
  tell kits apart. Status: success green, warning amber, danger red, each with its soft tint.
- Icons: the site's SVG icon set (`components/ui/Icon`), never emoji.

## Tokens used
| Use | Token |
| --- | --- |
| Page / card | `--sx-bg`, `--sx-surface`, `--sx-surface-2`, `--sx-sunken` |
| Lines | `--sx-border`, `--sx-border-strong` |
| Text | `--sx-heading`, `--sx-text`, `--sx-muted` |
| Accent | `--sx-accent`, `--sx-accent-soft`, `--sx-accent-ring`, `--sx-on-accent` |
| Hero band | `--sx-navy`, `--sx-on-navy`, `--sx-on-navy-muted` |
| Shadow | soft: `0 1px 2px rgba(11,27,58,.05), 0 8px 24px rgba(11,27,58,.06)`; lifted on hover: `0 12px 32px rgba(11,27,58,.10)` |

## Components
- **Card**: surface, 1px border, radius 18px, soft shadow, 20-24px padding; hover lifts shadow only (no layout shift).
- **Stat**: big tabular number (Gabarito 28-32px) + small label; never a chart nobody asked for.
- **Class card**: kit-coloured top edge, name, code ticket, joined / lessons on / finished this week, progress bar.
- **Buttons**: one solid primary per area; others outline or text links. 44px minimum touch target.
- **Curie widget**: a round launcher bottom-right (56px), opens a 380×560 card anchored bottom-right; never full screen
  on desktop; full-width sheet on phones. z-index scale: page 0, sticky header 30, widget 60, dialogs 70.

## Checks before shipping
Both themes; 390 / 768 / 1366 / 1440; axe WCAG 2.2 AA; every button and link goes where its label says
(`scripts/audit/teacher-buttons.mjs`); `prefers-reduced-motion` respected.
