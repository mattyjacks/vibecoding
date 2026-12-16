# EVENT-MODE — spin up a page for someone in 5 minutes, live

You meet someone. You make them a page on the spot. They watch it happen.
That is the whole trick. Everything below fits in 5 minutes.

## The 5-minute breakdown

| Minute | Step | What you do |
|--------|------|-------------|
| 0–1 | ASK | Name, business, one thing they wish customers knew. Listen for 3 idea seeds. |
| 1–3 | GENERATE | Run one command (below). Page + gallery entry appear. |
| 3–4 | TWEAK | Open `js/site-config.js`, change a color or the hero line, save, refresh. |
| 4–5 | SHOW & SHARE | Open their page, hand them the phone/laptop, email them the link. |

## Before the event (do once, at home)

1. Open a terminal **in the `ai1/` folder**.
2. Start a local server so the gallery works (browsers block `file://` gallery loading):
   - `python -m http.server 8000`, **or**
   - `npx serve .`, **or** any static server.
3. Open `http://localhost:8000/` and confirm the homepage loads.
4. Keep this terminal + a browser tab open. Bring a hotspot as backup.

## At the event (the exact steps)

**1 min — Ask.** Get: their name, their business, and 3 quick ideas
(even rough ones — "morning buns", "preorders", "classes" is enough).

**2 min — Generate.** In the `ai1/` terminal, run ONE of:

```powershell
# For a person (most common)
.\make-page.ps1 -Name "Ada" -Business "Ada Bakery" -Idea1 "Sell morning buns online" -Idea2 "Local preorder form" -Idea3 "Weekend baking classes"

# For a business
.\make-page.ps1 -Template business -Business "Valley Café" -Owner "Sam" -Idea1 "Loyalty cards" -Idea2 "Open-mic nights" -Idea3 "Bean subscriptions"

# For the event itself
.\make-page.ps1 -Template event -Event "Nashua Maker Night" -Venue "Nashua Library" -Idea1 "Demo tables" -Idea2 "Lightning talks" -Idea3 "Sticker wall"
```

No args? Just run `.\make-page.ps1` (or double-click `make-page.bat`) and answer the prompts.
Omitted ideas get sensible defaults — never blank.

The script prints the file path + local URL, e.g.:

```text
Done! Page created:
  File: C:\GitHub5\vibecoding\ai1\people\ada.html
  Local URL (with e.g. 'python -m http.server' in ai1): http://localhost:8000/people/ada.html
  Gallery: people/index.html lists it automatically.
```

**1 min — Tweak (optional but impressive).** Open `js/site-config.js` —
the ONE file you edit. Change `colors.pink`, `hero.title`, whatever fits
their vibe. Save, refresh their page. It updates live because generated
pages read from it.

**1 min — Show & share.** Open `people/<their-name>.html`, hand it over.
Hit the **"Claim this page"** button together — it opens an email to
ai@givegigs.com (Valley's AI concierge inbox, the front door of GiveGigs
Agent Mail) with the subject pre-filled. Also show them
`people/index.html`: their card is already in the gallery.

## Commands cheat-sheet

| Goal | Command |
|------|---------|
| Person page, no prompts | `.\make-page.ps1 -Name "..." -Business "..." -Idea1 "..." -Idea2 "..." -Idea3 "..."` |
| Interactive (answer prompts) | `.\make-page.ps1` or double-click `make-page.bat` |
| Business / event variant | Add `-Template business` or `-Template event` (see examples above) |
| Preview gallery | `http://localhost:8000/people/index.html` |
| Change look site-wide | Edit `js/site-config.js`, save, refresh |

## Troubleshooting

- **Script won't run / execution policy error:** run
  `powershell -ExecutionPolicy Bypass -File .\make-page.ps1 ...`
  (the `.bat` wrapper already does this).
- **Gallery says "Could not load people.json":** you're on `file://`.
  Serve over HTTP (see "Before the event") — single pages work fine on `file://`.
- **Wrong name spelling:** delete `people/<slug>.html`, remove its line from
  `people/people.json`, re-run. Or just re-run — same name overwrites the page
  and keeps one gallery entry.
- **Odd characters in a name:** the script slugifies automatically
  ("Mary O'Brien" → `mary-o-brien.html`).
- **No internet at the venue:** everything is local — no CDNs, no fetch
  except the gallery manifest. It all works offline over localhost.
- **Deploy later:** upload `ai1/` contents to the static host as usual;
  generated `people/*.html` + `people.json` ride along. Nothing to rebuild.
