"""A desktop app opened during the switch stops it with an actionable message and no paths."""
import contextlib
import os
from pathlib import Path
import shutil
import sys
import tempfile
import types
import unittest
from unittest import mock

ROOT = Path(tempfile.mkdtemp(prefix="chronos-switch-guard-"))
os.environ.setdefault("APPDATA", str(ROOT / "Roaming"))
os.environ.setdefault("LOCALAPPDATA", str(ROOT / "Local"))
# The worker runs on Windows only. Its process helpers need psutil and Win32 APIs.
sys.modules.setdefault("msvcrt", types.ModuleType("msvcrt"))
helpers = types.ModuleType("windows_processes")
for name in ("check_tunnels", "close_desktop", "cold_database_files", "desktop_processes", "launch",
             "legacy_services", "listeners", "stop_legacy", "wait_for_backend", "wait_for_services"):
    setattr(helpers, name, None)
helpers.SERVICES = {}
sys.modules["windows_processes"] = helpers

import migrate  # noqa: E402
from switch_data import Conflict  # noqa: E402

CHRONOS_MESSAGE = "Во время перехода запущен Chronos. Закройте его и повторите."


class SwitchGuardTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(dir=ROOT))
        self.running = set()
        home = self.root / "home"
        for rel, content in (("userdata/state.sqlite", b"db"), ("olympus/Local State", b"{}"),
                             ("chronos/Preferences", b"{}")):
            path = (home / ".t3" / rel) if rel.startswith("userdata") else (self.root / rel)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
        patches = {
            "T3": home / ".t3", "CONTROL": home / ".chronos", "ACTIVE": home / ".chronos/switch.json",
            "SOURCE": self.root / "olympus", "PROFILE": self.root / "chronos",
            "CHRONOS": self.root / "Chronos.exe", "OLYMPUS": self.root / "Olympus.exe",
            "say": lambda message: None, "preflight": lambda strict: True, "legacy_services": lambda t3: set(),
            "migration": lambda userdata: "v1", "close_desktop": lambda exe: None,
            "check_unowned": lambda userdata: None, "cold_database_files": lambda userdata: contextlib.nullcontext(),
            "desktop_processes": lambda exe: [object()] if exe in self.running else [],
        }
        for name, value in patches.items():
            patcher = mock.patch.object(migrate, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        (home / ".chronos").mkdir(parents=True)
        self.copy = migrate.copy_verified

    def switch(self):
        with self.assertRaises(Conflict) as raised:
            migrate.switch()
        message = str(raised.exception)
        self.assertNotIn(str(self.root), message)
        self.assertNotIn(os.sep, message)
        return message

    def backups(self, key):
        return list((migrate.CONTROL / "backups").glob("*/original/" + key))

    def test_chronos_opened_after_olympus_backup_stops_before_copying_its_profile(self):
        def copy(source, target):
            self.copy(source, target)
            if source == migrate.SOURCE:
                self.running.add(migrate.CHRONOS)

        with mock.patch.object(migrate, "copy_verified", copy):
            self.assertEqual(self.switch(), CHRONOS_MESSAGE)
        self.assertEqual(len(self.backups("olympus-profile")), 1)
        self.assertEqual(self.backups("chronos-profile"), [])

    def test_chronos_opened_during_profile_copy_names_the_app_instead_of_the_error_type(self):
        # 2026-11-27: copytree of a profile in use failed with shutil.Error, logged only as "Error".
        def copy(source, target):
            if source == migrate.PROFILE:
                self.running.add(migrate.CHRONOS)
                raise shutil.Error([(str(source), str(target), "locked")])
            self.copy(source, target)

        with mock.patch.object(migrate, "copy_verified", copy):
            self.assertEqual(self.switch(), CHRONOS_MESSAGE)

    def test_olympus_reopened_after_closing_is_named(self):
        self.running.add(migrate.OLYMPUS)
        self.assertEqual(self.switch(), "Во время перехода запущен Olympus. Закройте его и повторите.")
        self.assertEqual(self.backups("userdata"), [])

    def test_unrelated_copy_failure_keeps_its_exception(self):
        def copy(source, target):
            raise shutil.Error([])

        with mock.patch.object(migrate, "copy_verified", copy), self.assertRaises(shutil.Error):
            migrate.switch()


if __name__ == "__main__":
    try:
        unittest.main()
    finally:
        shutil.rmtree(ROOT, ignore_errors=True)
