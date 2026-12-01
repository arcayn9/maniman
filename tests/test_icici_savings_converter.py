"""Acceptance tests with invented statements and independent expected values."""

from copy import deepcopy
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from helpers.hdfc_savings_pdf import render_pdf
from tools.statement_converter.converter import ConversionError, UnsupportedProfileError, convert_bytes
from tools.statement_converter.desktop import convert_for_review, load_profiles, save_reviewed_json
from tools.statement_converter.gui import ConversionJob
from tools.statement_converter.icici_savings import MODE_PROFILE, PROFILE, header_map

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


@unittest.skipUnless(importlib.util.find_spec("pdfplumber"), "optional PDF dependency unavailable")
class IciciModeConverterTests(unittest.TestCase):
    layout = json.loads(FIXTURE.with_name("mode-columns.json").read_text())

    def test_totals_close_a_65_page_pdf_ledger_on_page_64(self):
        from pdfplumber.page import Page

        layout = deepcopy(self.layout)
        layout["metadata"][1] = "Page 1 of 65"
        layout["pages"] = layout["pages"][:1]
        for page_number in range(2, 65):
            balance_minor = 90025 + 101 * (page_number - 1)
            page = {
                "headers": True, "headerFills": True, "pageStamp": False,
                "tableTop": 108, "headerBottom": 127, "tableBottom": 180,
                "metadata": ["ICICI Bank", f"Page {page_number} of 65"],
                "segments": [{"top": 145, "cells": [
                    "04-01-2026", "", "INVENTED CREDIT", "1.01", "",
                    f"{balance_minor // 100}.{balance_minor % 100:02d}",
                ]}],
            }
            layout["pages"].append(page)
        page["tableBottom"] = 260
        page["segments"].extend([
            {"top": 191, "cells": ["", "", "TOTAL", "unreadable", "169.75", ""]},
            {"top": 235, "cells": ["31-01-2026", "", "INVENTED SAME-PAGE SUPPLEMENT"]},
        ])
        page["summary"] = ["SUPPLEMENT: see Page 62 of 65"]
        layout["pages"].append({
            "headers": False, "pageStamp": False, "legendOnly": True,
            "metadata": ["ICICI Bank", "Page 65 of 65", "31-01-2026 SUPPLEMENTAL INFORMATION"],
            "segments": [],
        })
        extract_text = Page.extract_text

        def tracked_extract_text(page, **kwargs):
            self.assertLess(page.page_number, 65, "supplementary page reached text extraction")
            return extract_text(page, **kwargs)

        with patch.object(Page, "extract_text", tracked_extract_text):
            result = convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)
        section = result["statements"][0]
        rows = section["transactions"]
        self.assertEqual(result["source"]["pageCount"], 65)
        self.assertEqual(section["extraction"]["status"], "complete")
        self.assertEqual(section["extraction"]["transactionRowCount"], 65)
        self.assertEqual(len(rows), 65)
        self.assertEqual(rows[-1]["sourceLocation"]["page"], 64)
        self.assertEqual(rows[-1]["runningBalanceMinor"], 96388)
        self.assertEqual(section["balances"]["closing"], {"amountMinor": 96388, "date": "2026-01-31", "position": "end"})
        self.assertNotIn("SUPPLEMENT", json.dumps(section))
        self.assertNotIn("unreadable", json.dumps(section))

        layout["pages"].pop()
        with self.assertRaisesRegex(ConversionError, "printed page count does not match"):
            convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)

    def test_totals_on_headerless_page_and_blank_supplement(self):
        layout = deepcopy(self.layout)
        layout["metadata"][1] = "Page 1 of 4"
        layout["pages"][1]["metadata"][1] = "Page 2 of 4"
        final_table = layout["pages"][2]
        final_table["metadata"][1] = "Page 3 of 4"
        final_table["shadedRows"] = [(108, 160)]
        final_table["segments"] = [
            {"top": 128, "cells": ["", "", "TOTAL", "", "", ""]},
            {"top": 188, "cells": ["", "", "INVENTED SUPPLEMENT IN A RULED ROW", "", "", ""]},
        ]
        layout["footer"] = ""
        layout["pages"].append({"headers": False, "pageStamp": False, "legendOnly": True,
                                "metadata": [], "segments": []})
        with TemporaryDirectory() as directory:
            source = Path(directory) / "synthetic.pdf"
            source.write_bytes(render_pdf(layout))
            result = convert_for_review(source, PROFILE)
        section = result["statements"][0]
        self.assertEqual(result["source"]["pageCount"], 4)
        self.assertEqual(section["extraction"]["transactionRowCount"], 3)
        self.assertEqual(section["transactions"][-1]["runningBalanceMinor"], 89025)
        self.assertEqual(section["balances"]["closing"]["amountMinor"], 89025)
        self.assertNotIn("SUPPLEMENT", json.dumps(section))

    def test_footer_after_last_visible_rule_ignores_its_cells(self):
        for footer_amounts in [("", "", ""), ("WRONG", "800.00", "900.00")]:
            with self.subTest(footer_amounts=footer_amounts):
                layout = deepcopy(self.layout)
                layout["pages"][2]["tableBottom"] = 168
                layout["pages"][2]["segments"][1]["cells"] = ["", "", "TOTAL", *footer_amounts]
                result = convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)
                section = result["statements"][0]
                self.assertEqual(section["extraction"]["transactionRowCount"], 4)
                self.assertEqual(section["balances"]["closing"]["amountMinor"], 89225)
                self.assertEqual(section["transactions"][-1]["runningBalanceMinor"], 89225)

    def test_unlabelled_row_19_ends_the_ledger_only_when_all_amounts_match(self):
        layout = deepcopy(self.layout)
        layout["metadata"][1] = "Page 1 of 4"
        layout["pages"][1]["metadata"][1] = "Page 2 of 4"
        final_table = layout["pages"][2]
        final_table["metadata"][1] = "Page 3 of 4"
        final_table["tableBottom"] = 750
        final_table["bodyRules"] = [130 + 34 * index for index in range(18)]
        final_table["segments"] = [{
            "top": 120 + 34 * index,
            "cells": ["07-01-2026", "", "INVENTED CREDIT", "2.00", "", f"{892 + 2 * index}.25"],
        } for index in range(18)]
        footer = {"top": 732, "cells": ["", "", "", "96.00", "169.75", "926.25"]}
        final_table["segments"].append(footer)
        layout["pages"].append({"headers": False, "pageStamp": False, "legendOnly": True,
                                "metadata": ["INVENTED SUPPLEMENT", "Page 1 of 4"], "segments": []})

        for mode in ("", "TOTAL", "T O T A L"):
            with self.subTest(mode=mode):
                footer["cells"][1] = mode
                result = convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)
                section = result["statements"][0]
                self.assertEqual(result["source"]["pageCount"], 4)
                self.assertEqual(section["extraction"]["transactionRowCount"], 21)
                self.assertEqual(section["transactions"][-1]["runningBalanceMinor"], 92625)
                self.assertEqual(section["balances"]["closing"]["amountMinor"], 92625)

        footer["cells"][1] = ""
        for column, replacement in [(3, "95.99"), (4, ""), (5, "926.26")]:
            with self.subTest(column=column):
                cells = footer["cells"][:]
                footer["cells"][column] = replacement
                with self.assertRaisesRegex(ConversionError, "Page 3: An ICICI transaction row is missing its date") as error:
                    convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)
                self.assertIn("Table row 19 on this page, about 86% down from the top.", str(error.exception))
                self.assertIn("Columns with text:", str(error.exception))
                footer["cells"] = cells

    def test_wrapped_total_word_remains_part_of_the_transaction(self):
        layout = deepcopy(self.layout)
        layout["pages"][1]["segments"][0]["cells"][2] = "INVENTED REMARK\nTOTAL"
        section = convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)["statements"][0]
        self.assertEqual(section["transactions"][2]["description"], "INVENTED REMARK TOTAL")
        self.assertEqual(section["extraction"]["transactionRowCount"], 4)

    def test_dated_total_description_remains_a_transaction(self):
        layout = deepcopy(self.layout)
        layout["pages"][1]["segments"][0]["cells"][2] = "TOTAL"
        section = convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)["statements"][0]
        self.assertEqual(section["transactions"][2]["description"], "TOTAL")
        self.assertEqual(section["extraction"]["transactionRowCount"], 4)

    def test_first_brought_forward_row_anchors_opening_when_postings_start_later(self):
        for date_cell in ("", "02-01-2026"):
            with self.subTest(date_cell=date_cell):
                layout = deepcopy(self.layout)
                opening, *first_movements = layout["pages"][0]["segments"]
                opening["cells"][0] = date_cell
                for movement in first_movements:
                    movement["cells"][0] = "02-01-2026"
                section = convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)["statements"][0]
                self.assertEqual(section["balances"]["opening"], {"amountMinor": 100000, "date": "2026-01-01", "position": "start"})
                self.assertEqual(section["extraction"]["transactionRowCount"], 4)
                self.assertEqual(section["extraction"]["status"], "complete")

    def test_detects_filled_headers_and_reconciles_rows_across_both_continuation_styles(self):
        pdf = render_pdf(self.layout)
        payload = convert_bytes(pdf, required_profile=MODE_PROFILE)
        self.assertEqual(payload, convert_bytes(pdf))
        self.assertEqual(payload["source"]["profile"], MODE_PROFILE)
        self.assertEqual(payload["source"]["pageCount"], 3)
        section = payload["statements"][0]
        self.assertEqual(section["account"], {"kind": "savings", "maskedIdentifier": "XXXX1357", "currency": "INR"})
        self.assertEqual(section["period"]["start"], "2026-01-01")
        self.assertEqual(section["period"]["end"], "2026-01-31")
        self.assertEqual(section["extraction"]["transactionRowCount"], 4)
        self.assertEqual(section["extraction"]["status"], "complete")
        self.assertEqual(section["balances"]["opening"]["amountMinor"], 100000)
        self.assertEqual(section["balances"]["closing"]["amountMinor"], 89225)
        transactions = section["transactions"]
        self.assertEqual(
            [(t["sourceLocation"]["page"], t["direction"], t["amountMinor"], t["runningBalanceMinor"]) for t in transactions],
            [(1, "debit", 15975, 84025), (1, "credit", 6000, 90025),
             (2, "debit", 1000, 89025), (3, "credit", 200, 89225)],
        )
        self.assertEqual(transactions[0]["description"],
                         "SYNTHETIC SHOP / ACCOUNT 000012341234 order 44 | sample January order 2")
        self.assertEqual(transactions[0]["transactionDate"], transactions[1]["transactionDate"])
        self.assertEqual([t["hints"].get("sourceMode") for t in transactions],
                         [None, "MOBILE BANKING", None, None])
        self.assertEqual(transactions[1]["hints"]["paymentRail"], "IMPS")
        self.assertEqual(transactions[1]["references"], [])

    def test_desktop_uses_existing_icici_selection_for_both_layouts(self):
        with TemporaryDirectory() as directory:
            source = Path(directory) / "invented.pdf"
            source.write_bytes(render_pdf(self.layout))
            self.assertEqual(convert_for_review(source, PROFILE)["source"]["profile"], MODE_PROFILE)
            with self.assertRaises(UnsupportedProfileError):
                convert_for_review(source, HDFC)
            source.write_bytes(render_pdf(LEGACY))
            self.assertEqual(convert_for_review(source, PROFILE)["source"]["profile"], PROFILE)

    def test_failed_row_location_reaches_desktop_worker_and_cli_without_source_text(self):
        layout = deepcopy(self.layout)
        cells = layout["pages"][1]["segments"][0]["cells"]
        cells[2] = "PRIVATE-SYNTHETIC-NOTE\nTOTAL"
        cells[5] = "890.25\n123.45"
        with TemporaryDirectory() as directory:
            source = Path(directory) / "private-synthetic-filename.pdf"
            output = Path(directory) / "unused.json"
            source.write_bytes(render_pdf(layout))
            job = ConversionJob(source, load_profiles()[PROFILE], None)
            try:
                self.assertTrue(job.receiver.poll(10), "desktop worker did not return the failure")
                payload, message = job.result()
            finally:
                job.close()
            cli = subprocess.run([sys.executable, "-m", "tools.statement_converter", str(source),
                                  "--profile", MODE_PROFILE, "-o", str(output)], capture_output=True, text=True)
            self.assertIsNone(payload)
            self.assertEqual(cli.returncode, 1)
            self.assertEqual(cli.stderr.strip(), f"Conversion failed: {message}")
            self.assertFalse(output.exists())

        self.assertIn("Page 2: An ICICI monetary cell is invalid.", message)
        self.assertIn("Table row 1 on this page, about 16% down from the top.", message)
        self.assertIn("Balance: 2 text lines.", message)
        self.assertIn("TOTAL seen in Particulars.", message)
        for value in (source.name, "PRIVATE-SYNTHETIC-NOTE", "04-01-2026", "890.25", "123.45"):
            self.assertNotIn(value, message)

    def test_missing_pages_or_balance_mismatch_fail_without_sensitive_diagnostics(self):
        for path, bad_value, message in [
            ((1, 0, 5), "123.45", "Page 2: ICICI running balances do not reconcile"),
            ((2, 1, 5), "123.45", "Page 3: The ICICI closing balance"),
            ((0, 1, 0), "31-02-2026", "Page 1: An ICICI transaction date is invalid"),
            ((0, 1, 3), "1.00", "Page 1: An ICICI transaction has ambiguous debit and credit"),
        ]:
            with self.subTest(path=path):
                layout = deepcopy(self.layout)
                page, row, column = path
                layout["pages"][page]["segments"][row]["cells"][column] = bad_value
                with self.assertRaisesRegex(ConversionError, message) as failed:
                    convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)
                self.assertNotIn(bad_value, str(failed.exception))
        layout = deepcopy(self.layout)
        layout["pages"].pop()
        with self.assertRaisesRegex(ConversionError, "printed page count does not match"):
            convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)

    def test_last_transaction_balance_stays_an_observation_and_narration_cannot_supply_page_count(self):
        layout = deepcopy(self.layout)
        layout["pages"][-1]["segments"].pop()
        section = convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)["statements"][0]
        self.assertIsNone(section["balances"]["closing"])
        self.assertEqual(section["transactions"][-1]["runningBalanceMinor"], 89225)
        for metadata in [layout["metadata"], *(page.get("metadata", []) for page in layout["pages"])]:
            metadata[:] = [line for line in metadata if not line.startswith("Page ")]
        layout["pages"][0]["segments"][1]["cells"][2] = "Invented reference Page 1 of 3"
        with self.assertRaisesRegex(ConversionError, "no verified printed page count"):
            convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)

    def test_uncertain_headerless_continuation_does_not_discard_unattached_remarks(self):
        layout = deepcopy(self.layout)
        layout["pages"][2]["segments"].insert(0, {
            "top": 90, "cells": ["", "", "INVENTED ORPHAN REMARKS 451", "", "", ""],
        })
        with self.assertRaisesRegex(ConversionError, "Unverified content precedes"):
            convert_bytes(render_pdf(layout), required_profile=MODE_PROFILE)
