"""Update one unpacked Roxtra folder from a published GitHub release. Requires gh."""
import hashlib
import io
import json
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time
import zipfile


def version(value):
    if not re.fullmatch(r"(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2,3}", value, re.ASCII):
        raise ValueError("Expected a numeric Roxtra version")
    parts = tuple(map(int, value.split(".")))
    if max(parts) > 65535 or not any(parts):
        raise ValueError("Invalid extension version")
    return parts + (0,) * (4 - len(parts))


def github(endpoint, *args):
    return subprocess.check_output([
        "gh", "api", "--hostname", "github.com", "repos/ToneFloor/roxtra/releases/" + endpoint, *args
    ], timeout=60)


def manifest(folder):
    data = json.loads((folder / "manifest.json").read_bytes())
    if (data.get("name") != "Roxtra" or data.get("manifest_version") != 3
            or data.get("background", {}).get("service_worker") != "background.js"
            or "key" in data or not (folder / "background.js").is_file()):
        raise ValueError("Expected an unpacked Roxtra Chromium extension")
    return data


def check_files(folder, data):
    files = {p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file()}
    required = {data["action"]["default_popup"], data["options_ui"]["page"], *data["icons"].values()}
    for group in data["content_scripts"]:
        required.update(group.get("js", []), group.get("css", []))
    for group in data.get("web_accessible_resources", []):
        required.update(group["resources"])
    for rule in data.get("declarative_net_request", {}).get("rule_resources", []):
        required.add(rule["path"])
    if not required <= files:
        raise ValueError("Release is missing extension files")


def unpack(data, dest):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        if len(archive.infolist()) > 5000 or sum(f.file_size for f in archive.infolist()) > 64 * 1024**2:
            raise ValueError("Oversized extension")
        for entry in archive.infolist():
            name = entry.orig_filename.removesuffix("/")
            parts = name.split("/")
            if (any(not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", p) or p.endswith(".")
                    or re.fullmatch(r"(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?", p, re.I) for p in parts)
                    or stat.S_ISLNK(entry.external_attr >> 16)):
                raise ValueError("Unsafe path in release")
            if not entry.is_dir():
                path = dest.joinpath(*parts)
                path.parent.mkdir(parents=True, exist_ok=True)
                with path.open("xb") as out:
                    out.write(archive.read(entry))


def move(here, there):
    """Rename with patience: a virus scanner may hold a new file for a moment."""
    for seconds in (1, 2, 4, 0):
        try:
            return here.rename(there)
        except OSError:
            if not seconds:
                raise
            time.sleep(seconds)


def activate(folder, staged, old, state):
    if manifest(folder) != old:
        raise ValueError("Installed version changed")
    pending = state / "pending"
    backup = state / f"backup-{old['version']}-{time.time_ns()}"
    move(folder, pending)
    try:
        move(staged, folder)
    except OSError:
        move(pending, folder)
        raise
    move(pending, backup)
    return backup


def update(folder):
    state = folder.with_name(folder.name + ".roxtra-updates")
    if any(p.is_symlink() or p.resolve() != p.absolute() for p in (folder, state)):
        raise ValueError("Point directly at the installed folder")
    # Recover even offline if the process stopped between the two renames.
    pending = state / "pending"
    if pending.exists():
        manifest(pending)
        if not folder.exists():
            move(pending, folder)
            print("Restored Roxtra after an interrupted update.")
            return
        pending.rename(state / f"backup-{time.time_ns()}")
    old = manifest(folder)
    installed = version(old["version"])
    state.mkdir(exist_ok=True)
    for left in state.glob("tmp*"):  # from a run that was stopped halfway
        if time.time() - left.stat().st_mtime > 86400:
            shutil.rmtree(left, ignore_errors=True)
    release = json.loads(github("latest"))
    if release["draft"] or release["prerelease"]:
        return
    tag = release["tag_name"].removeprefix("v")
    if version(tag) <= installed:
        return
    names = {f"roxtra-chrome-{tag}.zip", "roxtra-chrome.zip"}
    assets = [a for a in release["assets"] if a["name"] in names and a["state"] == "uploaded"]
    if len(assets) != 1 or not 0 < assets[0]["size"] <= 32 * 1024**2:
        raise ValueError("Expected one Roxtra Chromium ZIP")
    asset = assets[0]
    digest = asset.get("digest") or ""
    if not re.fullmatch("sha256:[a-f0-9]{64}", digest):
        raise ValueError("GitHub did not supply a SHA-256 digest")
    rejected = state / "rejected"
    if rejected.exists() and rejected.read_text() == digest:
        return
    data = github(f"assets/{int(asset['id'])}", "-H", "Accept: application/octet-stream")
    if len(data) != asset["size"] or digest != "sha256:" + hashlib.sha256(data).hexdigest():
        raise ValueError("Release does not match GitHub's SHA-256 digest")

    # Both renames stay on the same volume. Never remove the installed folder or its backup.
    with tempfile.TemporaryDirectory(dir=state) as tmp:
        staged = Path(tmp) / "chrome"
        try:
            unpack(data, staged)
            new = manifest(staged)
            if new["version"] != tag:
                raise ValueError("Release tag and extension version disagree")
            check_files(staged, new)
            for key in ("permissions", "host_permissions", "optional_permissions", "optional_host_permissions"):
                if set(new.get(key, [])) - set(old.get(key, [])):
                    raise ValueError("New permissions need manual review")
        except (ValueError, KeyError, zipfile.BadZipFile):
            # Only cache a rejection after verifying the download. A replacement ZIP retries.
            rejected.write_text(digest)
            raise
        # Pages of the running version fetch parts of it until ROXTRA restarts, which can take days: they find them beside the new ones.
        # shortcut: three versions back, more when somebody gets four releases without a restart.
        parts = [p for p in folder.iterdir() if p.is_dir() and re.fullmatch(r"f[0-9.]*", p.name) and not (staged / p.name).exists()]
        for p in sorted(parts, key=lambda p: [int(n) for n in p.name[1:].split(".") if n])[-3:]:
            shutil.copytree(p, staged / p.name)
        backup = activate(folder, staged, old, state)
    print(f"Installed Roxtra {tag}. Previous version saved in {backup}.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python update.py <unpacked Roxtra folder>")
    update(Path(sys.argv[1]).absolute())
