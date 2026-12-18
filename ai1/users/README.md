# users/ — scalable people directory

One folder per person. One folder per portfolio type under each person.

## Structure convention

```text
users/
  index.html                  ← directory, lists every slug in users.json
  users.json                  ← registry (source of truth for who exists)
  README.md                   ← this file
  <slug>/
    index.html                ← person hub (bio + portfolio cards)
    assets/                   ← portraits, artwork, resumes for THIS person
      kevin-muiruri-art-resume.pdf
      kevin-muiruri-programming-resume.pdf
      artwork-01.jpg          ← numbered in display order
    portfolios/
      <type>/index.html       ← e.g. art/, programming/
```

- URL slugs: lowercase, hyphenated (`kevin-muiruri`). Never rename a slug
  once published — links and the sitemap depend on it.
- Portfolio folders use the bare type name (`art`, `programming`, …).
- Registry paths are relative to `users/` (e.g. `kevin-muiruri/portfolios/art/`).
- Statuses: `live`, `placeholder-awaiting-files`, `awaiting-files`, `coming-soon`.

## How to add a user

1. Copy `kevin-muiruri/` to `<new-slug>/`, rewrite bio + links.
2. Keep placeholder frames honest (see below) until real files arrive.
3. Put their files in `<new-slug>/assets/`; link resumes relatively.
4. Append one entry to `users.json` (same shape as `kevin-muiruri`).
5. Add a card to `users/index.html` pointing at `<new-slug>/index.html`.
6. Add `/users/<new-slug>/` (+ portfolio URLs) to `ai1/sitemap.xml`.

## How to add a portfolio type

1. Create `<slug>/portfolios/<type>/index.html` from the art page.
2. Add the `{type, title, path, status}` entry to that user's `portfolios`
   array in `users.json`.
3. Flip the hub card from "coming soon" to a live link.

## Placeholder policy (strict)

- Placeholder frames MUST say what they are: "Artwork placeholder NN",
  "Title TBC", "Medium TBC · Year TBC — awaiting <Name>'s file."
- NEVER invent titles, prices, clients, testimonials, or exhibition history.
- Resume cards stay disabled (`aria-disabled="true"`, no href) until the
  real PDF exists in `assets/`.
- Programming cards stay link-free until the portfolio page exists.

## Asset naming

- Personal files live ONLY in `users/<slug>/assets/` — never in shared folders.
- Resumes: `<slug>-<type>-resume.pdf` (e.g. `kevin-muiruri-art-resume.pdf`).
- Artwork: `artwork-NN.<ext>` in display order, originals untouched.
- Portraits: `<slug>-portrait.<ext>`.
