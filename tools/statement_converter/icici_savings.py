"""Native-text ICICI Savings ledger reader based on labelled column geometry."""

from bisect import bisect_right
from datetime import date
import re

from .hdfc_savings import word_lines

PROFILE = "icici-savings-columns-v1"
MODE_PROFILE = "icici-savings-mode-columns-v1"
LOCAL_PROFILE = "icici-savings"
LAYOUT_PROFILES = (PROFILE, MODE_PROFILE)
LEGACY = {
    "sno": "serial", "transactiondate": "date", "chequenumber": "reference",
    "transactionremarks": "description", "withdrawalamountinr": "debit",
    "depositamountinr": "credit", "balanceinr": "balance",
}
MODE_COLUMNS = {
    "date": "date", "mode": "mode", "particulars": "description",
    "deposits": "credit", "withdrawals": "debit", "balance": "balance",
}
DIAGNOSTIC_COLUMNS = {
    "serial": "Serial number", "date": "Date", "reference": "Reference", "mode": "Mode",
    "description": "Particulars", "debit": "Withdrawals", "credit": "Deposits", "balance": "Balance",
}
CANONICAL_HEADER = "Date | Reference | Description | Debit | Credit | Balance"
SAVINGS_HEADING = re.compile(
    r"Statement\s+of\s+Transactions\s+in\s+Savings?\s+Account\s+(?:(?:no\.?|number)\s*[:.]?\s*)?"
    r"([X*\d]+)\s+in\s+INR\s+for\s+the\s+period\s+"
    r"([A-Za-z]+\s+\d{1,2},?\s+\d{4})\s*(?:-|–|to)\s*"
    r"([A-Za-z]+\s+\d{1,2},?\s+\d{4})",
    re.I,
)
BANK_MARKER = re.compile(r"\bICICI\s+Bank\b|\b(?:icicibank\.com|icici\.bank\.in)\b", re.I)
CONTACT_FOOTER = re.compile(r"^(?:www\.)?(?:icicibank\.com|icici\.bank\.in)\s+Dial\s+your\s+Bank\b", re.I)
LEGEND = re.compile(r"Legends?\s+for\s+transactions\s+in\s+your\s+Account\s+Statement", re.I)
PAGE_NUMBER = re.compile(r"\bPage\s+(\d+)\s+of\s+(\d+)\b", re.I)
ROW_DATE = re.compile(r"(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})\Z")
MONTHS = "january february march april may june july august september october november december".split()


class IciciLayoutError(ValueError):
    """Content-free errors for strict local conversion."""

    def __init__(self, message, *columns):
        super().__init__(message)
        self.columns = columns


def header_map(labels):
    normalized = [re.sub(r"[^a-z]", "", (label or "").lower()) for label in labels]
    for mapping in (LEGACY, MODE_COLUMNS):
        if len(normalized) == len(mapping) and set(normalized) == set(mapping):
            return tuple(mapping[label] for label in normalized)
    return None


def statement_date(value):
    month, day, year = value.replace(",", "").lower().split()
    index = next((i for i, name in enumerate(MONTHS, 1) if month in (name, name[:3])), 0)
    return date(int(year), index, int(day)).isoformat()


def ruled_header(page, layout):
    if len(page.edges) > 5000:
        raise IciciLayoutError("PDF page exceeds the local table-edge limit.")
    matches = []
    for table in page.find_tables():
        if len(table.columns) != len(layout):
            continue
        row = table.extract()[0]
        fields = header_map(row)
        if fields and set(fields) == set(layout.values()):
            bands = tuple((left, right) for left, _, right, _ in (column.bbox for column in table.columns))
            matches.append((table.rows[0].bbox, bands, fields))
    if len(matches) > 1:
        raise IciciLayoutError("Multiple ICICI transaction tables on one page require review.")
    return next(iter(matches), None)


def legacy_header(page):
    return ruled_header(page, LEGACY)


