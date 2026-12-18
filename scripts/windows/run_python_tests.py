from __future__ import annotations
import unittest
import sys
from pathlib import Path


def filter_browser(suite):
    filtered = unittest.TestSuite()
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            filtered.addTests(filter_browser(item))
        elif not item.__class__.__module__.endswith("_browser"):
            filtered.addTest(item)
    return filtered


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[2]
    sys.path.insert(0, str(root))
    suite = unittest.defaultTestLoader.discover(str(root / "tests"), pattern="test_*.py")
    result = unittest.TextTestRunner(verbosity=2).run(filter_browser(suite))
    raise SystemExit(not result.wasSuccessful())
