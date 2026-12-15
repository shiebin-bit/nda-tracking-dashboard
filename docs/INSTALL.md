# NDA Tracker — Windows Installation Guide

This guide applies to the **v0.5.0 Windows x64 application**.

## Install and open

1. Download `NDA-Tracker-Setup-0.3.0-x64.exe` and its SHA-256 file from [GitHub Releases](https://github.com/shiebin-bit/nda-tracking-dashboard/releases).
2. Run the installer, choose an installation folder and finish setup.
3. Open **NDA Tracker** from the desktop shortcut or Start menu.

The installer includes the application runtime, SQLite database support and PDF converter. You do not need to install Docker, Node.js, a database server or Microsoft Office separately.

Each Windows user starts with an independent, empty workspace. Default NDA and EOI templates are included. Users' records are not shared automatically.

## Set up email reminders

1. Obtain your own Brevo API key and verify your sender address in Brevo.
2. Open **Settings → Email** and save your API key and verified sender address.
3. Open **Settings → Reminders** and save the recipient, optional CC addresses, reminder milestones and daily check time in Malaysia time.
4. Use **Settings → Email** to send a test email. After confirming delivery, enable automatic reminders under **Reminders**.

New workspaces start with reminders disabled and no email credentials. Changing the email connection pauses reminders; review the settings before enabling them again.

## Keep reminders running

Open **Settings → Application → Startup & system tray**. **When I close the window** offers two choices: **Hide to system tray** keeps reminder checks running; **Quit completely** stops the application and reminders. Existing installations keep the hide-to-tray behavior by default. Unsaved changes require confirmation before quitting. Reminder checks require the computer to be awake. Sending email requires an internet connection.

Enable **Start with Windows** to start quietly in the tray after signing in. This preference is optional and is kept unchanged during an update. Double-click the tray icon to reopen the window, or right-click it for Open, Hide and Quit. **Quit NDA Tracker** always stops the application completely, regardless of the close-window preference.

## Optional Windows notifications

Open **Settings → Application → Windows notifications** and select **Test notification**. Allow notifications from NDA Tracker in Windows settings if needed. Select the daily time, save it and enable **Daily Windows notification**. The default is off. This summary uses Malaysia time, works in the tray and is independent of email reminders.

## Back up and update

Open **Settings → Application → Application updates**. Choose **Check for updates**, then **Download update** when a newer version is available. After the download, save your work and choose **Install and restart**. Confirm the native dialog to continue. The app finishes background work and saves a verified complete safety backup before starting the installer. Downloads and installation never start automatically; normal Quit does not install a downloaded update.

If you have **v0.4.0, v0.3.0 or v0.2.0**, use the Application updates controls above. If you have **v0.2.0-beta.6**, open **Settings → Desktop workspace → Application updates** and check for updates. If you have **beta.5 or earlier**, install v0.5.0 directly into your current application folder. You can skip intermediate versions.

Upgrading from a version older than v0.3.0 upgrades the local database and saves a verified copy of the previous database in `backups/migrations`. Keep that copy if you need to return to an earlier version. The upgraded database requires v0.3.0 or later. Upgrades from v0.3.0 or v0.4.0 keep the existing project roster and database schema. Existing supplier and project links on documents are included in the checklist automatically.

Starting with v0.2.0, the app checks for stable releases. Checking and downloading require GitHub access. You can continue working locally if a check fails.

Use **Settings → Backups → Save complete backup** to keep an additional copy of your records, templates and contract files on another approved drive. Installing an update preserves your personal data folder, Windows startup preference and email connection.

Personal data is stored at `%LOCALAPPDATA%\NDA Tracker`. Do not copy the live database file while the application is running; use the complete-backup button instead. The Brevo API key is protected for the current Windows user and is excluded from database backups.

## Installation limits and existing data

The Windows x64 installer is unsigned. Company computers may require IT approval. A clean Windows virtual machine and company application-control policies have not yet been verified. Review generated contracts before sending them for signature.

Existing Docker/PostgreSQL data is not automatically imported or changed by this installer. It requires a separate migration. Avoid enabling reminders in two copies containing the same records.

See the [full Windows installation and recovery guide](https://github.com/shiebin-bit/nda-tracking-dashboard/blob/main/docs/WINDOWS_DESKTOP.md) for more details.