def mode_header(page):
    """Use explicit header cells, including gutter-separated filled boxes."""
    header = ruled_header(page, MODE_COLUMNS)
    if header:
        return header
    words = page.extract_words()
    bands_by_height = {}
    for rect in page.rects:
        if rect.get("fill") and 5 <= rect["bottom"] - rect["top"] <= 36 and rect["width"] >= 18:
            key = round(rect["top"]), round(rect["bottom"])
            bands_by_height.setdefault(key, []).append(rect)
    matches = []
    for group in bands_by_height.values():
        if len(group) != len(MODE_COLUMNS):
            continue
        boxes = sorted(group, key=lambda box: box["x0"])
        if any(not -0.5 <= right["x0"] - left["x1"] <= 6 for left, right in zip(boxes, boxes[1:])):
            continue
        labels = [" ".join(word_lines([word for word in words
                  if box["x0"] <= word["x0"] and word["x1"] <= box["x1"] + 1
                  and box["top"] - 1 <= word["top"] and word["bottom"] <= box["bottom"] + 1]))
                  for box in boxes]
        fields = header_map(labels)
        if not fields or set(fields) != set(MODE_COLUMNS.values()):
            continue
        left, right = boxes[0]["x0"], boxes[-1]["x1"]
        separators = [left, *((a["x1"] + b["x0"]) / 2 for a, b in zip(boxes, boxes[1:])), right]
        bounds = (left, min(box["top"] for box in boxes), right, max(box["bottom"] for box in boxes))
        matches.append((bounds, tuple(zip(separators, separators[1:])), fields))
    if len(matches) > 1:
        raise IciciLayoutError("Multiple ICICI transaction tables on one page require review.")
    return next(iter(matches), None)


def row_rules(page, left, right, start):
    """Find horizontal row rules spanning the labelled table, including segmented rules."""
    lines = {}
    for edge in page.edges:
        if edge["orientation"] == "h" and edge["top"] >= start - 2:
            lines.setdefault(round(edge["top"], 1), []).append((edge["x0"], edge["x1"]))
    result = []
    width = right - left
    for top, spans in sorted(lines.items()):
        covered = 0
        end = left
        for lo, hi in sorted(spans):
            lo, hi = max(lo, end, left), min(hi, right)
            if hi > lo:
                covered += hi - lo
                end = hi
        if covered >= width * 0.94 and (not result or top - result[-1] > 1):
            result.append(top)
    return result


def footer_start(page, start):
    lines = page.extract_text_lines()
    for index, line in enumerate(lines):
        if line["top"] <= start:
            continue
        text = line["text"].strip()
        if CONTACT_FOOTER.match(text):
            return line["top"]
        if (re.fullmatch(r"Sincer(?:e)?ly,?", text, re.I) and index + 1 < len(lines)
                and re.fullmatch(r"Team ICICI Bank", lines[index + 1]["text"].strip(), re.I)):
            return line["top"]
    return page.height


