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
- Every recipe needs `zalozky` (home page tabs, one or more), taken from `assets/zalozky.json`.
- The user's own photos are sent to Claude. Add each with `python tools/add_photo.py <id> <file>`, which resizes it, removes metadata such as GPS location, and appends it to `fotky`. The first one is the preview on the home page. Look at the photo first: the site is public, so ask before publishing one that shows people or documents.
- Generated illustrations go in `obrazok` (the page labels them as AI); own photos take precedence.
- A recipe that uses another recipe (e.g. caramel) keeps its own ingredients, and the step links it as `[karamelom](recept:karamel)`. The link shows as plain text until that recipe exists, so when adding a recipe, check whether others use it and use the id they already point to.

Optional fields: `popis`, `casPripravy`, `casVarenia` (minutes), `narocnost`, `jednotkaPorcii` (label such as "Kusy:"), `tipy`, `zdroj`, `fotky`, `obrazok`, `pridane`.

## Local preview

`python -m http.server 8000`, then open http://localhost:8000
