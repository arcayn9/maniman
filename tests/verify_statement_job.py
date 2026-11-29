"""Run synthetic HTTP and containment checks against the locally built job image."""

import argparse
from io import BytesIO
import json
from pathlib import Path
import subprocess

from helpers.hdfc_savings_pdf import render_pdf


CONTAINER_CHECK = """
import http.client, json, os, resource, socket, subprocess, sys, time
assert os.getuid() == 65532
assert resource.getrlimit(resource.RLIMIT_CORE) == (0, 0)
assert not os.access('/app', os.W_OK)
assert not os.path.exists('/var/run/docker.sock')
assert not any(key in os.environ for key in ('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'AWS_SECRET_ACCESS_KEY'))
for host in ('1.1.1.1', '169.254.169.254'):
    try:
        with socket.create_connection((host, 80), timeout=1):
            raise AssertionError('Unexpected network access')
    except OSError:
        pass

request = json.loads(sys.stdin.readline())
body = bytes.fromhex(request['body'])
started = time.monotonic()
with subprocess.Popen([sys.executable, '-m', 'services.statement_converter.job'],
                      stdout=subprocess.PIPE, stderr=subprocess.PIPE) as process:
    try:
        for _ in range(200):
            if process.poll() is not None:
                raise AssertionError(process.communicate()[1].decode())
            connection = http.client.HTTPConnection('127.0.0.1', 8080, timeout=2)
            try:
                connection.request('GET', '/ready')
                assert connection.getresponse().status == 200
                break
            except ConnectionRefusedError:
                time.sleep(.05)
            finally:
                connection.close()
        else:
            raise AssertionError('Job did not become ready')
        connection = http.client.HTTPConnection('127.0.0.1', 8080, timeout=10)
        connection.request('POST', '/convert', body=body, headers={
            'Content-Type': 'multipart/form-data; boundary=synthetic-job-test',
            'X-Maniman-Profile': 'hdfc-bank-columns-v1'
        })
        response = connection.getresponse()
        result = response.read()
        assert response.getheader('Cache-Control') == 'no-store'
        connection.close()
        stdout, stderr = process.communicate(timeout=5)
        assert process.returncode == 0
        assert not stdout and not stderr, 'Unexpected job output'
        assert 'PRIVATE_UPLOAD_CANARY' not in result.decode()
        assert not os.listdir('/tmp') and not os.listdir('/dev/shm')
        print(json.dumps({'status': response.status, 'result': json.loads(result),
                          'bytes': len(result), 'seconds': time.monotonic() - started,
                          'peakChildKiB': resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss}))
    finally:
        if process.poll() is None:
            process.kill()
"""


def form(pdf, suffix=b"", *, close=True):
    return (b'--synthetic-job-test\r\nContent-Disposition: form-data; name="statement"; '
            b'filename="PRIVATE_UPLOAD_CANARY.pdf"\r\nContent-Type: application/pdf\r\n\r\n'
            + pdf + b"\r\n" + suffix + (b"--synthetic-job-test--\r\n" if close else b""))


def verify(body):
    result = subprocess.run([
        "docker", "run", "--rm", "-i", "--network", "none", "--read-only",
        "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--memory", "1g",
        "--memory-swap", "1g", "--cpus", "0.25", "--pids-limit", "16",
        "--ulimit", "core=0", "maniman-statement-job:local", "python", "-c", CONTAINER_CHECK,
    ], input=json.dumps({"body": body.hex()}), capture_output=True, text=True, timeout=30)
    assert result.returncode == 0, result.stderr
    assert not result.stderr, result.stderr
    return json.loads(result.stdout)


def verify_password(pdf, oracle):
    from pypdf import PdfWriter

    writer = PdfWriter(clone_from=BytesIO(pdf))
    password = "PRIVATE_PASSWORD_CANARY"
    writer.encrypt(password, algorithm="AES-256")
    output = BytesIO()
    writer.write(output)
    encrypted = output.getvalue()
    result = verify(form(encrypted, b'--synthetic-job-test\r\nContent-Disposition: form-data; '
                         b'name="pdfPassword"\r\n\r\n' + password.encode() + b"\r\n"))
    assert result["status"] == 200, result
    assert password not in json.dumps(result)
    rows = result["result"]["statements"][0]["transactions"]
    assert [row["description"] for row in rows] == [row["description"] for row in oracle["transactions"]]
    rejected = verify(form(encrypted, b'--synthetic-job-test\r\nContent-Disposition: form-data; '
                           b'name="pdfPassword"\r\n\r\nwrong-password\r\n'))
    assert rejected["status"] == 422 and rejected["result"] == {"code": "pdf_open_failed"}
    print("AES-256 synthetic statement matched the oracle; a wrong password was rejected.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--password-check", action="store_true", help="Requires pypdf and cryptography.")
    args = parser.parse_args()
    fixture = Path(__file__).with_name("fixtures") / "converter" / "hdfc-savings"
    layout = json.loads((fixture / "layout.json").read_text())
    oracle = json.loads((fixture / "expected.json").read_text())
    pdf = render_pdf(layout)
    result = verify(form(pdf))
    assert result["status"] == 200, result
    rows = result["result"]["statements"][0]["transactions"]
    assert len(rows) == len(oracle["transactions"]) == 6
    for row, expected in zip(rows, oracle["transactions"]):
        for field in ("transactionDate", "valueDate", "amountMinor", "direction", "description", "runningBalanceMinor"):
            assert row[field] == expected[field], field
    print(f"HTTP oracle: six movements, {result['bytes']} bytes, "
          f"{result['seconds']:.2f}s cold process, {result['peakChildKiB']} KiB peak RSS")
    for body, status in [
        (form(b"not a PDF"), 415),
        (form(b"%PDF-1.7\ntruncated"), 422),
        (form(pdf, close=False), 400),
        (form(pdf, b'--synthetic-job-test\r\nContent-Disposition: form-data; name="unexpected"\r\n\r\nPRIVATE_UPLOAD_CANARY\r\n'), 400),
    ]:
        assert verify(body)["status"] == status
    print("Four invalid uploads rejected. One-use exit, quiet logs, read-only storage and blocked network checked.")
    if args.password_check:
        verify_password(pdf, oracle)


if __name__ == "__main__":
    main()
