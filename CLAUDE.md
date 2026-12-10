# Kucharka

Static recipe site for GitHub Pages. No build step, no dependencies.
Site content (menus, tags, recipes) is in Slovak.

## Adding a recipe

1. Create `recipes/<id>.json` (id: lowercase, no diacritics, words joined by `-`). Copy the shape of an existing recipe.
2. Add the id to `recipes/index.json`.
3. Run `python tools/check.py`.

Rules:
- Translate to Slovak. Convert cups, ounces and °F to g, ml and °C.
- Write the steps in your own words and put the original in `zdroj` (`nazov`, `url`). The site is reachable by anyone with the link, so don't copy text or photos from other sites.
- Leave out personal details found in the notes (full names, addresses, phone numbers).
- If an amount or step in the notes is unreadable or missing, ask; don't invent it.
- `mnozstvo` is a number (`mnozstvoDo` for ranges). Omit both for "to taste".
- Name the same ingredient the same way everywhere, so the shopping list can add it up.
- Reuse existing `stitky` and `kategoria` values before creating new ones.
- Photos go in `images/`, resized to about 1200 px wide; set `"foto": "images/<id>.jpg"`.

Optional fields: `popis`, `casPripravy`, `casVarenia` (minutes), `narocnost`, `jednotkaPorcii` (label such as "Kusy:"), `tipy`, `zdroj`, `foto`, `pridane`.

## Local preview

`python -m http.server 8000`, then open http://localhost:8000
