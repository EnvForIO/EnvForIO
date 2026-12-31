# Security policy

## Supported versions

Only the latest release gets security fixes.

## Reporting a vulnerability

Please do not report security problems in public issues. Use GitHub's private vulnerability reporting instead: on the repository's **Security** tab, choose **Report a vulnerability**. Only the maintainers see the report.

Include what you found, how to reproduce it, and what an attacker could do with it. We aim to reply within a week, agree on a fix and a timeline with you, and credit you in the release notes unless you would rather not be named.

## What EnvForIO touches

Useful context when looking for problems:

- **Local data**: everything is stored in a SQLite database in `%APPDATA%\io.github.envforio`. There is no telemetry and no server run by the project.
- **Network**: the app fetches feeds you subscribe to, calendar (ICS) links you add, the ccfddl conference list, and, when you ask or have turned on the start-up check, GitHub's latest-release record for this repository. Nothing is downloaded or installed from it. Feed and calendar content, also of imported .ics files, is shown as text, never inserted as HTML; links in it open in the browser only on a click.
- **Remote machines**: the Monitor connects to servers you add through your system's `ssh` in batch mode, with your own SSH configuration and keys; it never asks for or stores a password.
- **Tauri**: each window gets only the permissions listed in `src-tauri/capabilities/`, and the content security policy is set in `src-tauri/tauri.conf.json`.

## Code signing policy

Free Windows code signing for official releases is provided by [SignPath.io](https://signpath.io/), with a certificate issued by the [SignPath Foundation](https://signpath.org/).

- **Build origin**: official installers are built only by GitHub Actions (`.github/workflows/release.yml`) from annotated `v*` tags on the protected `main` branch.
- **Team roles**:
  - **Committers and reviewers**: maintainers in the `EnvForIO` GitHub organization. All changes reach `main` through pull requests checked by automated CI.
  - **Approvers**: project owners who review release builds before signing and publishing.
- **Privacy**: EnvForIO collects no telemetry, requires no account, and operates no servers. All network access is strictly local-user-initiated as documented in [What EnvForIO touches](#what-envforio-touches) above.
