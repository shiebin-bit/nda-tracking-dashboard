# NDA Tracker v0.2.0-beta.5

Windows x64 preview · 9 December 2026

## Startup and system tray

Settings → Desktop workspace now groups desktop behavior under **Startup & system tray**:

- **Start with Windows** launches quietly in the tray after the current user signs in.
- **When I close the window** lets you choose **Hide to system tray** or **Quit completely**. Hiding keeps the background service and reminder checks running; quitting stops the application and workers.
- Existing installations keep hide-to-tray as the default. Updating does not enable or disable Windows startup.
- Double-click the tray icon to reopen. The tray menu provides Open, Hide and **Quit NDA Tracker**; Quit always exits completely.
- Complete exit checks for unsaved form changes. Hiding keeps the open form in memory.
- Reopening an already running app restores its existing window instead of starting another reminder worker.

The computer must remain awake for background checks; sending mail requires internet access. Windows shutdown/sign-out ends the application. Today's unprocessed reminder can be checked at the next startup; past dates are not replayed.

## Update and data

Save a complete workspace backup before installing. Install into the existing application directory to keep its shortcuts and startup executable path. The personal SQLite database, generated/signed files, template history, Windows-protected Brevo credential and reminder preferences stay in the per-user data folder. No database migration is required.

The installer bundles the application runtime, SQLite and LibreOffice PDF conversion. New users start with an empty personal workspace and the packaged NDA/EOI templates. No private records, templates or email credentials are included.

Download the installer and matching SHA-256 file, and follow [INSTALL.md](https://github.com/shiebin-bit/nda-tracking-dashboard/blob/v0.2.0-beta.5/docs/INSTALL.md). This remains an unsigned preview for Windows x64; company application-control policies may require IT approval.

## Scope

Contract generation, signed copies, Excel, History and reminder rules retain their current behavior. This release does not resolve Brevo's unrecognized-IP restriction. Verification uses isolated data and does not send additional real emails.

## Verification

189 unit tests, 66 disposable SQLite integration tests and the production build pass. Browser checks cover saved and rejected preferences, unsaved connection input detection, and desktop/390px layouts. Native Windows checks cover startup registration/removal, hidden-window background continuity, duplicate-instance reopening, persisted close behavior, unsaved-change cancellation and graceful full exit. Startup registration was returned to its original state. No real test email was sent.

A Windows sign-out/reboot, clean virtual machine and company endpoint policies are not exercised by these checks.

