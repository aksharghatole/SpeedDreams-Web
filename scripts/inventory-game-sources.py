"""Collect exact checkout revisions and notice paths for review, not automatic clearance."""
import json, os, subprocess, sys, re, hashlib
from pathlib import Path
out=Path(sys.argv[1]); roots=[Path(x) for x in sys.argv[2:]]
records=[]
for root in roots:
    for directory, dirs, files in os.walk(root):
        p=Path(directory)
        if ".git" in dirs or ".git" in files:
            try:
                git=lambda *args:subprocess.check_output(["git","-C",str(p),*args],text=True,stderr=subprocess.DEVNULL).strip()
                rev=git("rev-parse","HEAD")
                origin=git("remote","get-url","origin")
                changes=git("diff","--stat","HEAD")
                notices=[]
                for name in git("ls-files").splitlines():
                    f=p/name
                    if re.search(r"(^|/)(copying|licen[cs]e|copyright|notice|authors|credits|readme)([._-]|$)",name,re.I) and f.is_file() and not f.is_symlink():
                        notices.append({"path":name,"sha256":hashlib.sha256(f.read_bytes()).hexdigest()})
                records.append({"checkout":str(p.relative_to(root)),"root":root.name,"origin":origin,"revision":rev,"tracked_changes":changes,"notices":notices})
            except (OSError, subprocess.CalledProcessError) as err:
                records.append({"checkout":str(p),"error":str(err)})
        dirs[:]=[d for d in dirs if d not in {".git","node_modules","build","o","CMakeFiles"}]
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(json.dumps({"review_status":"unreviewed","checkouts":records},indent=2))
print("Recorded",len(records),"source checkouts; review required.")
