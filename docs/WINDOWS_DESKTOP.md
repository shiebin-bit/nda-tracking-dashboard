# Windows desktop edition

Each Windows user has an independent workspace. The complete x64 installer includes the application runtime, SQLite support and LibreOffice conversion files. End users do not install Docker, Node.js, PostgreSQL, MySQL or Microsoft Office.

## Install and start

1. Download `NDA-Tracker-Setup-<version>-x64.exe` from the project's GitHub Releases page, together with its SHA-256 file.
2. Run the installer and choose the installation directory. The normal per-user installation does not need an administrator account; company application-control policies can still require IT approval.
3. Open **NDA Tracker** from the desktop or Start menu. A fresh installation has no supplier, agreement or document data. The FFM NDA and EOI templates are included.
4. Add suppliers and projects, import Excel, or create a document through **New document**.

The Windows installer is unsigned. Windows or company endpoint protection may show an unknown-publisher warning. Confirm the repository source and hash, and follow company IT policy. Code signing is a separate distribution step.

## Personal data and upgrades

Data lives in `%LOCALAPPDATA%\NDA Tracker`, separately from the installation directory:

| Item | Purpose |
| --- | --- |
| `nda-tracker.sqlite` | Agreements, suppliers, projects, templates, document files, History and mail ledger |
| `nda-tracker.sqlite-wal` / `-shm` | SQLite working files; do not copy/delete these while the app runs |
| `backups` | Complete automatic backups and safety copies made before restore |
| `desktop-settings.json` | Per-user desktop preferences and the Windows-protected email credential |
| `desktop.log` | Local diagnostic events, without the API key |

Use **Settings → Backups → Open data folder** to find the actual directory. Installing an update into the same application location preserves this directory. Uninstalling keeps it too. To move data between computers, use the complete-backup functions, not a copy of the live database file.

## Upgrading to v0.3.0

The first start adds a project roster to the SQLite database. A full safety copy is verified in `backups/migrations` before migration. Complete backups made with previous desktop releases are upgraded in a staging copy during restore. Keep a pre-upgrade backup if you plan to return to v0.2.0.

Project membership and document files are included in complete workspace backups. The NDA register JSON covers tracking data only. Archiving a project keeps its documents and reminder rules intact.

## In-app updates

In v0.3.0, **Settings → Application → Application updates** checks the public `shiebin-bit/nda-tracking-dashboard` GitHub releases. A read-only check also runs after startup. Beta builds can receive newer beta and stable releases; downgrades are disabled. Choose **Download update** to download, view progress and read the release notes. Downloading does not close the workspace or change its data.

Save all forms before **Install and restart**. A native confirmation defaults to Cancel. Installation is blocked by unsaved changes or a conflicting desktop operation. The renderer is disabled during preparation, the background service drains its work and must exit cleanly, then a complete final SQLite snapshot is verified and saved under `backups/before-update`. A backup or service-stop failure cancels installation. The app rechecks the cached installer hash and starts NSIS at the current executable directory; it exits only after Windows confirms the installer process started. Startup/tray preferences and the protected email key are retained. Automatic reminders keep their saved rules, with checks resuming when the app restarts.

Downloads and installation are explicit. A downloaded update is not installed by normal Quit, window close, Windows startup or shutdown. Without GitHub access, local work remains available and **Check for updates** can be retried. The first upgrade from beta.5 or earlier is manual because those builds do not contain an updater.

If Windows accepts the installer process but installation later fails, the next app launch compares the attempted version with the running version and reports that the update may not have completed. It also identifies the saved pre-update backup. A successful process launch alone does not confirm installation completed. Retry from Settings or install the verified release manually into the same directory. Avoid restoring an older backup solely to retry an application update.

The installer remains unsigned. Update metadata provides SHA-512 integrity checks, not an Authenticode publisher signature. Downloads use the fixed public GitHub feed, without requiring a GitHub account or token. Company policies may block execution; use the verified installer and company IT process if in-app installation cannot run. Keep a separate complete backup; a backup beside the database does not protect against computer loss.

## Email and background operation

1. Obtain your own Brevo API key and verify a sender in that Brevo account.
2. In **Settings → Email**, enter the key and optional default verified sender. Windows protects the key for the signed-in user; it is not included in any database backup or distributed installer.
3. Saving the connection restarts the local background service and pauses automatic reminders. The sender in **Reminder preferences** takes priority over the desktop default.
4. Save the intended To, optional CC list, reminder milestones and Malaysia check time. Use the explicit test button only when you want a real test email.
5. Enable automatic reminders when ready. Enable **Start with Windows** if checks should resume after signing into Windows.