class IciciSavingsReader:
    profile = PROFILE
    find_header = staticmethod(legacy_header)
    find_other_header = staticmethod(mode_header)

    @classmethod
    def start(cls, page, text, parse_money, parse_date):
        heading = SAVINGS_HEADING.search(text)
        if not heading:
            return None
        header = cls.find_header(page)
        if not header:
            return None
        furniture = "\n".join(word_lines([word for word in page.extract_words() if word["bottom"] < header[0][1]]))
        heading = SAVINGS_HEADING.search(furniture)
        if not heading:
            return None
        return cls(heading, header, parse_money, parse_date)

    def __init__(self, heading, header, parse_money, parse_date):
        self.parse_money, self.parse_date = parse_money, parse_date
        self.account = heading[1].upper()
        try:
            self.start_date, self.end_date = statement_date(heading[2]), statement_date(heading[3])
        except ValueError:
            raise IciciLayoutError("The ICICI statement period is invalid.") from None
        if self.start_date > self.end_date:
            raise IciciLayoutError("The ICICI statement period is invalid.")
        self.first_header = header
        self.bands = self.fields = None
        self.previous_balance = None
        self.last_movement_balance = None
        self.opening_balance = None
        self.closing_balance = None
        self.previous_date = None
        self.movement_count = 0
        self.total_debits = self.total_credits = 0
        self.ledger_ended = False
        self.bank_seen = False
        self.legend_seen = False
        self.page_totals = set()
        self.pages = []

    def consume(self, page):
        words = page.extract_words()
        lines = word_lines(words)
        text = "\n".join(lines)
        page_number = len(self.pages) + 1
        header = self.first_header if page_number == 1 else self.find_header(page)
        if not header and self.find_other_header(page):
            raise IciciLayoutError("The ICICI transaction header changes to a different layout.")
        if not header and any(LEGEND.fullmatch(line.strip()) for line in lines):
            date_pattern = r"\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})\b"
            if re.search(date_pattern, text):
                raise IciciLayoutError("ICICI legend page also contains possible transaction dates.")
            self.bank_seen |= bool(BANK_MARKER.search(text))
            self.check_page_number(text, page_number)
            self.legend_seen = True
            self.pages.append([])
            return
        if self.legend_seen:
            raise IciciLayoutError("Unexpected ICICI page after the transaction legend.")

        if header:
            box, self.bands, self.fields = header
            start = box[3]
        else:
            if page.width != self.width or page.height != self.height:
                raise IciciLayoutError("ICICI continuation page geometry changed without a header.")
            start = 0
        self.width, self.height = page.width, page.height
        left, right = self.bands[0][0], self.bands[-1][1]
        end = footer_start(page, start)
        rules = [rule for rule in row_rules(page, left, right, start) if rule < end]
        if header and (not rules or abs(rules[0] - start) > 2):
            rules.insert(0, start)
        if self.profile == MODE_PROFILE and not header:
            rules = self.continuation_rules(words, rules)
        if self.profile == MODE_PROFILE:
            cutoff = self.total_row_start(words, rules, end)
            if cutoff is not None:
                words = [word for word in words if word["top"] < cutoff]
                rules = [rule for rule in rules if rule < cutoff] + [cutoff]
                self.ledger_ended = True
        if len(rules) < 2 and not self.ledger_ended:
            raise IciciLayoutError("ICICI transaction row boundaries could not be verified.")

        above = "\n".join(word_lines([word for word in words if word["bottom"] < rules[0]]))
        repeated = list(SAVINGS_HEADING.finditer(above))
        for match in repeated:
            try:
                same_period = (statement_date(match[2]), statement_date(match[3])) == (self.start_date, self.end_date)
            except ValueError:
                same_period = False
            if match[1].upper() != self.account or not same_period:
                raise IciciLayoutError("ICICI account or statement period changes between pages.")
        rows = self.read_rows(words, rules)
        furniture = above
        if not self.ledger_ended:
            furniture += "\n" + "\n".join(word_lines([word for word in words if word["top"] >= rules[-1]]))
        self.bank_seen |= bool(BANK_MARKER.search(furniture))
        self.check_page_number(furniture, page_number)
        # A date outside the last rule of an open ledger may be a lost movement.
        date_band = self.bands[self.fields.index("date")]
        if not self.ledger_ended and any(
                date_band[0] <= w["x0"] < date_band[1] and w["top"] >= rules[-1]
                and ROW_DATE.fullmatch(w["text"]) for w in words):
            raise IciciLayoutError("A dated ICICI row lies outside the verified transaction table.")
        self.pages.append(rows)

    def check_page_number(self, furniture, page_number):
        for match in PAGE_NUMBER.finditer(furniture):
            if int(match[1]) != page_number:
                raise IciciLayoutError("ICICI printed page numbering indicates a missing or reordered page.")
            self.page_totals.add(int(match[2]))

    def continuation_rules(self, words, rules):
        left, right = self.bands[self.fields.index("date")]
        anchors = [w["top"] for w in words if left <= w["x0"] < right and ROW_DATE.fullmatch(w["text"])]
        desc_left, desc_right = self.bands[self.fields.index("description")]
        anchors.extend(w["top"] for w in words if desc_left <= w["x0"] < desc_right and w["text"].upper() == "TOTAL")
        if not anchors:
            raise IciciLayoutError("A headerless ICICI page has no dates or TOTAL in the expected columns.")
        first = bisect_right(rules, min(anchors)) - 1
        if first < 0:
            raise IciciLayoutError("The first row on an ICICI continuation page lacks a boundary.")
        # Earlier occupied strips could be orphan narration or damaged rows.
        # Accept only recognizable page furniture before the first dated row.
        if first:
            prefix = word_lines([w for w in words if rules[0] <= w["top"] < rules[first]
                                 and self.bands[0][0] <= w["x0"] < self.bands[-1][1]])
            if any(not PAGE_NUMBER.search(line) and not BANK_MARKER.fullmatch(line.strip()) for line in prefix):
                raise IciciLayoutError("Unverified content precedes the first ICICI continuation row.")
        return rules[first:]

    def total_row_start(self, words, rules, end):
        """Locate TOTAL in the table before its cells can affect movement parsing."""
        if not rules:
            return None
        bands = dict(zip(self.fields, self.bands))
        table_words = [word for word in words if self.bands[0][0] <= word["x0"] < self.bands[-1][1]
                       and rules[0] <= word["top"] < end]

        def in_column(word, name):
            left, right = bands[name]
            return left <= word["x0"] < right

        markers = sorted((word for word in table_words if in_column(word, "description")
                          and word["text"].upper() == "TOTAL"), key=lambda word: word["top"])
        for marker in markers:
            top = marker["top"]
            line = [word for word in table_words if abs(word["top"] - top) <= 3]
            if any(in_column(word, "date") or (word is not marker and in_column(word, "description"))
                   for word in line):
                continue
            line_start = min(word["top"] for word in line)
            prior_rule = rules[bisect_right(rules, top) - 1]
            if not any(prior_rule <= word["top"] < line_start for word in table_words):
                return prior_rule
            # Without a separator, both amount columns distinguish the footer
            # from a standalone TOTAL on a wrapped narration line.
            if all(any(in_column(word, name) for word in line) for name in ("debit", "credit")):
                return line_start
        return None

    def read_rows(self, words, rules):
        rows = []
        balance_only = False
        groups = [[] for _ in rules[1:]]
        for word in words:
            if self.bands[0][0] <= word["x0"] < self.bands[-1][1]:
                row_index = bisect_right(rules, word["top"]) - 1
                if 0 <= row_index < len(groups):
                    groups[row_index].append(word)
        for row_number, group in enumerate((group for group in groups if group), 1):
            try:
                cells = self.read_cells(group)
                if self.profile == MODE_PROFILE and self.matches_unlabelled_totals(cells):
                    self.ledger_ended = True
                    break
                marker = cells["description"]
                if not cells.get("serial") and re.fullmatch(r"[BC]\s*/\s*F|Closing Balance", marker, re.I):
                    self.read_balance_row(cells)
                    balance_only = True
                else:
                    rows.append(self.read_movement(cells))
            except IciciLayoutError as error:
                raise IciciLayoutError(self.row_diagnostic(error, row_number, group)) from None
        if not rows and not (self.profile == MODE_PROFILE and (balance_only or self.ledger_ended) and self.movement_count):
            raise IciciLayoutError("No movements found on an ICICI transaction page.")
        return rows

    def matches_unlabelled_totals(self, cells):
        """Recognize a recap whose label is missing or sits left of Particulars."""
        mode = "".join(cells["mode"].split()).upper()
        if cells["date"] or mode not in ("", "TOTAL") or not self.total_debits or not self.total_credits:
            return False
        try:
            debit, credit, balance = (self.parse_money(cells[field], "INR") for field in ("debit", "credit", "balance"))
        except ValueError:
            return False
        return (debit, credit, balance) == (self.total_debits, self.total_credits, self.previous_balance)

    def read_cells(self, group):
        cells = {}
        for name, (left, right) in zip(self.fields, self.bands):
            words_in_cell = [word for word in group if left <= word["x0"] < right]
            if name in ("serial", "date", "debit", "credit", "balance") and any(
                    word["x1"] > right + 2 for word in words_in_cell):
                raise IciciLayoutError("An ICICI transaction or amount crosses its labelled column.", name)
            value = " ".join(word_lines(words_in_cell))
            if len(value) > (16000 if name == "description" else 512):
                raise IciciLayoutError("An ICICI cell contains unsupported or excessive content.", name)
            cells[name] = value
        return cells

    def row_diagnostic(self, error, row_number, group):
        top = min(word["top"] for word in group)
        position = round(top * 100 / self.height)
        details = [str(error), f"Table row {row_number} on this page, about {position}% down from the top."]
        bands = dict(zip(self.fields, self.bands))
        counts = {name: len(word_lines([word for word in group if left <= word["x0"] < right]))
                  for name, (left, right) in bands.items()}
        for name in error.columns:
            count = counts[name]
            details.append(f"{DIAGNOSTIC_COLUMNS[name]}: {count} text {'line' if count == 1 else 'lines'}.")
        if not counts["date"]:
            occupied = ", ".join(DIAGNOSTIC_COLUMNS[name] for name, count in counts.items() if count)
            details.append(f"Columns with text: {occupied}.")
        left, right = bands["description"]
        if any(word["text"].upper() == "TOTAL" and left <= word["x0"] < right for word in group):
            details.append("TOTAL seen in Particulars.")
        return " ".join(details)

    def read_amount(self, cells, name, *, allow_empty=False):
        try:
            return self.parse_money(cells[name], "INR", allow_empty=allow_empty)
        except ValueError:
            raise IciciLayoutError("An ICICI monetary cell is invalid.", name) from None

    def read_balance_row(self, cells):
        if self.closing_balance is not None:
            raise IciciLayoutError("Additional ICICI balance evidence appears after the closing balance.", "balance")
        try:
            booking_date = self.parse_date(cells["date"].replace(".", "/")) if cells["date"] else None
        except ValueError:
            raise IciciLayoutError("An ICICI carried balance date is invalid.", "date") from None
        balance = self.read_amount(cells, "balance")
        amounts = [self.read_amount(cells, field, allow_empty=True) for field in ("debit", "credit")]
        if (any(amounts) or cells.get("reference") or cells.get("mode") or
                booking_date and not self.start_date <= booking_date <= self.end_date):
            raise IciciLayoutError("An ICICI carried balance conflicts with the transaction cells.")
        if cells["description"].lower() == "closing balance":
            if self.closing_balance is not None or booking_date != self.end_date or balance != self.previous_balance:
                raise IciciLayoutError("The ICICI closing balance is ambiguously dated or does not reconcile.", "date", "balance")
            self.closing_balance = cells["balance"]
            return
        if self.previous_balance is None and cells["description"][0].upper() == "B":
            if booking_date == self.start_date or (self.profile == MODE_PROFILE and not self.pages):
                self.opening_balance = cells["balance"]
            if self.profile == MODE_PROFILE:
                self.previous_date = booking_date
            self.previous_balance = balance
        elif balance != self.previous_balance:
            raise IciciLayoutError("ICICI carried balances do not reconcile across pages.", "balance")

    def read_movement(self, cells):
        if self.closing_balance is not None:
            raise IciciLayoutError("An ICICI movement appears after the closing balance.")
        if "serial" in cells:
            serial = cells["serial"]
            if not re.fullmatch(r"[0-9]{1,9}", serial) or int(serial) != self.movement_count + 1:
                raise IciciLayoutError("ICICI transaction serial numbers are missing or out of sequence.", "serial")
        if not cells["date"]:
            raise IciciLayoutError("An ICICI transaction row is missing its date.", "date")
        try:
            booking_date = self.parse_date(cells["date"].replace(".", "/"))
        except ValueError:
            raise IciciLayoutError("An ICICI transaction date is invalid.", "date") from None
        debit = self.read_amount(cells, "debit", allow_empty=True) or 0
        credit = self.read_amount(cells, "credit", allow_empty=True) or 0
        balance = self.read_amount(cells, "balance")
        if not self.start_date <= booking_date <= self.end_date:
            raise IciciLayoutError("An ICICI transaction date is outside the declared statement period.", "date")
        if self.profile == MODE_PROFILE and self.previous_date and booking_date < self.previous_date:
            raise IciciLayoutError("ICICI transaction dates go backward in the ledger.", "date")
        if not cells["description"]:
            raise IciciLayoutError("An ICICI transaction row is missing its description.", "description")
        if debit < 0 or credit < 0 or (debit > 0) == (credit > 0):
            raise IciciLayoutError("An ICICI transaction has ambiguous debit and credit cells.", "debit", "credit")
        if self.previous_balance is not None and self.previous_balance - debit + credit != balance:
            raise IciciLayoutError("ICICI running balances do not reconcile across the transaction rows.", "balance")
        self.movement_count += 1
        self.total_debits += debit
        self.total_credits += credit
        self.previous_date = booking_date
        self.previous_balance = balance
        self.last_movement_balance = cells["balance"]
        reference = cells.get("reference", "")
        if reference in ("-", "—"):
            reference = ""
        row = [booking_date, reference, cells["description"], cells["debit"], cells["credit"], cells["balance"]]
        if self.profile == MODE_PROFILE:
            row.append(cells["mode"])
        return "\t".join(row)

    def finish(self, pdf_page_count=None):
        page_count = pdf_page_count if pdf_page_count is not None else len(self.pages)
        if not self.bank_seen or not self.movement_count:
            raise IciciLayoutError("ICICI Savings institution and transaction evidence could not be verified.")
        if self.profile == MODE_PROFILE and not self.page_totals:
            raise IciciLayoutError("The ICICI Savings PDF has no verified printed page count.")
        if self.page_totals and self.page_totals != {page_count}:
            raise IciciLayoutError("ICICI printed page count does not match the PDF.")
        digits = re.sub(r"\D", "", self.account)
        metadata = ["Bank: ICICI Bank", "Account Type: savings", "Currency: INR",
                    f"Statement Period: {self.start_date} to {self.end_date}"]
        if len(digits) >= 4:
            metadata.append("Account: XXXX" + digits[-4:])
        if self.opening_balance is not None:
            metadata.append("Opening Balance: " + self.opening_balance)
        closing = self.closing_balance if not self.ledger_ended else self.last_movement_balance
        if closing is not None:
            metadata.append("Closing Balance: " + closing)
        header = CANONICAL_HEADER + " | Mode" if self.profile == MODE_PROFILE else CANONICAL_HEADER
        pages = ["\n".join([*metadata, header, *page]) if page else "" for page in self.pages]
        return pages + [""] * (page_count - len(pages))


class IciciModeSavingsReader(IciciSavingsReader):
    profile = MODE_PROFILE
    find_header = staticmethod(mode_header)
    find_other_header = staticmethod(legacy_header)
