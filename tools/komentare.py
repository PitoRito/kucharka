"""Vypíše komentáre zo stránky; `--hotovo <id>` označí komentár za vybavený."""
import base64
import json
import os
import subprocess
import sys
import time
from pathlib import Path

API = "repos/PitoRito/kucharka-data/contents/udaje.json"
ENV = {**os.environ, "GH_CONFIG_DIR": str(Path.home() / ".config" / "gh-personal")}


def gh(*args, body=None):
    result = subprocess.run(["gh", "api", *args], input=body, env=ENV, capture_output=True, encoding="utf-8")
    if result.returncode:
        sys.exit(result.stderr.strip())
    return json.loads(result.stdout)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    file = gh(API)
    data = json.loads(base64.b64decode(file["content"]).decode("utf-8"))
    mine = data.get("moje", {})
    if sys.argv[1:2] == ["--hotovo"]:
        entry = mine[sys.argv[2]]
        entry["komentar"] = ""
        entry.setdefault("_t", {})["komentar"] = int(time.time() * 1000)
        content = base64.b64encode((json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8")).decode()
        gh("-X", "PUT", API, "--input", "-",
           body=json.dumps({"message": "Komentár vybavený", "content": content, "sha": file["sha"]}))
        print("vybavené:", sys.argv[2])
        return
    comments = {i: e["komentar"].strip() for i, e in mine.items() if e.get("komentar", "").strip()}
    print("\n".join(f"{i}: {c}" for i, c in comments.items()) or "Žiadne komentáre.")


if __name__ == "__main__":
    main()
