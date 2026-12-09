# NDA Tracker v0.2.0-beta.6

Windows x64 preview · 9 December 2026

## Application updates

**Settings → Desktop workspace → Application updates** now checks GitHub for newer releases. View the version and release notes, download with progress, then choose **Install and restart** when ready. A read-only update check also runs after startup. Download and installation remain manual; normal Quit never installs an update.

Before installation, save your forms and confirm the native prompt. The app waits for a clean background-service shutdown, creates and verifies a complete final SQLite safety backup, rechecks the installer checksum and launches setup in the existing application directory. A preparation or launch failure cancels installation and reports the problem. Saved records, document files, template versions, email credentials, reminder rules and startup/tray preferences remain in the personal workspace.

The release includes the installer, blockmap, beta/stable update metadata and SHA-256 checksums. Beta clients receive newer beta or stable versions without downgrades. GitHub access is required for checking and downloading.

## First upgrade

Beta.5 and earlier do not contain an updater. Install beta.6 once using the installer in the existing application folder; subsequent versions can be installed from inside the app. See [INSTALL.md](https://github.com/shiebin-bit/nda-tracking-dashboard/blob/v0.2.0-beta.6/docs/INSTALL.md).

New installations start empty with the packaged NDA/EOI templates. This release does not distribute personal records, uploaded templates, generated documents, signed copies or credentials. No database migration is required. No extra real test email is sent during verification.

This remains an unsigned preview. Checksums verify download integrity; company application-control policies may require IT approval. Review generated contract files before use.
