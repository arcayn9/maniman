"""Bounded native-text reader for HDFC's Date/Narration bank table.

Only the pictured seven-column layout is supported. Coordinates establish
column identity; booking dates establish row groups. This module emits a
canonical text bridge for the existing statement validator, never app records.
It has no network/model dependencies and does not infer economic treatment.
"""

from __future__ import annotations

from datetime import date
import re


PROFILE = "hdfc-bank-columns-v1"
HEADER = "Date | Narration | Chq./Ref.No. | Value Dt | Withdrawal Amt. | Deposit Amt. | Closing Balance"
LABELS = ("date", "narration", "chqrefno", "valuedt", "withdrawalamt", "depositamt", "closingbalance")
DATE = re.compile(r"\d{2}/\d{2}/(?:\d{2}|\d{4})\Z")
FULL_DATE = r"\d{2}/\d{2}/\d{4}"


class HdfcLayoutError(ValueError):
    """Messages must contain no source text, values, paths or identifiers."""


def compact(text):
    return re.sub(r"[^a-z]", "", text.lower())


def word_lines(words):
    groups = []
    for word in sorted(words, key=lambda w: (w["top"], w["x0"])):
        if not groups or abs(word["top"] - groups[-1][0]["top"]) > 2:
            groups.append([])
        groups[-1].append(word)
    return [" ".join(w["text"] for w in sorted(group, key=lambda w: w["x0"])) for group in groups]


def has_header(row):
    return len(row) == 7 and tuple(compact(cell or "") for cell in row) == LABELS


