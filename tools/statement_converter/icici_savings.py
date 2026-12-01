"""Native-text ICICI Savings ledger reader based on labelled column geometry."""

from bisect import bisect_right
from datetime import date
import re

from .hdfc_savings import word_lines

PROFILE = "icici-savings-columns-v1"
LEGACY = {
    "sno": "serial", "transactiondate": "date", "chequenumber": "reference",
    "transactionremarks": "description", "withdrawalamountinr": "debit",
    "depositamountinr": "credit", "balanceinr": "balance",
}
SCREENSHOT = {
    "date": "date", "mode": "mode", "particulars": "description",
    "deposits": "credit", "withdrawals": "debit", "balance": "balance",
}
CANONICAL_HEADER = "Date | Reference | Description | Debit | Credit | Balance"
SAVINGS_HEADING = re.compile(
    r"Statement\s+of\s+Transactions\s+in\s+Savings?\s+Account\s+(?:no\.?\s*[:.]?\s*)?"
    r"([X*\d]+)\s+in\s+INR\s+for\s+the\s+period\s+"
    r"([A-Za-z]+\s+\d{1,2},?\s+\d{4})\s*(?:-|–|to)\s*"
    r"([A-Za-z]+\s+\d{1,2},?\s+\d{4})",
    re.I,
)
BANK_MARKER = re.compile(r"\bICICI\s+Bank\b|\b(?:icicibank\.com|icici\.bank\.in)\b", re.I)
CONTACT_FOOTER = re.compile(r"^(?:www\.)?(?:icicibank\.com|icici\.bank\.in)\s+Dial\s+your\s+Bank\b", re.I)
LEGEND = re.compile(r"Legends?\s+for\s+transactions\s+in\s+your\s+Account\s+Statement", re.I)
PAGE_NUMBER = re.compile(r"\bPage\s+(\d+)\s+of\s+(\d+)\b", re.I)
MONTHS = "january february march april may june july august september october november december".split()


class IciciLayoutError(ValueError):
    """Content-free errors for strict local conversion."""


def header_map(labels):
    normalized = [re.sub(r"[^a-z]", "", (label or "").lower()) for label in labels]
    for mapping in (LEGACY, SCREENSHOT):
        if len(normalized) == len(mapping) and set(normalized) == set(mapping):
            return tuple(mapping[label] for label in normalized)
    return None


def statement_date(value):
    month, day, year = value.replace(",", "").lower().split()
    index = next((i for i, name in enumerate(MONTHS, 1) if month in (name, name[:3])), 0)
    return date(int(year), index, int(day)).isoformat()


