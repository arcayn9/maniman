"""Local desktop adapter for the shared strict statement converter."""

import json
import logging
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from .converter import ConversionError, IciciProfileError, PdfOpenError, UnsupportedProfileError, convert_file, write_json
from .icici_savings import LAYOUT_PROFILES, LOCAL_PROFILE, PROFILE as ICICI_PROFILE

PROFILE_PATH = Path(__file__).resolve().parents[2] / "services" / "statement_converter" / "profile.json"


def load_profile():
    return json.loads(PROFILE_PATH.read_text(encoding="utf-8"))


def load_profiles():
    hdfc = load_profile()
    icici = {**hdfc, "id": ICICI_PROFILE, "bank": "ICICI Bank",
             "layouts": LAYOUT_PROFILES, "requiredProfile": LOCAL_PROFILE}
    return {profile["id"]: profile for profile in (hdfc, icici)}


def convert_for_review(source: Path, profile_id: str, password: str | None = None) -> dict:
    """Return an exportable result only after strict layout and extraction checks."""
    profile = load_profiles().get(profile_id)
    if not profile:
        raise UnsupportedProfileError("Choose a supported bank and statement type.")
    if password and len(password.encode("utf-8")) > profile["maxPasswordBytes"]:
        raise ConversionError("The PDF password is too long.")
    result = convert_file(source, password=password, required_profile=profile.get("requiredProfile", profile_id),
                          max_pages=profile["maxPages"], max_bytes=profile["maxPdfBytes"])
    sections = result["statements"]
    if (result["source"]["profile"] not in profile.get("layouts", (profile_id,)) or
            result["source"]["extractionMethod"] != "pdf_text" or len(sections) != 1 or
            sections[0]["account"]["kind"] not in (None, "unknown", profile["statementType"].lower())):
        raise UnsupportedProfileError("The document does not match the selected bank and statement type.")
    section = sections[0]
    extraction = section["extraction"]
    issues = [*result["issues"], *extraction["issues"]]
    for row in section["transactions"]:
        issues.extend(row["issues"])
    if (extraction["status"] != "complete" or extraction["excludedRows"] or
            not section["transactions"] or any(issue["severity"] == "error" for issue in issues)):
        raise ConversionError("Conversion could not verify all statement rows.")
    return result


def save_reviewed_json(destination: Path, payload: dict) -> None:
    """Publish a complete private file without replacing an existing path."""
    try:
        with TemporaryDirectory(dir=destination.parent, prefix=".maniman-export-") as staging:
            temporary = Path(staging) / "statement.json"
            write_json(temporary, payload)
            os.link(temporary, destination)
    except FileExistsError:
        raise ConversionError("That file already exists. Choose a new filename.") from None
    except (OSError, ConversionError):
        raise ConversionError("JSON could not be saved. Choose a writable local folder and try again.") from None


def convert_job(sender, source: Path, profile_id: str, password: str | None) -> None:
    """Run in a disposable local process. Only safe messages go back to the window."""
    logging.disable(logging.CRITICAL)
    with sender:
        try:
            payload = convert_for_review(source, profile_id, password)
        except UnsupportedProfileError:
            answer = (None, "This PDF does not match the selected statement type and selectable-text layout.")
        except PdfOpenError:
            answer = (None, "Could not open the PDF. Check the file and retry with its password if protected.")
        except IciciProfileError as error:
            answer = (None, str(error))
        except (OSError, ConversionError):
            answer = (None, "Conversion failed. Check that the local PDF is readable, supported, and within the displayed limits.")
        except Exception:
            answer = (None, "Conversion failed. Check the converter setup and try again.")
        else:
            answer = (payload, "")
        data = json.dumps(answer, ensure_ascii=False, allow_nan=False).encode("utf-8")
        profile = load_profiles().get(profile_id)
        if profile and len(data) > profile["maxResultBytes"]:
            data = b'[null, "The conversion result exceeds the supported size. Try a shorter statement."]'
        try:
            sender.send_bytes(data)
        except (BrokenPipeError, EOFError):
            pass
