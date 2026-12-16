# ai.mattyjacks.com — Valley's AI Playground

Full AI-made static site by MattyJacks LLC. Directed Dec 16, 2026 by Matthew Jackson; Valley Net (Matthew's AI concierge) ran the creative side. Pink-and-blue neon galaxy, GiveGigs gold accents, DIE TRYING energy. AI disclosure: content is AI-assisted and human-reviewed.

## What this site is (60 seconds)

- **Homepage** answers three things: wow in 5 seconds (animated galaxy hero), play in 30 (6 live demos), and the business in 60 (AI consulting, remote staffing $900–$2,000/mo, free AI Visibility Audit).
- **Demos:** prompt builder, workflow visualizer, theme playground, reaction sprint, typing sprint, memory match — all classic JS, zero network calls, file:// safe.
- **Workflow page** tells the true story: Matthew → Valley → Tailscale SSH → Muse Code Spark (v1.3 contributor mode) → this site.

## Easy-modify (event mode — read this first)

- **Change the look / words site-wide:** edit ONE file — `js/site-config.js` (site name, owner, email, colors, nav links, hero text, services, socials). Save, refresh. Generated pages read from it automatically.
- **Front door: ai@givegigs.com** — Valley's AI concierge inbox (GiveGigs Agent Mail). See `ai-concierge.html`. Mailbox live; SES receiving to S3 proven Dec 16, 2026; ingestion/compose being finished, so humans answer every note for now. No instant bot replies claimed.
- **Make a page for someone (5 min):** see [EVENT-MODE.md](EVENT-MODE.md). One command:
  `.\make-page.ps1 -Name "Ada" -Business "Ada Bakery" -Idea1 "..." -Idea2 "..." -Idea3 "..."`
  (or double-click `make-page.bat` and answer the prompts). Output lands in `people/<slug>.html` and appears in the `people/index.html` gallery via `people/people.json`.
- **Templates:** `templates/person-page.html`, `templates/business-page.html`, `templates/event-page.html` — copy-paste pages with clearly marked `{{PLACEHOLDERS}}`. Don't edit them directly; the script fills them in.
- **Homepage event section** (`index.html#event`) links the people gallery + all three template skeletons, so visitors find event mode without reading docs.

## Run locally (no build, no dependencies)

Open `index.html` in a browser, or serve the folder with any static server:

- `index.html` — galaxy hero, stats, services, demos index, GiveGigs + Games, event mode, FAQ, testimonials
- `demos.html` — all 6 interactive demos inline; `game.html` — full arcade page
- `prompts.html` (8 copy-button techniques), `workflow.html` (true story + receipts), `services.html`, `about.html`, `contact.html` (validated mailto form), `ai-concierge.html` (GiveGigs Agent Mail pitch), `privacy.html`, `terms.html`, `404.html`, `people/index.html`
- `css/` — 17 stylesheets (variables, reset, base, layout, nav, hero, buttons, cards, game, forms, footer, animations, **galaxy, demos, faq**, responsive, print)
- `js/` — 21 classic scripts (main, nav, counters, game, cards, workflow, forms, theme, scroll, footer-year, accessibility, site-config, **galaxy, typing, prompt-builder, theme-playground, speed, memory, reveal, faq, copy**)

Works from `file://` and any static host. Relative paths only. No CDNs, no fetch, no build step.

## Deploy (Matthew approves hosting separately)

Static hosting only. Upload the contents of `ai1/` to the host serving `ai.mattyjacks.com`.

- Custom domain: `ai.mattyjacks.com`
- DNS CNAME note: point a `CNAME` for `ai` at the static host's hostname (do NOT change DNS or deploy here — Matthew approves hosting separately).
- Verify after deploy: homepage hero animates, a demo runs, game best-time persists, contact form opens `mailto:ai@givegigs.com`, `ai-concierge.html` loads with working mailto CTAs.

## Contacts / legal

- Valley (AI concierge inbox, front door): ai@givegigs.com (in every page footer + nav page `ai-concierge.html`); Matthew: matt@mattyjacks.com
- Privacy/terms are demo templates, not legal advice. They reference NH RSA 358-A, RSA 359-C:20, RSA 507-H and NH governing law.
- Placeholder policy: client counts and testimonial quotes are clearly marked `placeholder` until real ones land. Code, demos, and workflow claims are real and readable in-file.

Autopush test Dec 16, 2026 5:02pm ET - Valley.