In **Settings → Application → Startup & system tray**, choose what happens when you close the window: **Hide to system tray** (the default) keeps workers running; **Quit completely** stops them. Double-click the tray icon to reopen, or right-click it for Open, Hide and Quit. **Quit NDA Tracker** in the tray always stops all workers. Unsaved changes require confirmation before quitting. **Start with Windows** is optional and starts quietly in the tray after sign-in; an update does not change your startup preference. Windows shutdown or sleep prevents checks; missed past dates are not replayed. On resume/startup, today's unprocessed task can run after its scheduled time. Sending email requires internet access. Local editing, document generation and backups do not.

## Complete backup and recovery

**Save complete backup** creates one verified `.sqlite` snapshot, including all generated Word/PDF files, signed copies, template versions, recycled items and mail records. It excludes the Windows-protected email key.

**Restore complete backup** verifies database identity, schema, foreign keys and file checksums; asks before replacement; saves a safety copy; restores the selected workspace; and pauses automatic reminders. The current computer's email connection remains in place. Check the recipient and Brevo logs before re-enabling reminders after a restore.

Automatic complete backups run on first start and daily at **02:00 Malaysia time**, with restart catch-up and 14 successful copies retained. A local backup does not protect against losing the whole computer; periodically save a complete copy to a separate approved drive.

The existing **NDA register JSON** export remains available. It covers the active register, History and reminder preferences only. It does not replace a complete workspace backup.

## Existing PostgreSQL users

The old Docker database is not bundled into the installer. A separate read-only import command migrates a PostgreSQL snapshot to a new SQLite file, preserves references and binary files, verifies the result, and leaves automatic reminders off. Keep a full PostgreSQL backup and the original installation until the migrated desktop workspace has been reviewed. Do not run two enabled reminder services for the same register.

Use the latest source from `main` and build it before importing. The importer bundled in the original `v0.2.0-beta.1` installer can convert PostgreSQL calendar dates into timestamps on non-UTC hosts; do not use that bundled command for migration. The updated source preserves daily mail-task dates as `YYYY-MM-DD`, so an already-processed day keeps its duplicate-send protection. Normal desktop operation and fresh workspaces do not use this importer.

Set `NDA_IMPORT_DATABASE_URL` to your PostgreSQL connection string and `NDA_SQLITE_PATH` to a new output file. Keep the connection string private; do not paste it into issues or screenshots. Run:

```powershell
node dist/server/server/import-postgres-to-sqlite.js --help
node dist/server/server/import-postgres-to-sqlite.js
```

The source must have the legacy migrations through `010_display_references.sql`. The tool reads it in a repeatable-read, read-only transaction, verifies every imported column and binary checksum, preserves display-reference sequence positions, and refuses an existing target. Open the desktop app and use **Restore complete backup** to review this file in a local workspace. The importer does not start either reminder service or copy the email credential.

Initial validation on 19 November used an isolated PostgreSQL source with synthetic NDA/EOI documents and signed files. A subsequent local cutover verified the working database against all 19 imported business tables, 29 binary snapshots and all mail-task calendar dates. Migration pauses reminders in the destination. Before enabling them there, stop the old application and pause its stored reminder setting; preserve a full PostgreSQL backup and the original volume for rollback.

## Build the installer from source

Build on Windows x64 with Node.js 24 and a complete LibreOffice installation available to the build machine:

```powershell
npm ci
node node_modules/electron/install.js
npm test
npm run test:integration
npm run desktop:prepare
npm run desktop:dist
```

`desktop:prepare` copies the complete installed LibreOffice distribution from `C:\Program Files\LibreOffice` (override with `NDA_LIBREOFFICE_DIR`) into ignored staging files. It downloads the official Microsoft VCLibs x64 runtime for app-local conversion dependencies, preserving component notices and a source manifest. It does not bundle Windows fonts.

Outputs are in the ignored `release` directory. Inspect the packaged application and installer for credentials, user databases, backups and build-machine paths before publication. The build does not publish a GitHub Release automatically. No signing certificate or Brevo API key belongs in the installer.

Run `node scripts/prepare-update-assets.mjs` after `desktop:dist`. It validates the exact installer version, path, size and SHA-512 against `latest.yml`, creates the prerelease channel copy (for example `beta.yml`), and writes SHA-256 checksum files. Publish the installer, `.exe.blockmap`, both metadata files and checksums together. Draft releases are invisible to clients. Beta tags must be published as GitHub prereleases; stable clients must never receive a beta through a falsely marked stable release. The Windows workflow validates these assets and exercises silent updates at a custom path on a disposable runner before attaching them to a draft release.

For local development, `npm run desktop:dev` opens the desktop app. `NDA_DESKTOP_DATA_DIR` can select an isolated test directory. Development and packaged tests must use disposable directories and synthetic email transport rather than the working register.
