"""Launch the offline converter with python -m tools.statement_converter.gui."""

import json
import multiprocessing
from pathlib import Path
import sys

from .converter import ConversionError
from .desktop import convert_job, load_profiles, save_reviewed_json


class ConversionJob:
    def __init__(self, source, profile, password):
        context = multiprocessing.get_context("spawn")
        receiver, sender = context.Pipe(duplex=False)
        self.receiver = receiver
        self.max_result_bytes = profile["maxResultBytes"]
        self.process = context.Process(
            target=convert_job, args=(sender, source, profile["id"], password), daemon=True
        )
        try:
            self.process.start()
        except BaseException:
            receiver.close()
            raise
        finally:
            sender.close()

    def result(self):
        if self.receiver.poll():
            return json.loads(self.receiver.recv_bytes(maxlength=self.max_result_bytes))
        if not self.process.is_alive():
            raise EOFError
        return None

    def close(self):
        self.receiver.close()
        self.process.join(timeout=0.05)
        if self.process.is_alive():
            self.process.terminate()
            self.process.join(timeout=0.2)
        if self.process.is_alive():
            self.process.kill()
            self.process.join()
        self.process.close()


class ConverterWindow:
    def __init__(self, root, tk, ttk, dialogs, profiles):
        self.root = root
        self.dialogs = dialogs
        self.profiles = list(profiles.values())
        self.source = None
        self.result = None
        self.job = None

        root.title("Maniman Statement Converter")
        root.protocol("WM_DELETE_WINDOW", self.close)
        root.bind("<Escape>", lambda _event: self.cancel())

        frame = ttk.Frame(root, padding=(24, 22))
        frame.pack(expand=True, fill="both")
        frame.columnconfigure(0, weight=1)
        frame.columnconfigure(1, weight=1)
        ttk.Label(frame, text="Convert a statement", font=("TkDefaultFont", 19, "bold")).grid(
            row=0, column=0, columnspan=2, sticky="w")
        ttk.Label(frame, text="PDF conversion runs on this computer.").grid(
            row=1, column=0, columnspan=2, sticky="w", pady=(4, 18))

        ttk.Label(frame, text="Bank and statement type").grid(row=2, column=0, columnspan=2, sticky="w")
        selections = [f"{profile['bank']} — {profile['statementType']}" for profile in self.profiles]
        self.profile_picker = ttk.Combobox(frame, state="readonly", values=selections)
        self.profile_picker.current(0)
        self.profile_picker.grid(row=3, column=0, columnspan=2, sticky="ew", pady=(4, 4))
        self.limits = tk.StringVar()
        ttk.Label(frame, textvariable=self.limits).grid(
            row=4, column=0, columnspan=2, sticky="w", pady=(0, 14))
        self.profile_picker.bind("<<ComboboxSelected>>", self.change_profile)

        self.filename = tk.StringVar(value="No PDF selected")
        ttk.Label(frame, textvariable=self.filename, wraplength=300).grid(row=5, column=0, sticky="w")
        self.choose_button = ttk.Button(frame, text="Choose PDF…", command=self.choose_pdf)
        self.choose_button.grid(row=5, column=1, sticky="e")

        ttk.Label(frame, text="PDF password (optional)").grid(row=6, column=0, columnspan=2, sticky="w", pady=(12, 4))
        self.password = ttk.Entry(frame, show="•")
        self.password.grid(row=7, column=0, columnspan=2, sticky="ew")
        self.password.bind("<Return>", lambda _event: self.convert())

        actions = ttk.Frame(frame)
        actions.grid(row=8, column=0, columnspan=2, sticky="ew", pady=(14, 12))
        self.convert_button = ttk.Button(actions, text="Convert PDF", command=self.convert)
        self.convert_button.pack(side="left")
        self.cancel_button = ttk.Button(actions, text="Cancel conversion", command=self.cancel)
        self.cancel_button.pack(side="left", padx=8)

        self.status = tk.StringVar(value="Choose a statement to begin.")
        ttk.Separator(frame).grid(row=9, column=0, columnspan=2, sticky="ew", pady=(0, 12))
        self.status_label = ttk.Label(frame, textvariable=self.status, wraplength=460)
        self.status_label.grid(row=10, column=0, columnspan=2, sticky="w")
        ttk.Label(frame, text="Saved JSON contains plaintext financial data.").grid(
            row=11, column=0, sticky="w", pady=(12, 0))
        self.save_button = ttk.Button(frame, text="Save JSON As…", command=self.save)
        self.save_button.grid(row=11, column=1, sticky="e", pady=(12, 0))
        self.change_profile()
        root.update_idletasks()
        root.minsize(max(510, root.winfo_reqwidth()), root.winfo_reqheight() + 24)
        self.choose_button.focus_set()

    def change_profile(self, _event=None):
        profile = self.profiles[self.profile_picker.current()]
        self.limits.set(f"Selectable-text PDF · {profile['maxPdfBytes'] // 1048576} MiB · {profile['maxPages']} pages")
        if self.result is not None:
            self.result = None
            self.status.set("Convert the PDF using the selected statement type.")
        self.update_controls()

    def update_controls(self):
        busy = self.job is not None
        self.choose_button.configure(state="disabled" if busy else "normal")
        self.password.configure(state="disabled" if busy else "normal")
        self.profile_picker.configure(state="disabled" if busy else "readonly")
        self.convert_button.configure(state="normal" if self.source and not busy else "disabled")
        self.cancel_button.configure(state="normal" if busy else "disabled")
        self.save_button.configure(state="normal" if self.result and not busy else "disabled")

    def choose_pdf(self):
        filename = self.dialogs.askopenfilename(parent=self.root, title="Choose a statement PDF",
                                                filetypes=[("PDF statements", "*.pdf")])
        if not filename:
            return
        self.source = Path(filename)
        self.filename.set(self.source.name)
        self.password.delete(0, "end")
        self.result = None
        self.status.set("Ready to convert the selected PDF.")
        self.update_controls()

    def convert(self):
        if not self.source or self.job:
            return
        password = self.password.get() or None
        self.password.delete(0, "end")
        self.result = None
        try:
            self.job = ConversionJob(self.source, self.profiles[self.profile_picker.current()], password)
        except (OSError, RuntimeError):
            self.status.set("Could not start conversion. Check the local Python setup and retry.")
        else:
            self.status.set("Converting PDF…")
            self.root.after(50, self.poll, self.job)
        self.update_controls()

    def poll(self, job):
        if self.job is not job:
            return
        try:
            outcome = job.result()
        except (EOFError, OSError, ValueError):
            outcome = (None, "Conversion stopped before it finished. Check the local PDF and retry.")
        if outcome is None:
            self.root.after(50, self.poll, job)
            return
        self.result, message = outcome
        self.finish_job()
        if self.result is not None:
            section = self.result["statements"][0]
            count = len(section["transactions"])
            message = f"{count} transactions verified. Review account details and transactions in Maniman after saving."
            self.save_button.focus_set()
        else:
            self.password.focus_set()
        self.status.set(message)

    def finish_job(self):
        job, self.job = self.job, None
        if job:
            job.close()
        self.update_controls()

    def cancel(self):
        if self.job:
            self.finish_job()
            self.status.set("Conversion cancelled. Choose Convert PDF to retry.")
            self.convert_button.focus_set()

    def save(self):
        if self.result is None:
            return
        filename = self.dialogs.asksaveasfilename(parent=self.root, title="Save plaintext statement JSON",
                                                 initialfile="statement.json", defaultextension=".json",
                                                 filetypes=[("JSON files", "*.json")], confirmoverwrite=False)
        if not filename:
            return
        try:
            save_reviewed_json(Path(filename), self.result)
        except ConversionError as error:
            self.status.set(str(error))
        else:
            self.result = None
            self.status.set("JSON saved. Open it in Maniman’s Imports & review.")
            self.update_controls()

    def close(self):
        self.finish_job()
        self.result = None
        self.password.delete(0, "end")
        self.root.destroy()


def main():
    try:
        import tkinter as tk
        from tkinter import filedialog, ttk
    except ImportError:
        print("The desktop converter needs a Python installation with Tk support.", file=sys.stderr)
        return 1
    try:
        profiles = load_profiles()
        root = tk.Tk()
    except (OSError, ValueError, tk.TclError):
        print("The desktop converter could not open. Check the local checkout and graphical session.", file=sys.stderr)
        return 1
    ConverterWindow(root, tk, ttk, filedialog, profiles)
    root.mainloop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
