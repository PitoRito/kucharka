"""Pridá vlastnú fotku k receptu: python tools/add_photo.py <id> <súbor>"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent


def add(recipe_id, source):
    path = ROOT / "recipes" / f"{recipe_id}.json"
    recipe = json.loads(path.read_text(encoding="utf-8"))
    photos = recipe.setdefault("fotky", [])
    number = 1
    while (ROOT / "images" / f"{recipe_id}-{number}.jpg").exists():
        number += 1
    target = f"images/{recipe_id}-{number}.jpg"
    with Image.open(source) as original:
        # Otočí podľa fotoaparátu; nové uloženie neprenesie EXIF (napr. polohu).
        image = ImageOps.exif_transpose(original).convert("RGB")
    image.thumbnail((1200, 1200))
    image.info.clear()
    image.save(ROOT / target, quality=85)
    photos.append(target)
    path.write_text(json.dumps(recipe, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return target


if __name__ == "__main__":
    print(add(sys.argv[1], sys.argv[2]))
