# NDA Tracker v0.6.0 for Windows x64

[Download the Windows installer](https://github.com/shiebin-bit/nda-tracking-dashboard/releases/download/v0.6.0/NDA-Tracker-Setup-0.6.0-x64.exe) · [Verify the checksum](https://github.com/shiebin-bit/nda-tracking-dashboard/releases/download/v0.6.0/NDA-Tracker-Setup-0.6.0-x64.exe.sha256)

## Prepare templates from ordinary agreements

In **Templates → New template**, import a DOCX, compare two Word documents, or duplicate a published template. You can use a completed agreement without adding special markers. Select the original supplier or project to focus the suggestions. The comparison file is processed in memory only.

Review suggested fields alongside the document text. Check individual occurrences, select missed phrases, undo or redo changes, and preview the saved draft with a different supplier. Confirmed labels can be reused through **Settings → Template intelligence**. Detection runs locally without cloud AI or an API key.

## Update an existing template

Choose **Update from file** and a published reference version. Check inherited fields and missing matches before replacing the working draft. Existing published versions, signed copies and generated documents are preserved.

## PDF forms and review limits

Blank PDF text inputs can be mapped automatically. Mapped values use the existing PDF position editor. Use manual positioning for static PDFs. OCR and cloud processing are not included.

Always review every page before publishing. Word checks flag recognized original text that remains in common document parts. They can miss images, hidden data and previously unidentified values.

## Upgrade

SQLite schema 5 adds local preferences and the field dictionary. A verified migration backup is created before upgrading an earlier database. Keep it for rollback. The upgraded database needs v0.6.0 or later. The Windows installer remains unsigned. See the [installation guide](https://github.com/shiebin-bit/nda-tracking-dashboard/blob/v0.6.0/docs/INSTALL.md).
