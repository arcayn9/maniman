"""Render invented layout instructions, without importing any production parser.

No user files are read. The PDF has vertical column rules, a header on page 1,
no horizontal transaction separators, repeated furniture and cross-page text.
Coordinates in layout.json use top-of-page points; PDF coordinates use bottom.
"""

from __future__ import annotations


def render_pdf(layout: dict) -> bytes:
    objects = [b"", b"", b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    page_ids = []

    def literal(value):
        return value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    for number, page in enumerate(layout["pages"], 1):
        commands = []

        def text(x, top, value, size=8):
            commands.append(f"BT /F1 {size} Tf {x} {842 - top} Td ({literal(value)}) Tj ET")

        xs = [x + page.get("columnOffset", 0) for x in layout["boundaries"]]
        for i, value in enumerate(page.get("metadata", layout["metadata"])):
            text(30, 42 + i * 16, value)
        if page.get("pageStamp", True):
            text(550, 42, f"Page No : {number}")
        top, bottom = page.get("tableTop", 235), page.get("tableBottom", 620)
        header_bottom = page.get("headerBottom", top + 20)
        vertical_bottom = bottom if page.get("bodyVertical", True) else header_bottom
        if page.get("headerFills"):
            for left, right in zip(xs, xs[1:]):
                commands.append(f"0.7 g {left + 1} {842-header_bottom} {right-left-2} {header_bottom-top} re f 0 g")
        else:
            for x in xs:
                commands.append(f"{x} {842-vertical_bottom} m {x} {842-top} l S")
        rules = [] if page.get("legendOnly") else [top, bottom]
        for y in rules + ([header_bottom] if page["headers"] and not page.get("headerFills") else []) + page.get("bodyRules", []):
            commands.append(f"{xs[0]} {842-y} m {xs[-1]} {842-y} l S")
        for start, end in page.get("shadedRows", []):
            commands.append(f"0.85 g {xs[0]} {842-end} {xs[-1]-xs[0]} {end-start} re f 0 g")
        if page["headers"]:
            for x, label in zip(xs, layout["columns"]):
                for line, part in enumerate(label.split("\n")):
                    text(x + 2, top + 13 + 8 * line, part, 7)
        for segment in page["segments"]:
            for column, (x, value) in enumerate(zip(xs, segment["cells"])):
                for line, part in enumerate(value.split("\n")):
                    if part:
                        padding = page.get("columnPadding", [3] * 7)[column]
                        offset = segment.get("columnOffsets", {}).get(str(column), 0)
                        text(x + padding, segment["top"] + offset + line * 12, part)
        for line, value in enumerate(page.get("summary", [])):
            text(30, 660 + line * 14, value)
        text(30, 804, layout["footer"], 7)
        stream = "\n".join(commands).encode("ascii")
        page_id, stream_id = len(objects) + 1, len(objects) + 2
        page_ids.append(page_id)
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 638 842] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {stream_id} 0 R >>".encode()
        )
        objects.append(f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream")
    objects[0] = b"<< /Type /Catalog /Pages 2 0 R >>"
    kids = " ".join(f"{n} 0 R" for n in page_ids)
    objects[1] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>".encode()
    result = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for index, obj in enumerate(objects, 1):
        offsets.append(len(result))
        result.extend(f"{index} 0 obj\n".encode() + obj + b"\nendobj\n")
    start = len(result)
    result.extend(f"xref\n0 {len(objects)+1}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        result.extend(f"{offset:010d} 00000 n \n".encode())
    result.extend(
        f"trailer\n<< /Size {len(objects)+1} /Root 1 0 R >>\n"
        f"startxref\n{start}\n%%EOF\n".encode()
    )
    return bytes(result)
