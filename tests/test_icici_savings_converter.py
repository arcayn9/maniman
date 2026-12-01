"""Acceptance tests with invented statements and independent expected values."""

from copy import deepcopy
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from helpers.hdfc_savings_pdf import render_pdf
from tools.statement_converter.converter import ConversionError, UnsupportedProfileError, convert_bytes
from tools.statement_converter.desktop import convert_for_review, load_profiles, save_reviewed_json
from tools.statement_converter.icici_savings import PROFILE, header_map

FIXTURE = Path(__file__).parent / "fixtures/converter/icici-savings/legacy.json"
LEGACY = json.loads(FIXTURE.read_text())
HDFC = "hdfc-bank-columns-v1"


class HeaderTests(unittest.TestCase):
    def test_six_column_screenshot_maps_its_opposite_debit_credit_order(self):
        self.assertEqual(header_map(["Date", "Mode", "Particulars", "Deposits", "Withdrawals", "Balance"]),
                         ("date", "mode", "description", "credit", "debit", "balance"))


@unittest.skipUnless(importlib.util.find_spec("pdfplumber"), "optional PDF dependency unavailable")
class IciciConverterTests(unittest.TestCase):
    def test_wrapped_remarks_amounts_repeated_headers_and_legend(self):
        pdf = render_pdf(LEGACY)
        result = convert_bytes(pdf, required_profile=PROFILE)
        self.assertEqual(result, convert_bytes(pdf))
        self.assertEqual(result["source"]["profile"], PROFILE)
        self.assertEqual(result["source"]["pageCount"], 3)
        self.assertEqual(result["institution"]["name"], "ICICI Bank")
        section = result["statements"][0]
        self.assertEqual(section["account"], {"kind": "savings", "maskedIdentifier": "XXXX2468", "currency": "INR"})
        self.assertEqual((section["period"]["start"], section["period"]["end"]), ("2026-04-01", "2026-04-30"))
        self.assertIsNone(section["balances"])
        self.assertEqual(section["extraction"], {
            "status": "complete", "transactionRowCount": 4, "excludedRows": [], "issues": []})
        rows = section["transactions"]
        self.assertEqual(
            [(row["transactionDate"], row["direction"], row["amountMinor"], row["runningBalanceMinor"]) for row in rows],
            [("2026-04-01", "debit", 12525, 87475), ("2026-04-02", "credit", 3525, 91000),
             ("2026-04-30", "debit", 1000, 90000), ("2026-04-30", "debit", 1000, 89000)],
        )
        self.assertEqual(rows[0]["description"], "PAYMENT TO ACCT 001234560000 / order 2 | sample")
        self.assertEqual(rows[0]["references"], [{"type": "bank_reference", "value": "00017"}])
        self.assertEqual(rows[1]["references"], [])
        self.assertEqual([row["sourceLocation"]["page"] for row in rows], [1, 1, 2, 2])
        self.assertEqual(len({row["observationId"] for row in rows}), 4)
        self.assertNotIn("001234560000", json.dumps(section["period"]))
        with self.assertRaises(UnsupportedProfileError):
            convert_bytes(pdf, required_profile=HDFC)

    def test_headerless_continuation_and_balance_only_row(self):
        layout = deepcopy(LEGACY)
        first = layout["pages"][0]
        first["segments"].insert(0, {"top": 251, "cells":
            ["", "01/04/2026", "", "B/F", "", "", "1,000.00"]})
        first["segments"][1]["top"] = 269
        first["segments"][2]["top"] = 316
        first["bodyRules"] = [261, 302]
        layout["pages"][1]["headers"] = False
        section = convert_bytes(render_pdf(layout), required_profile=PROFILE)["statements"][0]
        self.assertEqual(section["extraction"]["transactionRowCount"], 4)
        self.assertEqual(section["balances"]["opening"]["amountMinor"], 100000)
        self.assertIsNone(section["balances"]["closing"])

    def test_invalid_amount_dates_gaps_and_boundary_discrepancies_fail_closed(self):
        for column, value, message in [
            (0, "9", "serial"), (1, "31/04/2026", "date"), (5, "1.00", "ambiguous"),
            (6, "901.00", "reconcile"),
        ]:
            with self.subTest(column=column, value=value):
                layout = deepcopy(LEGACY)
                layout["pages"][1]["segments"][0]["cells"][column] = value
                with self.assertRaisesRegex(ConversionError, message):
                    convert_bytes(render_pdf(layout), required_profile=PROFILE)

    def test_printed_count_rejects_detectably_truncated_document(self):
        layout = deepcopy(LEGACY)
        layout["metadata"].append("Page 1 of 3")
        layout["pages"] = layout["pages"][:1]
        with self.assertRaisesRegex(ConversionError, "page count"):
            convert_bytes(render_pdf(layout), required_profile=PROFILE)

    def test_desktop_and_explicit_cli_export_use_same_profile(self):
        with TemporaryDirectory() as directory:
            directory = Path(directory)
            source = directory / "synthetic.pdf"
            source.write_bytes(render_pdf(LEGACY))
            self.assertEqual(load_profiles()[PROFILE]["bank"], "ICICI Bank")
            desktop = convert_for_review(source, PROFILE)
            with self.assertRaises(UnsupportedProfileError):
                convert_for_review(source, HDFC)
            gui_output = directory / "desktop.json"
            cli_output = directory / "cli.json"
            save_reviewed_json(gui_output, desktop)
            result = subprocess.run([sys.executable, "-m", "tools.statement_converter", str(source),
                                     "--profile", PROFILE, "-o", str(cli_output)], capture_output=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(gui_output.read_bytes(), cli_output.read_bytes())

    def test_screenshot_only_variant_is_rejected_by_the_legacy_profile(self):
        layout = deepcopy(LEGACY)
        layout["columns"] = ["Date", "Mode", "Particulars", "Deposits", "Withdrawals", "Balance"]
        layout["boundaries"] = [20, 80, 140, 377, 459, 541, 622]
        layout["pages"] = [{**layout["pages"][0], "segments": [
            {"top": 253, "cells": ["01/04/2026", "", "B/F", "", "", "1,000.00"]},
            {"top": 301, "cells": ["02/04/2026", "UPI", "INVENTED PURCHASE", "", "10.00", "990.00"]},
        ]}]
        with self.assertRaises(UnsupportedProfileError):
            convert_bytes(render_pdf(layout), required_profile=PROFILE)
