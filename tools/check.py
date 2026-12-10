"""Skontroluje recepty pred nahratím: python tools/check.py"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RECIPES = ROOT / "recipes"
REQUIRED = ("id", "nazov", "kategoria", "stitky", "porcie", "ingrediencie", "postup")


def check():
    errors = []
    index = json.loads((RECIPES / "index.json").read_text(encoding="utf-8"))
    files = {p.stem for p in RECIPES.glob("*.json")} - {"index"}

    errors += [f"index.json: chýba súbor pre '{i}'" for i in index if i not in files]
    errors += [f"{f}.json nie je v index.json" for f in sorted(files - set(index))]
    if len(index) != len(set(index)):
        errors.append("index.json obsahuje duplicity")

    tabs = json.loads((ROOT / "assets" / "zalozky.json").read_text(encoding="utf-8"))
    for name in sorted(files):
        try:
            r = json.loads((RECIPES / f"{name}.json").read_text(encoding="utf-8"))
        except ValueError as e:
            errors.append(f"{name}.json: neplatný JSON ({e})")
            continue
        errors += [f"{name}.json: chýba '{k}'" for k in REQUIRED if not r.get(k)]
        if not isinstance(r.get("zalozky"), list):
            errors.append(f"{name}.json: chýba zoznam 'zalozky' (môže byť prázdny)")
        errors += [f"{name}.json: neznáma záložka '{z}'" for z in r.get("zalozky", []) if z not in tabs]
        if r.get("id") != name:
            errors.append(f"{name}.json: 'id' sa nezhoduje s názvom súboru")
        for path in r.get("fotky", []) + ([r["obrazok"]] if r.get("obrazok") else []):
            if not (ROOT / path).is_file():
                errors.append(f"{name}.json: obrázok {path} neexistuje")
        for group in r.get("ingrediencie", []):
            for item in group.get("polozky", []):
                if not item.get("nazov"):
                    errors.append(f"{name}.json: ingrediencia bez názvu")
                for key in ("mnozstvo", "mnozstvoDo"):
                    if key in item and not isinstance(item[key], (int, float)):
                        errors.append(f"{name}.json: '{key}' musí byť číslo")
    for group in json.loads((ROOT / "assets" / "verzie.json").read_text(encoding="utf-8")):
        errors += [f"verzie.json: neznámy recept '{i}'" for i in group["verzie"] + [group["odporucany"]] if i not in files]
    return errors, len(files)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    problems, count = check()
    print("\n".join(problems) if problems else f"OK, receptov: {count}")
    sys.exit(1 if problems else 0)
