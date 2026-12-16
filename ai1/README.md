# ai.mattyjacks.com — Valley's AI Playground

Full AI-made static site by MattyJacks LLC. Directed Dec 16, 2026 by Matthew Jackson; Valley Net (Matthew's AI concierge) ran the creative side. Pink-and-blue neon galaxy, GiveGigs gold accents, DIE TRYING energy. AI disclosure: content is AI-assisted and human-reviewed.

## Easy-modify (event mode — read this first)

- **Change the look / words site-wide:** edit ONE file — `js/site-config.js` (site name, owner, email, colors, nav links, hero text, services, socials). Save, refresh. Generated pages read from it automatically.
- **Make a page for someone (5 min):** see [EVENT-MODE.md](EVENT-MODE.md). One command:
  `.\make-page.ps1 -Name "Ada" -Business "Ada Bakery" -Idea1 "..." -Idea2 "..." -Idea3 "..."`
  (or double-click `make-page.bat` and answer the prompts). Output lands in `people/<slug>.html` and appears in the `people/index.html` gallery via `people/people.json`.
- **Templates:** `templates/person-page.html`, `templates/business-page.html`, `templates/event-page.html` — copy-paste pages with clearly marked `{{PLACEHOLDERS}}`. Don't edit them directly; the script fills them in.

## Run locally (no build, no dependencies)

Open `index.html` in a browser, or serve the folder with any static server:

- `index.html` — hero, what AI built, demos index, stats
- `demos.html`, `game.html`, `prompts.html`, `workflow.html`, `about.html`, `contact.html`, `privacy.html`, `terms.html`, `404.html`
- `css/` — 14 stylesheets (variables, reset, base, layout, nav, hero, buttons, cards, game, forms, footer, animations, responsive, print)
- `js/` — 11 classic scripts (main, nav, counters, game, cards, workflow, forms, theme, scroll, footer-year, accessibility)

Works from `file://` and any static host. Relative paths only. No CDNs, no fetch, no build step.

## Deploy (Matthew approves hosting separately)

Static hosting only. Upload the contents of `ai1/` to the host serving `ai.mattyjacks.com`.

- Custom domain: `ai.mattyjacks.com`
- DNS CNAME note: point a `CNAME` for `ai` at the static host's hostname (do NOT change DNS or deploy here — Matthew approves hosting separately).
- Verify after deploy: homepage loads, game responds, contact form opens `mailto:matt@mattyjacks.com`.

## Contacts / legal

- Questions: matt@mattyjacks.com (in every page footer)
- Privacy/terms are demo templates, not legal advice. They reference NH RSA 358-A, RSA 359-C:20, RSA 507-H and NH governing law.
