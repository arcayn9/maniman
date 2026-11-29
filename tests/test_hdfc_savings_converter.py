"""Independent HDFC layout, extraction and fail-closed acceptance tests."""

from __future__ import annotations

import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import unittest
from copy import deepcopy
from datetime import date

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from helpers.hdfc_savings_pdf import render_pdf
from tools.statement_converter.converter import ConversionError, UnsupportedProfileError, convert_bytes, convert_file

FIXTURES = ROOT / "tests/fixtures/converter/hdfc-savings"
LAYOUT = json.loads((FIXTURES / "layout.json").read_text())
EXPECTED = json.loads((FIXTURES / "expected.json").read_text())
SAMPLE = json.loads((FIXTURES / "sample-summary.json").read_text())
PDF_AVAILABLE = importlib.util.find_spec("pdfplumber") is not None
EXTERNAL_SAMPLE = os.environ.get("MANIMAN_HDFC_SAMPLE_PDF", "")


def assert_movement_totals(test, movements, summary):
    """Compare parsed facts with a separately authored oracle, using integers."""
    test.assertEqual(len(movements), summary["debitCount"] + summary["creditCount"])
    debit = [t for t in movements if t["direction"] == "debit"]
    credit = [t for t in movements if t["direction"] == "credit"]
    test.assertEqual(len(debit), summary["debitCount"])
    test.assertEqual(len(credit), summary["creditCount"])
    test.assertEqual(sum(t["amountMinor"] for t in debit), summary["debitsMinor"])
    test.assertEqual(sum(t["amountMinor"] for t in credit), summary["creditsMinor"])
    balance = summary["openingMinor"]
    for index, tx in enumerate(movements):
        with test.subTest(movement=index + 1):
            test.assertIs(type(tx["amountMinor"]), int)
            test.assertGreater(tx["amountMinor"], 0)
            balance += tx["amountMinor"] * (-1 if tx["direction"] == "debit" else 1)
            test.assertEqual(balance, tx["runningBalanceMinor"])
    test.assertEqual(balance, summary["closingMinor"])


class HdfcOracleTests(unittest.TestCase):
    def test_invented_reference_ledger_reconciles_independently(self):
        assert_movement_totals(self, EXPECTED["transactions"], EXPECTED["summary"])
        for tx in EXPECTED["transactions"]:
            date.fromisoformat(tx["transactionDate"])
            date.fromisoformat(tx["valueDate"])
        self.assertEqual(EXPECTED["transactions"][0]["amountMinor"], 50000)
        self.assertIn("001122334455", EXPECTED["transactions"][0]["description"])

    def test_reference_keeps_identical_purchases_and_cross_page_narration(self):
        first, second = EXPECTED["transactions"][2:4]
        for field in ["transactionDate", "amountMinor", "direction", "description"]:
            self.assertEqual(first[field], second[field])
        self.assertNotEqual(first["reference"], second["reference"])
        continued = [tx for tx in EXPECTED["transactions"] if len(tx["narrationPages"]) > 1]
        self.assertEqual([tx["narrationPages"] for tx in continued], [[1, 2], [2, 3]])
        self.assertTrue(continued[0]["description"].endswith("009988776655"))
        self.assertTrue(continued[1]["description"].endswith("1234567890"))

    def test_external_summary_is_internally_consistent(self):
        self.assertEqual(SAMPLE["transactionCount"], SAMPLE["debitCount"] + SAMPLE["creditCount"])
        self.assertEqual(
            SAMPLE["openingMinor"] - SAMPLE["debitsMinor"] + SAMPLE["creditsMinor"],
            SAMPLE["closingMinor"],
        )


