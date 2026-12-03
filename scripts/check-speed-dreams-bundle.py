"""Structural candidate check only: not a gameplay test or a license audit."""
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path, PurePosixPath

def require(condition, message):
    if not condition:
        raise ValueError(message)

def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def check(port, data):
    files = {}
    for name in ("speeddreams.js", "speeddreams.wasm", "packs.json"):
        p = port / name
        require(p.is_file() and p.stat().st_size > 0, f"Missing or empty: {name}")
        files[name] = {"bytes": p.stat().st_size, "sha256": digest(p)}
    with (port / "speeddreams.wasm").open("rb") as stream:
        require(stream.read(8) == b"\0asm\x01\0\0\0", "Invalid WebAssembly header")
    manifest = json.loads((port / "packs.json").read_text())
    require(isinstance(manifest, dict) and manifest, "Invalid pack manifest")
    require(any(k.startswith("car-") for k in manifest), "No car packs")
    require(any(k.startswith("track-") for k in manifest), "No track packs")
    packs = {}
    for archive in sorted(data.glob("*.zip")):
        match = re.fullmatch(r"(.+)-([0-9a-f]{12})\.zip", archive.name)
        require(match is not None, f"Unexpected pack filename: {archive.name}")
        key, checksum = match.groups()
        sha = digest(archive)
        require(sha.startswith(checksum), f"Pack hash mismatch: {archive.name}")
        require(key not in packs, f"Duplicate pack: {key}")
        with zipfile.ZipFile(archive) as z:
            names = z.namelist()
            require(bool(names), f"Empty archive: {archive.name}")
            require(len(names) == len(set(names)), f"Duplicate archive members: {archive.name}")
            for name in names:
                p = PurePosixPath(name)
                require(not p.is_absolute() and ".." not in p.parts and "\\" not in name, f"Unsafe member: {name}")
            require(z.testzip() is None, f"CRC failure: {archive.name}")
        packs[key] = {"file": archive.name, "bytes": archive.stat().st_size, "sha256": sha, "members": len(names)}
    require(set(packs) == set(manifest) | {"start", "music"}, "Pack/manifest mismatch")
    return {"status": "structural-check-only", "files": files, "packs": packs, "total_bytes": sum(v["bytes"] for v in files.values()) + sum(v["bytes"] for v in packs.values())}

if __name__ == "__main__":
    print(json.dumps(check(Path(sys.argv[1]), Path(sys.argv[2])), indent=2, sort_keys=True))
