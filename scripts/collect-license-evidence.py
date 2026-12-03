"""Produce review evidence, never a declaration that a build is redistributable."""
import hashlib, json, re, subprocess, sys
from pathlib import Path

inventory, output = map(Path, sys.argv[1:3])
roots = {Path(x).name: Path(x).resolve() for x in sys.argv[3:]}
data = json.loads(inventory.read_text())
output.mkdir(parents=True, exist_ok=False)
rows = []
for index, entry in enumerate(data["checkouts"]):
    if "error" in entry:
        rows.append({"checkout": entry.get("checkout"), "status": "inventory-error", "error": entry["error"]})
        continue
    root = roots[entry["root"]]
    checkout = (root / entry["checkout"]).resolve()
    if not checkout.is_relative_to(root):
        raise ValueError("Checkout escaped inventory root")
    dst = output / ("checkout-%03d" % index)
    dst.mkdir()
    notices = []
    for item in entry["notices"]:
        rel = Path(item["path"])
        path = checkout / rel
        if rel.is_absolute() or not path.resolve().is_relative_to(checkout) or path.is_symlink():
            raise ValueError("Unsafe notice path")
        # Retain license/copyright/notice texts, and asset-folder readmes,
        # without copying binaries or ordinary project documentation.
        if not re.search(r"(^|/)(copying|licen[cs]e|copyright|notice|authors|credits)([._-]|$)", str(rel), re.I) and not re.search(r"(assets|cars|tracks|data|music|fonts)/.*readme", str(rel), re.I) and not (entry["root"] == "sd-build" and entry["checkout"].startswith("assets/") and re.search(r"(^|/)readme([._-]|$)", str(rel), re.I)):
            continue
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != item["sha256"]:
            raise ValueError("Notice changed since inventory: " + str(rel))
        if len(raw) > 2_000_000 or b"\x00" in raw:
            notices.append({"path":str(rel),"status":"manual-binary-or-large-review"})
            continue
        try:
            txt = raw.decode("utf-8")
        except UnicodeDecodeError:
            notices.append({"path":str(rel),"status":"manual-encoding-review"})
            continue
        target = dst / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
        hits = sorted(set(m.group(0) for m in re.finditer(r"Free Art License|Licence Art Libre|Creative Commons|GPL(?:-?[23](?:\.0)?)?|LGPL|BSD|MIT License|Apache License|SIL Open Font License|all rights reserved|non-commercial|noncommercial|no derivatives|not permitted", txt, re.I)))
        notices.append({"path":str(rel),"sha256":item["sha256"],"candidate_terms":hits,"status":"requires-review"})
    # Capture tracked build modifications for corresponding-source planning.
    patch = subprocess.check_output(["git","-C",str(checkout),"diff","--binary","HEAD"],stderr=subprocess.DEVNULL)
    (dst/"local-changes.patch").write_bytes(patch)
    row = {"root":entry["root"],"checkout":entry["checkout"],"origin":entry["origin"],"revision":entry["revision"],"evidence_directory":dst.name,"notices":notices,"patch_sha256":hashlib.sha256(patch).hexdigest(),"status":"requires-review"}
    rows.append(row)
    print(f'{entry["root"]}/{entry["checkout"]}: {entry["revision"]} | notices={len(notices)} | possible terms={sorted(set(t for n in notices for t in n.get("candidate_terms",[])))}')
(output/"review.json").write_text(json.dumps({"status":"not-cleared-for-distribution","checkouts":rows},indent=2))
print("Collected license review evidence; no automatic approval or publication.")