@unittest.skipUnless(PDF_AVAILABLE, "optional pdfplumber dependency not installed")
class HdfcFixturePdfTests(unittest.TestCase):
    def test_hosted_profile_matches_file_output_and_rejects_unknown_profile(self):
        pdf = self.source.read_bytes()
        self.assertEqual(convert_bytes(pdf, required_profile="hdfc-bank-columns-v1"),
                         convert_file(self.source))
        with self.assertRaises(UnsupportedProfileError):
            convert_bytes(pdf, required_profile="generic-bank-columns-v1")

    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.directory.cleanup)
        cls.source = Path(cls.directory.name) / "invented-hdfc-layout.pdf"
        cls.source.write_bytes(render_pdf(LAYOUT))

    def test_render_has_three_text_pages_and_repeatable_bytes(self):
        import pdfplumber
        self.assertEqual(self.source.read_bytes(), render_pdf(LAYOUT))
        with pdfplumber.open(self.source) as pdf:
            self.assertEqual(len(pdf.pages), 3)
            for page in pdf.pages:
                self.assertGreater(len(page.chars), 100)
                self.assertIn(LAYOUT["footer"], page.extract_text())

    def test_headers_only_on_page_one_and_six_date_column_anchors(self):
        import pdfplumber
        counts = []
        with pdfplumber.open(self.source) as pdf:
            for index, page in enumerate(pdf.pages):
                text = page.extract_text()
                self.assertEqual("Narration" in text, index == 0)
                words = page.extract_words()
                anchors = [w for w in words if 24 <= (w["x0"] + w["x1"]) / 2 < 64
                           and 255 < w["top"] < 620 and re.fullmatch(r"\d{2}/\d{2}/\d{2}", w["text"])]
                counts.append(len(anchors))
            self.assertEqual(counts, [2, 3, 1])
            for index, fragment in [(1, "009988776655"), (2, "1234567890")]:
                leading = pdf.pages[index].crop((64, 235, 264, 260)).extract_text()
                self.assertEqual(leading, fragment)

    def test_vertical_rules_do_not_supply_transaction_row_boundaries(self):
        import pdfplumber
        with pdfplumber.open(self.source) as pdf:
            for index, page in enumerate(pdf.pages):
                horizontal = [line for line in page.lines if line["y0"] == line["y1"]]
                self.assertEqual(len(horizontal), 3 if index == 0 else 2)
                self.assertEqual(len(page.find_tables()[0].rows), 2 if index == 0 else 1)

    def test_amount_cells_remain_blank_on_the_opposite_side(self):
        import pdfplumber
        with pdfplumber.open(self.source) as pdf:
            page = pdf.pages[0]
            self.assertEqual(page.crop((389, 258, 469, 277)).extract_text(), "500.00")
            self.assertEqual(page.crop((469, 258, 549, 277)).extract_text(), "")
            self.assertEqual(page.crop((389, 338, 469, 357)).extract_text(), "")
            self.assertEqual(page.crop((469, 338, 549, 357)).extract_text(), "200.00")
            self.assertEqual(page.crop((264, 258, 349, 277)).extract_text(), "000000000001")

    def test_converter_matches_the_full_invented_reference_ledger(self):
        result = convert_file(self.source)
        self.assertEqual(len(result["statements"]), 1)
        section = result["statements"][0]
        self.assertEqual(
            len(section["transactions"]), len(EXPECTED["transactions"]),
            "The HDFC adapter must account for every expected movement",
        )
        self.assertEqual(section["extraction"]["status"], "complete")
        self.assertEqual(result["source"]["profile"], "hdfc-bank-columns-v1")
        self.assertEqual(section["extraction"]["excludedRows"], [])
        self.assertEqual(section["extraction"]["transactionRowCount"], 6)
        self.assertEqual(result["institution"]["name"], EXPECTED["institution"])
        self.assertEqual(section["account"]["maskedIdentifier"], EXPECTED["maskedIdentifier"])
        self.assertEqual(section["account"]["currency"], EXPECTED["currency"])
        for field, expected in EXPECTED["period"].items():
            self.assertEqual(section["period"][field], expected)
        for tx, wanted in zip(section["transactions"], EXPECTED["transactions"]):
            for field in ["transactionDate", "valueDate", "amountMinor", "direction", "runningBalanceMinor"]:
                self.assertEqual(tx[field], wanted[field])
            self.assertEqual(" ".join(tx["description"].split()), wanted["description"])
            self.assertEqual([r["value"] for r in tx["references"]], [wanted["reference"]])
            self.assertEqual(tx["sourceLocation"]["page"], wanted["anchorPage"])
            self.assertEqual(tx["currency"], "INR")
        ids = [t["observationId"] for t in section["transactions"]]
        self.assertEqual(len(set(ids)), 6)
        assert_movement_totals(self, section["transactions"], EXPECTED["summary"])
        self.assertEqual(result, convert_file(self.source), "Repeated extraction must retain source identities")

    def changed_layout(self, edit):
        layout = deepcopy(LAYOUT)
        edit(layout)
        source = Path(self.directory.name) / "changed-layout.pdf"
        source.write_bytes(render_pdf(layout))
        return source

    def test_shifted_continuation_columns_are_rejected(self):
        source = self.changed_layout(lambda layout: layout["pages"][1].update(columnOffset=9))
        with self.assertRaisesRegex(ConversionError, "columns changed"):
            convert_file(source)

    def test_missing_last_page_cannot_be_declared_complete(self):
        source = self.changed_layout(lambda layout: layout["pages"].pop())
        with self.assertRaisesRegex(ConversionError, "summary is missing"):
            convert_file(source)

    def test_orphan_leading_narration_is_rejected(self):
        def edit(layout):
            layout["pages"][0]["segments"].insert(0, {
                "top": 260, "cells": ["", "ORPHAN 99887766", "", "", "", "", ""]})
        with self.assertRaisesRegex(ConversionError, "orphan"):
            convert_file(self.changed_layout(edit))

    def test_continuation_cannot_hide_a_monetary_movement(self):
        def edit(layout):
            layout["pages"][1]["segments"][0]["cells"][4] = "50.00"
        with self.assertRaisesRegex(ConversionError, "continuation"):
            convert_file(self.changed_layout(edit))

    def test_dates_must_be_real_and_resolve_against_the_declared_period(self):
        for invalid in ["31/02/26", "02/10/25", "02/10/0026"]:
            with self.subTest(case=invalid):
                def edit(layout):
                    layout["pages"][0]["segments"][0]["cells"][0] = invalid
                    if len(invalid) > 8:
                        layout["boundaries"][1] += 10
                source = self.changed_layout(edit)
                with self.assertRaisesRegex(ConversionError, "date"):
                    convert_file(source)

    def test_missing_date_does_not_merge_two_amount_rows(self):
        def edit(layout):
            layout["pages"][1]["segments"][2]["cells"][0] = ""
        with self.assertRaises(ConversionError):
            convert_file(self.changed_layout(edit))

    def test_conflicting_direction_and_changed_running_balance_are_rejected(self):
        for column, value in [(5, "1.00"), (6, "9,499.99")]:
            with self.subTest(column=column):
                source = self.changed_layout(lambda layout: layout["pages"][0]["segments"][0]["cells"].__setitem__(column, value))
                with self.assertRaises(ConversionError):
                    convert_file(source)

    def test_printed_summary_is_checked_not_replaced_with_calculated_totals(self):
        for old, new in [("Dr Count 5", "Dr Count 4"), ("Debits 1,789.99", "Debits 1,790.00")]:
            with self.subTest(label=old.split()[0]):
                def edit(layout):
                    summary = layout["pages"][-1]["summary"]
                    summary[:] = [line.replace(old, new) for line in summary]
                with self.assertRaisesRegex(ConversionError, "printed summary"):
                    convert_file(self.changed_layout(edit))

    def test_missing_period_cannot_be_inferred_from_observed_dates(self):
        def edit(layout):
            layout["metadata"] = [line for line in layout["metadata"] if not line.startswith("From")]
        with self.assertRaisesRegex(ConversionError, "period and currency"):
            convert_file(self.changed_layout(edit))

    def test_changed_account_metadata_between_pages_is_rejected(self):
        def edit(layout):
            layout["pages"][1]["metadata"] = [line.replace("000011112222", "999911112222")
                                                for line in layout["metadata"]]
        with self.assertRaisesRegex(ConversionError, "changed between pages"):
            convert_file(self.changed_layout(edit))

    def test_ambiguous_cross_column_narration_is_rejected(self):
        def edit(layout):
            layout["pages"][0]["segments"][0]["cells"][1] = "X" * 55
        with self.assertRaisesRegex(ConversionError, "column boundary"):
            convert_file(self.changed_layout(edit))

    def test_literal_delimiter_cannot_change_cell_identity(self):
        def edit(layout):
            layout["pages"][0]["segments"][0]["cells"][1] = "SYNTHETIC | EXTRA COLUMN"
        with self.assertRaisesRegex(ConversionError, "unsupported"):
            convert_file(self.changed_layout(edit))

    def test_narration_padding_overflow_retains_text_without_stealing_the_reference(self):
        def edit(layout):
            layout["pages"][0]["segments"][0]["cells"][1] = "X" * 38
            layout["pages"][0]["columnPadding"] = [3, 3, 20, 3, 3, 3, 3]
        tx = convert_file(self.changed_layout(edit))["statements"][0]["transactions"][0]
        self.assertEqual(tx["description"], "X" * 38)
        self.assertEqual(tx["references"][0]["value"], "000000000001")
        self.assertEqual(tx["amountMinor"], 50000)

    def test_bank_name_in_narration_does_not_identify_the_institution(self):
        def edit(layout):
            layout["metadata"][0] = "EXAMPLE BANK LIMITED"
            layout["pages"][0]["segments"][0]["cells"][1] = "HDFC BANK LIMITED"
        result = convert_file(self.changed_layout(edit))
        self.assertNotEqual(result["source"]["profile"], "hdfc-bank-columns-v1")
        self.assertNotEqual(result["statements"][0]["extraction"]["status"], "complete")

    def test_ambiguous_century_cannot_be_chosen_with_a_runtime_cutoff(self):
        def edit(layout):
            layout["metadata"][-1] = "From : 01/01/1926 To : 31/12/2026"
        with self.assertRaisesRegex(ConversionError, "ambiguous"):
            convert_file(self.changed_layout(edit))

    def test_error_messages_do_not_echo_source_identifiers(self):
        def edit(layout):
            layout["pages"][0]["segments"][0]["cells"][4] = "SENSITIVE-EXAMPLE-99887766"
        with self.assertRaises(ConversionError) as caught:
            convert_file(self.changed_layout(edit))
        self.assertNotIn("99887766", str(caught.exception))
        self.assertNotIn("SENSITIVE", str(caught.exception))

    def test_table_style_summary_and_repeated_page_headers_are_supported(self):
        def edit(layout):
            layout["pages"][1]["headers"] = True
            # Keep the continuation below the repeated header's bottom rule.
            layout["pages"][1]["segments"][0]["top"] = 270
            layout["pages"][-1]["summary"] = [
                "STATEMENT SUMMARY :-",
                "Opening Balance Dr Count Cr Count Debits Credits Closing Bal",
                "10,000.00 5 1 1,789.99 200.00 8,410.01",
            ]
        section = convert_file(self.changed_layout(edit))["statements"][0]
        self.assertEqual(section["extraction"]["status"], "complete")
        self.assertEqual(len(section["transactions"]), 6)
        self.assertEqual(section["transactions"][1]["description"], EXPECTED["transactions"][1]["description"])