class HdfcSavingsReader:
    def __init__(self, parse_money, parse_full_date):
        self.parse_money = parse_money
        self.parse_full_date = parse_full_date
        self.columns = None
        self.size = None
        self.metadata = {}
        self.rows = []
        self.page_count = 0
        self.summaries = []

    @classmethod
    def start(cls, page, text, parse_money, parse_full_date):
        # Do not steal other banks' layouts or a logo-only/image document.
        if not re.search(r"\bHDFC\s*BANK\s*LIMITED\b", text, re.I):
            return None
        if len(page.edges) > 5000:
            raise HdfcLayoutError("PDF page exceeds the local table-edge limit.")
        tables = page.find_tables()
        if len(tables) != 1 or not tables[0].rows:
            return None
        first = tables[0].extract()[0]
        if not has_header(first):
            return None
        if len(tables[0].rows) < 2:
            return None
        body = tables[0].rows[1]
        furniture = "\n".join(word_lines([w for w in page.extract_words()
            if w["bottom"] < tables[0].rows[0].bbox[1] or w["top"] > body.bbox[3]]))
        if not re.search(r"\bHDFC\s*BANK\s*LIMITED\b", furniture, re.I):
            return None
        return cls(parse_money, parse_full_date)

    def _metadata(self, words, top):
        lines = word_lines([w for w in words if w["bottom"] < top])
        text = "\n".join(lines)
        found = {}
        patterns = {
            "currency": r"\bCurrency\s*:\s*([A-Z]{3})\b",
            "account": r"\bAccount\s*(?:No\.?|Number)\s*:\s*([Xx*\d]+)\b",
            "kind": r"\bAccount\s*Type\s*:\s*(savings|current|checking|credit\s*card)\b",
        }
        for field, pattern in patterns.items():
            matches = {m.group(1).lower() if field == "kind" else m.group(1).upper()
                       for m in re.finditer(pattern, text, re.I)}
            if len(matches) > 1:
                raise HdfcLayoutError("Conflicting HDFC account metadata requires review.")
            if matches:
                found[field] = matches.pop()
        periods = set()
        for match in re.finditer(r"\b(?:Statement\s*)?From\s*:\s*(" + FULL_DATE
                                 + r")\s+To\s*:\s*(" + FULL_DATE + r")", text, re.I):
            try:
                periods.add((self.parse_full_date(match[1]), self.parse_full_date(match[2])))
            except ValueError:
                raise HdfcLayoutError("The HDFC statement period is invalid.") from None
        if len(periods) > 1:
            raise HdfcLayoutError("Conflicting HDFC statement periods require review.")
        if periods:
            found["period"] = periods.pop()
        for key, value in found.items():
            if key in self.metadata and self.metadata[key] != value:
                raise HdfcLayoutError("HDFC account, currency or period changed between pages.")
            self.metadata[key] = value
        if self.metadata.get("kind", "").replace(" ", "") == "creditcard":
            raise HdfcLayoutError("This HDFC profile does not support credit-card statements.")
        if not self.metadata.get("period") or not self.metadata.get("currency"):
            raise HdfcLayoutError("Confirm the HDFC statement period and currency before extraction.")
        start, end = self.metadata["period"]
        if start > end:
            raise HdfcLayoutError("The HDFC statement period is invalid.")

    def _date(self, text, booking=False):
        if not DATE.fullmatch(text):
            raise HdfcLayoutError("A HDFC date cell is missing or invalid.")
        day, month, year = map(int, text.split("/"))
        start, end = map(date.fromisoformat, self.metadata["period"])
        years = ([year] if len(text.split("/")[-1]) == 4 else
                 [y for y in range(start.year - 1, end.year + 2) if y % 100 == year])
        candidates = []
        for candidate in years:
            try:
                value = date(candidate, month, day)
            except ValueError:
                continue
            if not booking or start <= value <= end:
                candidates.append(value.isoformat())
        if len(candidates) != 1:
            raise HdfcLayoutError("A HDFC date is invalid, ambiguous or outside the statement period.")
        return candidates[0]

    def _summary(self, words, bottom):
        lines = word_lines([w for w in words if w["top"] > bottom])
        for i, line in enumerate(lines):
            if compact(line) != "statementsummary":
                continue
            following = lines[i + 1:i + 3]
            if len(following) != 2:
                raise HdfcLayoutError("The HDFC summary is incomplete.")
            if compact(following[0]) == "openingbalancedrcountcrcountdebitscreditsclosingbal":
                values = following[1].split()
            else:
                # Explicit labelled form used by the invented reference PDF.
                match = re.fullmatch(r"Opening Balance ([\d,.]+)\s+Dr Count (\d+)\s+Cr Count (\d+)\s+"
                                     r"Debits ([\d,.]+)\s+Credits ([\d,.]+)\s+Closing Balance ([\d,.]+)",
                                     " ".join(following), re.I)
                values = list(match.groups()) if match else []
            if len(values) != 6 or not values[1].isdigit() or not values[2].isdigit():
                raise HdfcLayoutError("The HDFC summary format requires review.")
            try:
                currency = self.metadata["currency"]
                self.summaries.append((self.parse_money(values[0], currency), int(values[1]), int(values[2]),
                                       self.parse_money(values[3], currency), self.parse_money(values[4], currency),
                                       self.parse_money(values[5], currency)))
            except ValueError:
                raise HdfcLayoutError("A HDFC summary amount is invalid.") from None

    def consume(self, page):
        if len(page.edges) > 5000:
            raise HdfcLayoutError("PDF page exceeds the local table-edge limit.")
        tables = page.find_tables()
        if len(tables) != 1 or not tables[0].rows:
            raise HdfcLayoutError("The HDFC table is missing or ambiguous on a continuation page.")
        table = tables[0]
        header = has_header(table.extract()[0])
        index = 1 if header else 0
        if index >= len(table.rows) or (not self.page_count and not header):
            raise HdfcLayoutError("The first HDFC page needs a recognized table header.")
        # With no interior row rules this is the full transaction body. Later
        # phantom table rows can encompass the summary: never use table.bbox.
        body = table.rows[index]
        if len(body.cells) != 7 or any(cell is None for cell in body.cells):
            raise HdfcLayoutError("The HDFC table does not have seven intact columns.")
        columns = [cell[0] for cell in body.cells] + [body.cells[-1][2]]
        if self.columns is not None and (abs(page.width - self.size[0]) > 1
                                         or abs(page.height - self.size[1]) > 1
                                         or any(abs(a - b) > 1 for a, b in zip(columns, self.columns))):
            raise HdfcLayoutError("HDFC continuation columns changed; review this layout locally.")
        self.columns, self.size = columns, (page.width, page.height)
        words = page.extract_words()
        furniture = "\n".join(word_lines([w for w in words
            if w["bottom"] < table.rows[0].bbox[1] or w["top"] > body.bbox[3]]))
        if not re.search(r"\bHDFC\s*BANK\s*LIMITED\b", furniture, re.I):
            raise HdfcLayoutError("HDFC institution identification changed between pages.")
        self._metadata(words, table.rows[0].bbox[1])
        top, bottom = body.bbox[1], body.bbox[3]
        inside = [w for w in words if top <= (w["top"] + w["bottom"]) / 2 < bottom
                  and columns[0] <= (w["x0"] + w["x1"]) / 2 < columns[-1]]
        side = [w for w in words if top <= (w["top"] + w["bottom"]) / 2 < bottom
                and not columns[0] <= (w["x0"] + w["x1"]) / 2 < columns[-1]]
        if side:
            raise HdfcLayoutError("Unexpected HDFC content beside the table requires review.")

        def column(word):
            x = (word["x0"] + word["x1"]) / 2
            return next(i for i in range(7) if columns[i] <= x < columns[i + 1])

        # Refuse cross-boundary tokens. Some native PDFs print narration into
        # unused reference-column padding: retain the whole word only when a
        # separate reference on the same baseline proves a non-overlapping gap.
        for word in inside:
            i = column(word)
            if word["x0"] < columns[i] - 1 or word["x1"] > columns[i + 1] + 1:
                references = [w for w in inside if column(w) == 2 and abs(w["top"] - word["top"]) < 2]
                safe_padding = (i == 1 and word["x0"] >= columns[1] - 1 and references
                                and word["x1"] < min(w["x0"] for w in references))
                if not safe_padding:
                    raise HdfcLayoutError("HDFC text crosses a column boundary; review the layout.")
        anchors = sorted([w for w in inside if column(w) == 0 and DATE.fullmatch(w["text"])], key=lambda w: w["top"])
        outside_dates = [w for w in words if columns[0] <= (w["x0"] + w["x1"]) / 2 < columns[1]
                         and w["top"] > bottom and DATE.fullmatch(w["text"])]
        if not anchors or outside_dates or self.summaries:
            raise HdfcLayoutError("HDFC transaction boundaries are incomplete or inconsistent.")
        leading = [w for w in inside if w["top"] < anchors[0]["top"] - 1]
        if leading:
            if not self.rows or any(column(w) not in (1, 2) for w in leading):
                raise HdfcLayoutError("An orphan or ambiguous HDFC continuation requires review.")
            for i in (1, 2):
                extra = " ".join(word_lines([w for w in leading if column(w) == i]))
                if extra:
                    self.rows[-1]["cells"][i] += " " + extra
        page_number = self.page_count + 1
        for i, anchor in enumerate(anchors):
            end = anchors[i + 1]["top"] - 1 if i + 1 < len(anchors) else bottom
            group = [w for w in inside if anchor["top"] - 1 <= w["top"] < end]
            cells = [" ".join(word_lines([w for w in group if column(w) == j])) for j in range(7)]
            cells[0], cells[3] = self._date(cells[0], True), self._date(cells[3])
            self.rows.append({"page": page_number, "cells": cells})
        self._summary(words, bottom)
        self.page_count += 1

    def finish(self):
        if not self.summaries:
            raise HdfcLayoutError("The final HDFC summary is missing; completeness cannot be verified.")
        if len(set(self.summaries)) != 1:
            raise HdfcLayoutError("HDFC statement summaries conflict.")
        summary = self.summaries[0]
        previous = summary[0]
        totals, counts = [0, 0], [0, 0]
        for row in self.rows:
            cells = row["cells"]
            if any("|" in cell or len(cell) > (16000 if i == 1 else 512) for i, cell in enumerate(cells)):
                raise HdfcLayoutError("A HDFC cell contains unsupported or excessive content.")
            try:
                debit = self.parse_money(cells[4], self.metadata["currency"], allow_empty=True) or 0
                credit = self.parse_money(cells[5], self.metadata["currency"], allow_empty=True) or 0
                balance = self.parse_money(cells[6], self.metadata["currency"])
            except ValueError:
                raise HdfcLayoutError("A HDFC monetary cell is invalid.") from None
            if not cells[1].strip() or debit < 0 or credit < 0 or (debit > 0) == (credit > 0):
                raise HdfcLayoutError("A HDFC movement has missing narration or ambiguous debit/credit values.")
            if previous - debit + credit != balance:
                raise HdfcLayoutError("HDFC running balances do not reconcile; review the source rows.")
            previous = balance
            totals[0] += debit
            totals[1] += credit
            counts[0] += debit > 0
            counts[1] += credit > 0
        if tuple(counts) != summary[1:3] or tuple(totals) != summary[3:5] or previous != summary[5]:
            raise HdfcLayoutError("HDFC extracted movements do not match the printed summary.")
        metadata = ["Bank: HDFC BANK LIMITED", "Currency: " + self.metadata["currency"],
                    "Statement Period: " + self.metadata["period"][0] + " to " + self.metadata["period"][1]]
        if self.metadata.get("account"):
            digits = re.sub(r"\D", "", self.metadata["account"])
            if len(digits) >= 4:
                metadata.append("Account: XXXX" + digits[-4:])
        if self.metadata.get("kind"):
            metadata.append("Account Type: " + self.metadata["kind"])
        if summary:
            # Use declared amounts, never derive an opening balance from rows.
            exponent = len(str(self.parse_money("1.0", self.metadata["currency"]))) - 1
            for name, value in [("Opening", summary[0]), ("Closing", summary[5])]:
                absolute = str(abs(value)).zfill(exponent + 1)
                amount = (absolute[:-exponent] + "." + absolute[-exponent:]) if exponent else absolute
                metadata.append(name + " Balance: " + ("-" if value < 0 else "") + amount)
        pages = [[*metadata, HEADER] for _ in range(self.page_count)]
        for row in self.rows:
            pages[row["page"] - 1].append(" | ".join(row["cells"]))
        return ["\n".join(page) for page in pages]
