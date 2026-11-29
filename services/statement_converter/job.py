"""Private, single-request HTTP adapter. The gateway supplies a bounded body."""

from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import json
import logging
import os
import re
import resource
import signal

from python_multipart import MultipartParser
from python_multipart.multipart import parse_options_header

from tools.statement_converter.converter import (
    ConversionError, PdfOpenError, UnsupportedProfileError, convert_bytes,
)

PROFILE = json.loads(Path(__file__).with_name("profile.json").read_text())
logging.disable(logging.CRITICAL)


class Rejected(ValueError):
    def __init__(self, status, code):
        self.status = status
        self.code = code


def read_form(stream, length, content_type):
    media, options = parse_options_header(content_type)
    boundary = options.get(b"boundary", b"")
    if media != b"multipart/form-data" or not re.fullmatch(rb"[a-zA-Z0-9'()+_,./:=?-]{1,70}", boundary):
        raise Rejected(400, "invalid_request")

    fields = {}
    headers = {}
    header_name, header_value = bytearray(), bytearray()
    name = None
    finished = False

    def add_header_bytes(target, data, start, end):
        if len(target) + end - start > 4096:
            raise Rejected(400, "invalid_request")
        target.extend(data[start:end])

    def header_end():
        key = bytes(header_name).lower()
        if key in headers or key not in (b"content-disposition", b"content-type"):
            raise Rejected(400, "invalid_request")
        headers[key] = bytes(header_value)
        header_name.clear()
        header_value.clear()

    def headers_finished():
        nonlocal name
        kind, params = parse_options_header(headers.get(b"content-disposition", b""))
        name = params.get(b"name")
        if kind != b"form-data" or name not in (b"statement", b"pdfPassword") or name in fields:
            raise Rejected(400, "invalid_request")
        if (b"filename" in params) != (name == b"statement"):
            raise Rejected(400, "invalid_request")
        fields[name] = bytearray()

    def part_data(data, start, end):
        field = fields[name]
        limit = PROFILE["maxPdfBytes"] if name == b"statement" else PROFILE["maxPasswordBytes"]
        if len(field) + end - start > limit:
            raise Rejected(413, "input_limit")
        field.extend(data[start:end])

    def end():
        nonlocal finished
        finished = True

    parser = MultipartParser(boundary, {
        "on_part_begin": headers.clear,
        "on_header_field": lambda *args: add_header_bytes(header_name, *args),
        "on_header_value": lambda *args: add_header_bytes(header_value, *args),
        "on_header_end": header_end,
        "on_headers_finished": headers_finished,
        "on_part_data": part_data,
        "on_end": end,
    })
    remaining = length
    while remaining:
        chunk = stream.read(min(remaining, 65536))
        if not chunk:
            raise Rejected(400, "invalid_request")
        remaining -= len(chunk)
        parser.write(chunk)
    parser.finalize()
    if not finished or b"statement" not in fields:
        raise Rejected(400, "invalid_request")
    return bytes(fields[b"statement"]), fields.get(b"pdfPassword", b"").decode("utf-8") or None


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def setup(self):
        self.request.settimeout(10)
        super().setup()

    def reply(self, status, value):
        payload = json.dumps(value, ensure_ascii=False, allow_nan=False).encode("utf-8")
        if len(payload) > PROFILE["maxResultBytes"]:
            status, payload = 422, b'{"code":"output_limit"}'
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        self.reply(200 if self.path == "/ready" else 404, {})

    def do_POST(self):
        self.server.used = True
        try:
            if self.path != "/convert" or self.headers.get("X-Maniman-Profile") != PROFILE["id"]:
                raise Rejected(422, "unsupported_profile")
            length = self.headers.get("Content-Length", "")
            if self.headers.get("Transfer-Encoding") or not re.fullmatch(r"[0-9]{1,9}", length):
                raise Rejected(400, "invalid_request")
            if int(length) > PROFILE["maxRequestBytes"]:
                raise Rejected(413, "input_limit")
            pdf, password = read_form(self.rfile, int(length), self.headers.get("Content-Type", ""))
            if not pdf.startswith(b"%PDF-"):
                raise Rejected(415, "not_pdf")
            result = convert_bytes(pdf, password=password, max_pages=PROFILE["maxPages"],
                                   required_profile=PROFILE["id"])
            self.reply(200, result)
        except Rejected as error:
            self.reply(error.status, {"code": error.code})
        except UnsupportedProfileError:
            self.reply(422, {"code": "unsupported_profile"})
        except PdfOpenError:
            self.reply(422, {"code": "pdf_open_failed"})
        except ConversionError:
            self.reply(422, {"code": "extraction_failed"})
        except ValueError:
            self.reply(400, {"code": "invalid_request"})

    def send_error(self, code, message=None, explain=None):
        self.reply(code, {"code": "invalid_request"})


class JobServer(HTTPServer):
    used = False

    def handle_error(self, *_args):
        pass


def main():
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_FSIZE, (0, 0))
    resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))
    resource.setrlimit(resource.RLIMIT_CPU, (35, 40))
    if hasattr(resource, "RLIMIT_NPROC") and os.getuid() != 0:
        resource.setrlimit(resource.RLIMIT_NPROC, (1, 1))
    signal.signal(signal.SIGALRM, lambda *_: os._exit(124))
    signal.alarm(70)
    with JobServer(("0.0.0.0", 8080), Handler) as server:
        server.timeout = 1
        while not server.used:
            server.handle_request()


if __name__ == "__main__":
    main()