@unittest.skipUnless(EXTERNAL_SAMPLE, "set MANIMAN_HDFC_SAMPLE_PDF to the designated external sample")
@unittest.skipUnless(PDF_AVAILABLE, "optional pdfplumber dependency not installed")
class HdfcExternalSampleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = Path(EXTERNAL_SAMPLE)
        if not cls.source.is_file() or cls.source.is_symlink():
            raise AssertionError("External sample must be a regular file")
        if hashlib.sha256(cls.source.read_bytes()).hexdigest() != SAMPLE["sha256"]:
            raise AssertionError("External PDF does not match the registered sample oracle")

    def test_designated_sample_has_the_registered_page_count(self):
        import pdfplumber
        with pdfplumber.open(self.source) as pdf:
            self.assertEqual(len(pdf.pages), SAMPLE["pageCount"])

    def test_converter_matches_independently_printed_sample_summary(self):
        result = convert_file(self.source)
        self.assertEqual(len(result["statements"]), 1)
        section = result["statements"][0]
        self.assertEqual(
            len(section["transactions"]), SAMPLE["transactionCount"],
            "The extracted count must match the independently printed summary",
        )
        self.assertEqual(section["extraction"]["status"], "complete")
        self.assertEqual(section["extraction"]["excludedRows"], [])
        self.assertEqual(section["extraction"]["transactionRowCount"], SAMPLE["transactionCount"])
        assert_movement_totals(self, section["transactions"], SAMPLE)

    def test_sample_narration_and_reference_tokens_are_conserved(self):
        """Compare whole source-column streams, without reconstructing rows.

        This supplements, but cannot replace, exact row attachment expectations
        in the invented oracle. It detects dropped/altered words on any page.
        """
        import pdfplumber
        streams = {1: [], 2: []}
        with pdfplumber.open(self.source) as pdf:
            for index, page in enumerate(pdf.pages):
                table = page.find_tables()[0]
                body = table.rows[1 if index == 0 else 0]
                for column in streams:
                    left, top, right, bottom = body.cells[column]
                    words = [w for w in page.extract_words()
                             if left <= (w["x0"] + w["x1"]) / 2 < right
                             and top <= (w["top"] + w["bottom"]) / 2 < bottom]
                    streams[column].extend(w["text"] for w in sorted(words, key=lambda w: (round(w["top"]), w["x0"])))
        transactions = convert_file(self.source)["statements"][0]["transactions"]
        descriptions = " ".join(tx["description"] for tx in transactions).split()
        references = " ".join(ref["value"] for tx in transactions for ref in tx["references"]).split()
        # Count and a non-disclosing digest: unittest must not dump sample text
        # into logs when a conservation check fails.
        for original, extracted in [(streams[1], descriptions), (streams[2], references)]:
            self.assertEqual(len(extracted), len(original))
            digest = lambda values: hashlib.sha256(" ".join(values).encode()).hexdigest()
            self.assertEqual(digest(extracted), digest(original))


if __name__ == "__main__":
    unittest.main()
