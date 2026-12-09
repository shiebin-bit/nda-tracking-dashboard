# Windows desktop preview verification

## v0.2.0-beta.6 — 9 December 2026

- 224 unit tests and the client/server production build pass. The 66 disposable SQLite integration tests also pass. Coverage includes channel selection, concurrent requests, malformed metadata, altered cached bytes, shutdown/backup ordering, missing backend, failed restart and renderer-reload quarantine.
- Browser QA with an isolated mock desktop bridge covers check/download/install controls, progress, retry, plaintext release notes and subscription cleanup at desktop and 390px widths.
- Packaged Windows fixtures exercise the actual trusted IPC, backend shutdown and verified final SQLite backup with synthetic updater/installer processes. Success, cancellation, corrupted cache and installer creation failure preserve records/history; dirty forms block installation. Successful handoff bypasses the normal `app.exit` path. A failed backend restart keeps the window disabled and exits only after confirming backend cleanup. Each fixture records zero email deliveries.
- Local NSIS compilation and release metadata/hash validation pass. The Windows release workflow additionally tests actual same-directory installation/reinstallation, shortcut targets, opted-out shortcuts, startup registration and personal-data preservation on a disposable runner.
- A complete personal SQLite backup and private-data/credential fingerprints are retained outside Git. Personal data and keys are excluded from release assets. No extra real email is sent.
- The synthetic handoff does not claim an end-to-end upgrade from a future public release. Physical reboot, company endpoint policies and a clean Windows VM remain untested. This is an unsigned Windows x64 preview.

## v0.2.0-beta.5 — 9 December 2026

- 189 unit tests, 66 disposable SQLite integration tests and the production build pass. Ten focused desktop lifecycle tests cover defaults, missing tray, exact startup path/arguments, dirty cancellation, concurrent exit requests, operation races, shutdown failures and serialized preference writes/flush.
- Browser QA with a mock desktop bridge verifies the startup checkbox, close-action selection, rejected-save feedback without changing the saved selection, unsaved local connection flag, and desktop/390px layouts.
- Actual Windows Electron testing uses an empty isolated data folder and no mail credential. Enabling startup writes the installed executable with `--background`; disabling removes the entry. The original startup state is restored.
- Window close with the default behavior hides the window while one backend remains. Reopening restores that window without starting a second backend. Complete-quit preference is persisted. Unsaved connection input produces a native confirmation; cancel preserves the input. Clean complete quit logs graceful desktop shutdown and leaves no application processes.
- The installed app code is updated only after a complete live SQLite backup. Personal records, private templates, generated/signed bytes, credentials and reminder preferences are excluded from Git and release assets.
- No database migration or extra real test email is required. Actual Windows reboot/sign-out and company application-control policies remain untested; this is an unsigned Windows x64 preview.
## v0.2.0-beta.4 — 24 November 2026

- 179 unit tests, 66 disposable SQLite integration tests and the client/server production build pass.
- Browser QA checks new paragraph/row editing, deletion after text edits, last-occurrence field cleanup, continuous-typing Undo, save, real local PDF preview, publication and copying a baked version without applying operations twice. Desktop and 390px layouts have no horizontal overflow.
- Legacy source paragraph IDs remain stable across self-closing paragraphs and nested textboxes, preserving saved draft edits. Protected ranges, revision properties, comments, notes, section paragraphs and complex tables reject structural operations.
- Independent focused review and 32 focused tests passed after correcting busy-state mutation, Undo grouping and source-ID compatibility issues.
- Existing immutable template, generated and signed bytes are protected by regression tests. Complete live SQLite backup was verified before updating; personal content and credentials are excluded from source/release assets.
- Actual converter output was inspected: synthetic structural template (1 page), personal one-page EOI (1 page), and existing NDA with minimal sample values (11 pages). The NDA source retains an inherited blank numbered page before its Schedule for that sample; existing published template bytes were not rewritten. Check final pagination with actual data.
- No additional real mail was sent. Brevo's unrecognized-IP restriction is outside this change. Clean Windows VM, company policy and physical printer testing remain outstanding.

The earlier verification record below describes the original beta.1 package.

Build: `0.2.0-beta.1`, Windows x64, 19 November 2026.

## Verified

- 135 unit tests and 49 SQLite integration tests pass; no application integration suite is skipped. Legacy PostgreSQL engine migration tests have been replaced with SQLite lifecycle coverage.
- Client and server production builds pass. Electron 45.3.4 contains Node 24.22.3 and the built-in SQLite implementation.
- Fresh workspaces have no working records, recipients, email key or enabled reminders. Two default template families are supplied.
- The packaged application generates real NDA and EOI Word/PDF files using its bundled LibreOffice distribution. Signed-file upload and repeat confirmation create exactly one NDA register entry; EOI creates none.
- Complete online backup and restore preserve document files. Restore pauses reminders and keeps the desktop credential separate. Unknown schema objects, invalid database identity and altered template bytes are rejected.
- Closing the main window leaves the local backend available through the tray; unauthenticated requests outside the desktop session receive 403.
- Generation also succeeds with the desktop child's PATH restricted to Windows System32. Windows startup registration/removal, unsaved-form protection and Windows-encrypted credential save/removal were exercised. Reminder settings stay paused after a connection change.
- Excel export downloads a workbook that reopens with the original 26 columns and the expected record count. Word/PDF download links and the same-origin PDF popup work inside Electron.
- The packaged application directory was scanned: 9,916 files (about 89 MB), including checks against the configured developer database password and Brevo key. Neither secret, any working database nor any database backup was found.
- A separate, disposable PostgreSQL 18 source was initialized with legacy migrations and synthetic suppliers, NDA/EOI documents, generated artifacts, signed copies and email ledger rows. Read-only import checks every imported column, binary digest and foreign key, preserves reference sequence gaps and CC lists, and pauses reminders only in the destination. An existing output file is refused.
- `npm audit --omit=dev` reports zero production advisories. Six moderate advisories remain in build tooling.

## Boundaries

The working Docker engine was offline during final validation. No production database was migrated, changed or included in the installer. No real email was sent. Email state-machine tests use synthetic transport; they are not a delivery receipt.

The initial independent architecture review informed the implementation. A second independent review was unavailable; it is not claimed as completed. Verification above is based on automated checks and local execution.

This preview is unsigned. It has not been tested on a clean Windows virtual machine or under the recipient company's application-control policy. Local LibreOffice output was rendered and inspected, including inherited page breaks; final contract pagination should still be reviewed before sending a document for signature. Physical printer output is not verified. Support targets Windows x64 with Windows Times New Roman available.

## Installer and release artifact

- Silent installation and subsequent installation over the same directory both exit successfully. The existing workspace database hash is unchanged by installation, and the installed backend modules match the final compiled source.
- The installed executable completes the fresh-workspace generation, signing, backup/restore and tray workflow from a path containing spaces, with its child's PATH restricted to Windows System32.
- Reopening a populated workspace after reinstall preserves its register entry, two documents, two signed files and reminder preferences. Downloaded signed-file hashes match the saved metadata.
- [GitHub CI for the desktop implementation](https://github.com/shiebin-bit/nda-tracking-dashboard/actions/runs/44445617516) passes all unit tests, SQLite integration tests and the production build.

Artifact: `NDA-Tracker-Setup-0.2.0-beta.1-x64.exe`, **394,851,742 bytes**.

SHA-256: `cf719046ad59a4f02fed48b2487a33b13e1062c6350fee9cdedb30ab5ceb3632`.
