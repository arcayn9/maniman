"""Offline desktop conversion, profile enforcement and private export tests."""

from copy import deepcopy
from importlib.util import find_spec
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from helpers.hdfc_savings_pdf import render_pdf
from tools.statement_converter.converter import ConversionError, PdfOpenError, UnsupportedProfileError, convert_file
from tools.statement_converter.desktop import convert_for_review, load_profile, save_reviewed_json

FIXTURES = Path(__file__).resolve().parent / "fixtures/converter/hdfc-savings"
LAYOUT = json.loads((FIXTURES / "layout.json").read_text(encoding="utf-8"))
EXPECTED = json.loads((FIXTURES / "expected.json").read_text(encoding="utf-8"))
PROFILE = load_profile()["id"]


@unittest.skipUnless(find_spec("pdfplumber"), "local PDF dependency unavailable")
class DesktopConverterTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)
        self.source = self.folder / "invented.pdf"
        self.source.write_bytes(render_pdf(LAYOUT))

    def test_strict_conversion_matches_the_oracle_and_exports_only_on_request(self):
        original = self.source.read_bytes()
        payload = convert_for_review(self.source, PROFILE)
        self.assertEqual(payload, convert_file(self.source))
        self.assertEqual([self.source], list(self.folder.iterdir()))
        section = payload["statements"][0]
        self.assertEqual(len(section["transactions"]), len(EXPECTED["transactions"]))
        for row, expected in zip(section["transactions"], EXPECTED["transactions"]):
            for field in ("transactionDate", "valueDate", "amountMinor", "direction", "runningBalanceMinor"):
                self.assertEqual(row[field], expected[field])
            self.assertEqual(" ".join(row["description"].split()), expected["description"])
            self.assertEqual(row["references"][0]["value"], expected["reference"])
        destination = self.folder / "statement.json"
        save_reviewed_json(destination, payload)
        self.assertEqual(0o600, destination.stat().st_mode & 0o777)
        self.assertEqual(payload, json.loads(destination.read_text(encoding="utf-8")))
        self.assertEqual(original, self.source.read_bytes())
        self.assertEqual({self.source, destination}, set(self.folder.iterdir()))

    def test_rejects_unknown_selection_mismatch_scan_and_malformed_pdf(self):
        from PIL import Image

        with self.assertRaises(UnsupportedProfileError):
            convert_for_review(self.source, "another-profile")
        mismatch = self.folder / "mismatch.pdf"
        layout = deepcopy(LAYOUT)
        layout["metadata"][3] = "Account Type : current"
        mismatch.write_bytes(render_pdf(layout))
        with self.assertRaises(UnsupportedProfileError):
            convert_for_review(mismatch, PROFILE)
        scan = self.folder / "scan.pdf"
        Image.new("RGB", (80, 80), "white").save(scan, "PDF")
        with self.assertRaises(UnsupportedProfileError):
            convert_for_review(scan, PROFILE)
        malformed = self.folder / "malformed.pdf"
        malformed.write_bytes(b"%PDF-1.4\n")
        with self.assertRaises(PdfOpenError):
            convert_for_review(malformed, PROFILE)

    @unittest.skipUnless(find_spec("pypdf"), "optional test-only pypdf dependency unavailable")
    def test_wrong_password_clears_for_retry_and_output_excludes_password(self):
        from pypdf import PdfWriter

        protected = self.folder / "protected.pdf"
        password = "invented-private-password"
        writer = PdfWriter(clone_from=self.source)
        writer.encrypt(password, algorithm="AES-256")
        writer.write(protected)
        with self.assertRaises(PdfOpenError):
            convert_for_review(protected, PROFILE, "wrong")
        result = convert_for_review(protected, PROFILE, password)
        self.assertEqual(len(result["statements"][0]["transactions"]), 6)
        destination = self.folder / "statement.json"
        save_reviewed_json(destination, result)
        self.assertNotIn(password, destination.read_text(encoding="utf-8"))

    def test_export_never_overwrites_and_cleans_up_a_failed_write(self):
        payload = convert_for_review(self.source, PROFILE)
        existing = self.folder / "existing.json"
        existing.write_bytes(b"preserve")
        symlink = self.folder / "symlink.json"
        symlink.symlink_to(existing)
        for destination in (existing, symlink, self.source):
            with self.assertRaisesRegex(ConversionError, "already exists"):
                save_reviewed_json(destination, payload)
        self.assertEqual(existing.read_bytes(), b"preserve")
        destination = self.folder / "fresh.json"
        expected = set(self.folder.iterdir())

        def fail_with_partial(path, _payload):
            path.write_bytes(b"incomplete")
            raise OSError("synthetic write error")

        with patch("tools.statement_converter.desktop.write_json", side_effect=fail_with_partial):
            with self.assertRaises(ConversionError):
                save_reviewed_json(destination, payload)
        self.assertEqual(expected, set(self.folder.iterdir()))
