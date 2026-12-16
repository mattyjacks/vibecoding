# MattyJacks Demo — valley-showcase-dec16

Built Dec 16, 2026 (Matthew directive). A fully functional MattyJacks LLC demo site.
For **MattyJacks / GiveGigs**. DIE TRYING.

**Run:** double-click any page (works from `file://`, zero network calls).
Classic scripts with `defer` throughout — no ES modules, no CDN, no backend.

## Pages (9, shared nav + footer on every page)

| File | Contents |
| ---- | -------- |
| `index.html` | Hero, services overview, stats, workflow, CTA |
| `services.html` | Remote staffing, websites/AI/software, lead gen, merchant services, AI consulting, free AI Visibility Audit |
| `givegigs.html` | GiveGigs + GiveGigs Games, zero-fee hiring, free relationships paid computation |
| `game.html` | Neon reaction game, full page |
| `prompts.html` | Prompt-engineering technique cards, full page |
| `about.html` | MattyJacks LLC, Matthew Jackson, Valley Net AI concierge (AI disclosure), DIE TRYING |
| `contact.html` | Contact form: front-end validation, composes mailto to matt@mattyjacks.com, no backend |
| `privacy.html` | Privacy Policy per New Hampshire law (RSA 358-A, RSA 359-C:20, SB255/RSA 507-H eff. Jan 1 2025). Template, not legal advice |
| `terms.html` | Terms of Use, NH governing law + venue |

Every footer: Made by MattyJacks LLC + Questions? Email matt@mattyjacks.com + Privacy + Terms links + dynamic-year copyright.

## CSS (14 files in `css/`)

variables, reset, base, layout, nav, hero, buttons, cards, game, forms,
footer, animations, responsive, print. (`style.css` is a legacy shim pointer.)

## JS (11 classic scripts in `js/`)

main (starfield), nav (toggle/active/smooth anchors), counters,
game (30s reaction game), cards (6 flip cards), workflow (diagram),
forms (validation + mailto compose), theme (localStorage light/dark),
scroll (reveal + back-to-top), footer-year, accessibility (Escape closes cards).

## Constraints honored

- All work inside `valley-showcase-dec16/`, nothing outside touched.
- Self-contained: local CSS + JS only, zero external requests.
- Contact: matt@mattyjacks.com everywhere a question is invited.
