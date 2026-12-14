# NDA Tracker v0.2.0

Windows x64 · 14 December 2026 · First stable release

**[Download the Windows installer](https://github.com/shiebin-bit/nda-tracking-dashboard/releases/download/v0.2.0/NDA-Tracker-Setup-0.2.0-x64.exe)** · [Installation and upgrade guide](https://github.com/shiebin-bit/nda-tracking-dashboard/blob/v0.2.0/docs/INSTALL.md)

NDA Tracker prepares NDA and EOI documents, stores signed copies and monitors agreement expiry on one Windows computer. The installer includes SQLite, the application runtime and a local PDF converter. A new workspace starts empty with the bundled NDA and EOI templates.

## What's new since beta.6

- **Documents** puts supplier and project search beside the most common stage filters. Save and generate controls stay within reach on desktop.
- **Template versions** stay with the draft when you reopen it, copy it or generate a batch. Older drafts without a saved selection follow the latest published version until you choose one.
- **Supplier changes** let you bring in the new profile or keep the existing document text. A warning identifies differences between the linked supplier and the recipient. Opening a linked document now prompts before discarding supplier edits.
- **Batch review** shows document references, recipients, projects and template versions before generation. Drafts hidden by filters are excluded by default.
- **Signed copies** become available after a complete PDF has been generated.
- **Settings** groups reminders, email, file names, backups and application preferences. Switching sections preserves unsaved edits. Overview counts now follow the register filters.

## Upgrade

- **v0.2.0-beta.6** — Open **Settings → Desktop workspace → Application updates** and select **Check for updates**, **Download update**, then **Install and restart**.
- **beta.5 and earlier** — Save a complete backup, quit NDA Tracker from the tray and run the installer in the existing application folder. You can upgrade directly to v0.2.0.
- **v0.2.0** — Future stable updates appear under **Settings → Application → Application updates**.

The first launch upgrades the local SQLite workspace and creates a verified safety copy under `backups/migrations`. Keep that copy for rollback. Older versions cannot open the upgraded database. Saved agreements, signed files, template history, email settings and tray preferences stay on the computer.

The Windows installer is unsigned. Check the SHA-256 file and follow your company's software approval process. The installer is the only file needed for manual setup. The blockmap and `latest.yml` support in-app updates.
