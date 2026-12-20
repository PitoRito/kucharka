"""Žiadosti o recepty zo stránky (odkaz alebo fotky).

  python tools/fronta.py                  vypíše čakajúce žiadosti
  python tools/fronta.py --stiahni <dir>  stiahne fotky do prázdneho priečinka <dir> a vypíše cesty
  python tools/fronta.py --hotovo <id>    vymaže žiadosť aj jej fotky
"""
import base64
import json
import os
import subprocess
import sys
from pathlib import Path

REPO = "repos/PitoRito/kucharka-data/contents/"
ENV = {**os.environ, "GH_CONFIG_DIR": str(Path.home() / ".config" / "gh-personal")}


def gh(*args, body=None):
    result = subprocess.run(["gh", "api", *args], input=body, env=ENV, capture_output=True, encoding="utf-8")
    if result.returncode:
        sys.exit(result.stderr.strip())
    return json.loads(result.stdout)


def load():
    try:
        file = gh(REPO + "fronta.json")
    except SystemExit as error:
        if "404" in str(error):
            return [], None
        raise
    return json.loads(base64.b64decode(file["content"]).decode("utf-8")), file["sha"]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    items, sha = load()
    args = sys.argv[1:]
    if args[:1] == ["--hotovo"]:
        item = next(i for i in items if i["id"] == args[1])
        for path in item.get("fotky", []):
            try:
                f = gh(REPO + path)
                gh("-X", "DELETE", REPO + path, "--input", "-", body=json.dumps({"message": "Fotka spracovaná", "sha": f["sha"]}))
            except SystemExit:
                pass
        rest = [i for i in items if i["id"] != args[1]]
        content = base64.b64encode((json.dumps(rest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")).decode()
        gh("-X", "PUT", REPO + "fronta.json", "--input", "-", body=json.dumps({"message": "Žiadosť vybavená", "content": content, "sha": sha}))
        print("vybavené:", args[1])
        return
    folder = Path(args[1]) if args[:1] == ["--stiahni"] else None
    for item in items:
        print(f"{item['id']}: {item.get('url') or 'fotky'}" + (f" | poznámka: {item['poznamka']}" if item.get("poznamka") else ""))
        for path in item.get("fotky", []):
            if folder:
                folder.mkdir(parents=True, exist_ok=True)
                target = folder / Path(path).name
                target.write_bytes(base64.b64decode(gh(REPO + path)["content"]))
                print("   ", target)
            else:
                print("   ", path)
    if not items:
        print("Žiadne čakajúce žiadosti.")


if __name__ == "__main__":
    main()
