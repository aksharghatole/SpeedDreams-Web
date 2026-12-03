"""Stage verified build outputs for private localhost browser testing only."""
import json, shutil, sys
from pathlib import Path
port, data, report, dest, harness, fflate = map(Path, sys.argv[1:])
dest.mkdir(parents=True, exist_ok=False)
(dest / "packs").mkdir()
r=json.loads(report.read_text())
for name in ("speeddreams.js", "speeddreams.wasm"):
    shutil.copy2(port / name, dest / name)
for item in r["packs"].values():
    shutil.copy2(data / item["file"], dest / "packs" / item["file"])
shutil.copy2(report, dest / "report.json")
shutil.copy2(harness / "index.html", dest / "index.html")
shutil.copy2(harness / "boot.mjs", dest / "boot.mjs")
shutil.copy2(fflate, dest / "fflate.mjs")
