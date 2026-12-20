# Kucharka

Static recipe site for GitHub Pages. No build step, no dependencies.
Site content (menus, tags, recipes) is in Slovak.

## Adding a recipe

1. Create `recipes/<id>.json` (id: lowercase, no diacritics, words joined by `-`). Copy the shape of an existing recipe.
2. Add the id to `recipes/index.json`.
3. Run `python tools/check.py`.

Rules:
- Translate to Slovak; recipes from Czech sources may stay in Czech (the user's choice), but ingredient names are always Slovak so the shopping list adds them up. Convert cups, ounces and °F to g, ml and °C.
- Write the steps in your own words and put the original in `zdroj` (`nazov`, `url`). The site is reachable by anyone with the link, so don't copy text or photos from other sites.
- Leave out personal details found in the notes (full names, addresses, phone numbers).
- If an amount or step in the notes is unreadable or missing, ask; don't invent it.
- `mnozstvo` is a number (`mnozstvoDo` for ranges). Omit both for "to taste".
- Name the same ingredient the same way everywhere, so the shopping list can add it up.
- Reuse existing `stitky` and `kategoria` values before creating new ones.
- The user removed these tags; don't use them again: babičkin recept, citrusy, linecké, makrónky, odpaľované cesto, odporúčané, oslava.
- `zalozky` (home page tabs, from `assets/zalozky.json`) must be a list and may be empty. Every sweet recipe gets the tab "Sladké" and every savoury one "Slané" (drinks get neither); the home page groups the tag filters by these two. Desserts served in a glass get the tag "do pohára". Pizza, cesto, plechový koláč, drobné, krém, poleva and Vianoce are `stitky`, not tabs (the user's choice).
- The user's own photos are sent to Claude. Add each with `python tools/add_photo.py <id> <file>`, which resizes it, removes metadata such as GPS location, and appends it to `fotky`. The first one is the preview on the home page. Look at the photo first: the site is public, so ask before publishing one that shows people or documents.
- Generated illustrations go in `obrazok` (the page labels them as AI); own photos take precedence.
- A recipe that uses another recipe (e.g. caramel) keeps its own ingredients, and the step links it as `[karamelom](recept:karamel)`. The link shows as plain text until that recipe exists, so when adding a recipe, check whether others use it and use the id they already point to.

Optional fields: `popis`, `casPripravy`, `casVarenia` (minutes), `narocnost`, `jednotkaPorcii` (label such as "Kusy:"), `tipy`, `zdroj`, `fotky`, `obrazok`, `pridane`.

## Edits and comments from the site

- The user can edit recipes on the site, which commits to this repo: always `git pull --rebase` before changing anything.
- Tags the user adds with "+ štítok" are personal (stored with the notes); the editor changes the recipe's own public `stitky`.
- Favourites, notes, tried marks, ratings and "Komentár pre Claude" are in the private repo `PitoRito/kucharka-data` (`udaje.json`). Never copy its contents into this public repo yourself. The one exception is by the user's choice and done by the site, not by you: when the owner is logged in, her tried marks, ratings and notes are published to `assets/petra.json` (shown to everyone as "Petra odskúšala", "Komentár od Petry"); favourites and comments for Claude stay private. Visitors keep their own marks only in their browser. Don't edit `petra.json` by hand.
- "spracuj komentáre": run `python tools/komentare.py` to list them; after making a change run `python tools/komentare.py --hotovo <id>`.
- "spracuj recepty": the owner adds a link or photos on the site (`#/fronta`); they wait privately in `fronta.json` in the private repo. Run `python tools/fronta.py` to list them, `--stiahni <empty dir>` to download photos (outside the repo, e.g. the scratchpad; read them, never publish them), then write the recipe following the rules above and run `--hotovo <id>`. Ask before publishing as usual. Pages that refuse access (403): ask the user for the text.
- Same-dish versions are grouped in `assets/verzie.json` (`nazov`, `verzie`, `odporucany`). The recommended recipe has `"odporucanie": true` and says it was compiled by Claude. When adding a recipe for a dish that is already there, add it to the group.

## Local preview

`python -m http.server 8000`, then open http://localhost:8000