def legacy_header(page):
    if len(page.edges) > 5000:
        raise IciciLayoutError("PDF page exceeds the local table-edge limit.")
    matches = []
    for table in page.find_tables():
        if len(table.columns) != len(LEGACY):
            continue
        row = table.extract()[0]
        fields = header_map(row)
        if fields and "serial" in fields:
            bands = tuple((left, right) for left, _, right, _ in (column.bbox for column in table.columns))
            matches.append((table.rows[0].bbox, bands, fields))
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

    @classmethod
    def start(cls, page, text, parse_money, parse_date):
        heading = SAVINGS_HEADING.search(text)
        if not heading:
            return None
        header = legacy_header(page)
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
        self.opening_balance = None
        self.serial = 0
        self.bank_seen = False
        self.legend_seen = False
        self.page_totals = set()
        self.pages = []

    def consume(self, page):
        words = page.extract_words()
        lines = word_lines(words)
        text = "\n".join(lines)
        page_number = len(self.pages) + 1
        for match in PAGE_NUMBER.finditer(text):
            if int(match[1]) != page_number:
                raise IciciLayoutError("ICICI printed page numbering indicates a missing or reordered page.")
            self.page_totals.add(int(match[2]))
        header = self.first_header if page_number == 1 else legacy_header(page)
        if not header and any(LEGEND.fullmatch(line.strip()) for line in lines):
            date_pattern = r"\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})\b"
            if re.search(date_pattern, text):
                raise IciciLayoutError("ICICI legend page also contains possible transaction dates.")
            self.bank_seen |= bool(BANK_MARKER.search(text))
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
        if len(rules) < 2:
            raise IciciLayoutError("ICICI transaction row boundaries could not be verified.")

        above = "\n".join(word_lines([word for word in words if word["bottom"] < rules[0]]))
        below = "\n".join(word_lines([word for word in words if word["top"] >= rules[-1]]))
        self.bank_seen |= bool(BANK_MARKER.search(above + "\n" + below))
        repeated = list(SAVINGS_HEADING.finditer(above))
        for match in repeated:
            try:
                same_period = (statement_date(match[2]), statement_date(match[3])) == (self.start_date, self.end_date)
            except ValueError:
                same_period = False
            if match[1].upper() != self.account or not same_period:
                raise IciciLayoutError("ICICI account or statement period changes between pages.")
        if re.search(r"\b\d{1,4}[./-]\d{1,2}[./-]\d{2,4}\b", below):
            # A dated row beyond the last separator must not disappear.
            date_band = self.bands[self.fields.index("date")]
            if any(date_band[0] <= w["x0"] < date_band[1] and w["top"] >= rules[-1]
                   and re.fullmatch(r"\d{1,4}[./-]\d{1,2}[./-]\d{2,4}", w["text"]) for w in words):
                raise IciciLayoutError("A dated ICICI row lies outside the verified transaction table.")
        self.pages.append(self.read_rows(words, rules))

    def read_rows(self, words, rules):
        rows = []
        groups = [[] for _ in rules[1:]]
        for word in words:
            if self.bands[0][0] <= word["x0"] < self.bands[-1][1]:
                row_index = bisect_right(rules, word["top"]) - 1
                if 0 <= row_index < len(groups):
                    groups[row_index].append(word)
        for group in groups:
            if not group:
                continue
            cells = {}
            for name, (left, right) in zip(self.fields, self.bands):
                words_in_cell = [w for w in group if left <= w["x0"] < right]
                if name in ("serial", "date", "debit", "credit", "balance") and any(
                        word["x1"] > right + 2 for word in words_in_cell):
                    raise IciciLayoutError("An ICICI transaction or amount crosses its labelled column.")
                cells[name] = " ".join(word_lines(words_in_cell))
            if any(len(value) > (16000 if key == "description" else 512)
                   for key, value in cells.items()):
                raise IciciLayoutError("An ICICI cell contains unsupported or excessive content.")
            if not cells["serial"] and re.fullmatch(r"[BC]\s*/\s*F", cells["description"], re.I):
                self.read_carry(cells)
            else:
                rows.append(self.read_movement(cells))
        if not rows:
            raise IciciLayoutError("No movements found on an ICICI transaction page.")
        return rows

    def read_carry(self, cells):
        try:
            booking_date = self.parse_date(cells["date"].replace(".", "/")) if cells["date"] else None
            balance = self.parse_money(cells["balance"], "INR")
            amounts = [self.parse_money(cells[field], "INR", allow_empty=True) for field in ("debit", "credit")]
        except ValueError:
            raise IciciLayoutError("An ICICI carried balance is invalid.") from None
        if (any(amounts) or cells["reference"] or
                booking_date and not self.start_date <= booking_date <= self.end_date):
            raise IciciLayoutError("An ICICI carried balance conflicts with the transaction cells.")
        if self.previous_balance is None and cells["description"][0].upper() == "B":
            if booking_date == self.start_date:
                self.opening_balance = cells["balance"]
            self.previous_balance = balance
        elif balance != self.previous_balance:
            raise IciciLayoutError("ICICI carried balances do not reconcile across pages.")

    def read_movement(self, cells):
        serial = cells["serial"]
        if not re.fullmatch(r"[0-9]{1,9}", serial) or int(serial) != self.serial + 1:
            raise IciciLayoutError("ICICI transaction serial numbers are missing or out of sequence.")
        try:
            booking_date = self.parse_date(cells["date"].replace(".", "/"))
            debit = self.parse_money(cells["debit"], "INR", allow_empty=True) or 0
            credit = self.parse_money(cells["credit"], "INR", allow_empty=True) or 0
            balance = self.parse_money(cells["balance"], "INR")
        except ValueError:
            raise IciciLayoutError("An ICICI date or monetary cell is invalid.") from None
        if not self.start_date <= booking_date <= self.end_date:
            raise IciciLayoutError("An ICICI transaction date is outside the declared statement period.")
        if not cells["description"] or debit < 0 or credit < 0 or (debit > 0) == (credit > 0):
            raise IciciLayoutError("An ICICI row has missing remarks or ambiguous debit and credit cells.")
        if self.previous_balance is not None and self.previous_balance - debit + credit != balance:
            raise IciciLayoutError("ICICI running balances do not reconcile across the transaction rows.")
        self.serial += 1
        self.previous_balance = balance
        reference = cells["reference"] if cells["reference"] not in ("-", "—") else ""
        return "\t".join((booking_date, reference, cells["description"], cells["debit"],
                           cells["credit"], cells["balance"]))

    def finish(self):
        if not self.bank_seen or not self.serial:
            raise IciciLayoutError("ICICI Savings institution and transaction evidence could not be verified.")
        if self.page_totals and self.page_totals != {len(self.pages)}:
            raise IciciLayoutError("ICICI printed page count does not match the PDF.")
        digits = re.sub(r"\D", "", self.account)
        metadata = ["Bank: ICICI Bank", "Account Type: savings", "Currency: INR",
                    f"Statement Period: {self.start_date} to {self.end_date}"]
        if len(digits) >= 4:
            metadata.append("Account: XXXX" + digits[-4:])
        if self.opening_balance is not None:
            metadata.append("Opening Balance: " + self.opening_balance)
        return ["\n".join([*metadata, CANONICAL_HEADER, *page]) if page else "" for page in self.pages]
