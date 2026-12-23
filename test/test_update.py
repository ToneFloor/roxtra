"""Exercise the real installer with local ZIPs and no network or browser profile."""
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from scripts import update


class Updates(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.live = Path(tmp.name).resolve() / "chrome"
        self.state = self.live.with_name("chrome.roxtra-updates")
        self.live.mkdir()
        self.old = dict(name="Roxtra", version="0.9.5", manifest_version=3,
                        background={"service_worker": "background.js"}, icons={},
                        action={"default_popup": "popup.html"}, options_ui={"page": "options.html"},
                        content_scripts=[{"js": ["content/core.js"]}])
        (self.live / "manifest.json").write_text(json.dumps(self.old))
        (self.live / "background.js").write_text("old")

    def install(self, *, tag="0.10.0", legacy=False, corrupt=False, extra=None, missing=False, **changes):
        buf = io.BytesIO()
        # Use the same ZIP timestamps when simulating repeated checks of a rejected asset.
        with patch("zipfile.time.time", return_value=1710000000), zipfile.ZipFile(buf, "w") as z:
            z.writestr("manifest.json", json.dumps({**self.old, "version": tag, **changes}))
            for path in ["background.js", "popup.html", "options.html"]:
                z.writestr(path, "new")
            if not missing:
                z.writestr("content/core.js", "new")
            if extra:
                z.writestr(extra, "unsafe")
        data = buf.getvalue()
        name = "roxtra-chrome.zip" if legacy else f"roxtra-chrome-{tag}.zip"
        asset = dict(id=42, state="uploaded", name=name, size=len(data),
                     digest="sha256:" + hashlib.sha256(data).hexdigest())
        release = dict(tag_name="v" + tag, draft=False, prerelease=False, assets=[asset])
        with patch.object(update, "github", side_effect=[json.dumps(release), bytes(len(data)) if corrupt else data]) as api:
            update.update(self.live)
            return api.call_count

    def test_upgrade_and_no_duplicate_or_downgrade(self):
        self.assertEqual(self.install(), 2)
        self.assertEqual(update.manifest(self.live)["version"], "0.10.0")
        self.assertEqual(next(self.state.glob("backup-*/background.js")).read_text(), "old")
        self.assertEqual(self.install(), 1)
        self.assertEqual(self.install(tag="0.9.9"), 1)

    def test_open_pages_find_the_parts_of_the_running_version(self):
        def parts():
            return {p.relative_to(self.live).as_posix(): p.read_text() for p in self.live.glob("f*/*")}

        (self.live / "f").mkdir()
        (self.live / "f/a.js").write_text("0.9.5")
        self.install(extra="f0.10.0/a.js")
        self.assertEqual(parts(), {"f/a.js": "0.9.5", "f0.10.0/a.js": "unsafe"})
        for n in range(11, 14):  # releases that came before ROXTRA restarted: three versions back, or the folder would grow with every release
            self.install(tag=f"0.{n}.0", extra=f"f0.{n}.0/a.js")
        self.assertEqual(sorted(parts()), [f"f0.{n}.0/a.js" for n in range(10, 14)])

    def test_reject_before_replacing_any_files(self):
        for case in [dict(corrupt=True), dict(version="0.9.9"), dict(name="Other"), dict(key="other"),
                     dict(extra="../escape"), dict(extra="C:/escape"), dict(extra="a\\..\\b"),
                     dict(missing=True), dict(host_permissions=["<all_urls>"]), dict(permissions=["tabs"])]:
            with self.subTest(case=case), self.assertRaises(ValueError):
                self.install(**case)
            self.assertEqual(update.manifest(self.live), self.old)
            self.assertEqual(set(self.live.parent.iterdir()), {self.live, self.state})

    def test_rejected_permissions_wait_for_a_replacement(self):
        with self.assertRaises(ValueError):
            self.install(permissions=["tabs"])
        self.assertEqual(self.install(permissions=["tabs"]), 1)
        self.assertEqual(self.install(), 2)

    def test_scanner_holds_the_folder_for_a_moment(self):
        rename, busy = Path.rename, [2]

        def held(source, dest):
            if source == self.live and busy[0]:
                busy[0] -= 1
                raise PermissionError("folder busy")
            return rename(source, dest)

        with patch.object(Path, "rename", held), patch.object(update.time, "sleep"):
            self.install()
        self.assertEqual(update.manifest(self.live)["version"], "0.10.0")

    @patch.object(update.time, "sleep", lambda seconds: None)
    def test_failed_swap_restores_previous_folder(self):
        rename = Path.rename

        def fail_move(source, dest):
            if source.parent not in (self.live.parent, self.state):
                raise PermissionError("folder busy")
            return rename(source, dest)

        with patch.object(Path, "rename", fail_move), self.assertRaises(PermissionError):
            self.install(legacy=True)
        self.assertEqual(update.manifest(self.live), self.old)
        self.assertEqual((self.live / "background.js").read_text(), "old")
        self.assertEqual(self.install(legacy=True), 2)

    def test_resume_after_interruption_before_or_after_swap(self):
        self.state.mkdir()
        self.live.rename(self.state / "pending")
        with patch.object(update, "github", side_effect=AssertionError("offline")):
            update.update(self.live)
        self.assertEqual(update.manifest(self.live), self.old)
        self.install()
        next(self.state.glob("backup-*")).rename(self.state / "pending")
        self.assertEqual(self.install(), 1)
        self.assertEqual(update.manifest(self.live)["version"], "0.10.0")
        self.assertEqual(next(self.state.glob("backup-*/background.js")).read_text(), "old")
