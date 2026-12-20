import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import release_assets as assets


class ChecksumOrderTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.names = ["TokieEditor-Windows.zip", "release-provenance.json", "LICENSES.txt"]
        for name in self.names:
            (self.root / name).write_bytes(name.encode())
        assets.write_sums(self.root)
        self.sums = self.root / assets.SUMS
        self.lines = self.sums.read_text(encoding="ascii").splitlines()

    def test_order_and_line_endings_are_portable(self):
        self.assertEqual([line.split("  ", 1)[1] for line in self.lines], sorted(self.names, key=str.casefold))
        for newline in ("\n", "\r\n"):
            self.sums.write_bytes((newline.join(reversed(self.lines)) + newline).encode("ascii"))
            assets.check_sums(self.root)

    def test_rejects_invalid_lists(self):
        digest, name = self.lines[0].split("  ")
        cases = [self.lines[:-1], self.lines + [self.lines[0]],
                 self.lines + [digest + "  extra.txt"],
                 ["0" * 64 + "  " + name] + self.lines[1:],
                 [digest + "  ../" + name] + self.lines[1:],
                 [digest + "  dir\\" + name] + self.lines[1:],
                 [digest + "  " + name.lower()] + self.lines,
                 ["xyz  " + name] + self.lines[1:]]
        for lines in cases:
            with self.subTest(lines=lines):
                self.sums.write_bytes(("\n".join(lines) + "\n").encode("ascii"))
                with self.assertRaises(ValueError):
                    assets.check_sums(self.root)
        for raw in (b"\xef\xbb\xbf" + ("\n".join(self.lines) + "\n").encode(),
                    ("\r".join(self.lines) + "\r").encode(), b""):
            self.sums.write_bytes(raw)
            with self.assertRaises((ValueError, UnicodeError)):
                assets.check_sums(self.root)

    def test_rejects_changed_missing_and_extra_files(self):
        target = self.root / self.names[0]
        target.write_bytes(b"changed")
        with self.assertRaises(ValueError):
            assets.check_sums(self.root)
        target.unlink()
        with self.assertRaises(ValueError):
            assets.check_sums(self.root)
        target.write_bytes(self.names[0].encode())
        (self.root / "unexpected.txt").write_bytes(b"extra")
        with self.assertRaises(ValueError):
            assets.check_sums(self.root)
