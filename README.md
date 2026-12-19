<p align="center"><img src="store-assets/udm-logo-light.png" alt="UDM - Universal Download Manager" width="520"></p>

# UDM - Universal Download Manager

**Download Faster. Manage Everything.**

The 1.1.3 development build adds [Takeout transfers inside UDM](docs/INSTALL.md#google-takeout-in-udm-113).
Use the matching extension for signed-in transfers. The published 1.1.2 build below uses browser downloads.

[UDM 1.1.2 for Windows x64](https://github.com/Officialcodiflux/universal-download-manager/releases/tag/v1.1.2)
improves direct downloads, keeps ZIP part numbers visible and adds a Google
Takeout queue to the browser extension.
See [release notes and outstanding checks](docs/releases/1.1.2.md).

A Windows download manager with a compact desktop interface and browser video
buttons. Original open-source implementation; not affiliated with Internet
Download Manager and not a complete feature-for-feature replacement.

**Current limits:** Private/sign-in-required, DRM and live media are unsupported. Please report bugs
without sharing session tokens or signed media links.

## Just want to use it?

Download **UDM-Setup.exe** from the project's
[latest Windows release](https://github.com/Officialcodiflux/universal-download-manager/releases/latest),
then see the [installation and usage guide](docs/INSTALL.md). It is a normal
Windows installer with Start-menu and
desktop shortcuts. No GitHub account, Node.js, or developer tools are needed for
the desktop app.

The installer is unsigned. Select Chrome or Edge during installation, restart
the browser and approve UDM. Brave can open the store when UDM starts.
Use **Browser setup** in UDM if your browser does not prompt you.

The [matching extension ZIP](https://github.com/Officialcodiflux/universal-download-manager/releases/download/v1.1.2/UDM-Extension-1.1.2.zip)
is also available for manual setup. The Chrome Web Store version can differ.

## Features

- HTTP(S) downloads with parallel ranges where the server supports them.
- Pause/resume for supported transfers, history, scheduling and speed limits.
- Chrome, Edge, Brave, and Opera media detection and quality selection; selected video/audio tracks
  are combined locally with FFmpeg.
- Download File Info with save location, category, Download Later, Start and Cancel.
- Separate progress and completion windows, duplicate-active-download prevention.

YouTube uses selected player metadata and the GoogleVideo SABR transport
library. It is not a promise of universal site support or DRM circumvention.
The legacy manual watch-URL resolver optionally uses yt-dlp; browser quality
selection does not invoke it. Firefox YouTube capture has not reached parity.

## Develop

On Windows x64 with Node.js 22+:

```powershell
npm ci
npm test
npm start
```

`npm run package` builds the unpacked application. `npm run dist` builds a local
NSIS installer, without publishing. `npm run dist:portable` builds a portable
executable. See [release requirements](docs/RELEASING.md) before distributing
either. Current builds are unsigned. UDM checks GitHub Releases
for updates and always ask before downloading or restarting.

The optional legacy extractor is described in [THIRD-PARTY.md](THIRD-PARTY.md).
Do not commit its executable. `npm ci` installs the locked media dependencies.

## Contribute

**New contributor? Start with the [contributor guide and roadmap](docs/CONTRIBUTOR-START-HERE.md).**
It explains the current project stage, issue labels, dependency order and how
to agree on a task before coding. Major goals are delivered through focused,
reviewed PRs; planned platform support is not yet released support.

Bug reports, tests, documentation and pull requests are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
You can fork the project and submit a pull request without repository write access.

High-priority work: YouTube throughput and session refresh, clean-machine
installer testing, browser-store packaging, and accessibility.

## Privacy and licensing

The extension does not collect outgoing request headers or raw request bodies.
Known temporary links are excluded from persistent history. Other URLs can contain sensitive data.
History and browser-integration configuration are stored locally in
`%USERPROFILE%\.udm`. The bridge is authenticated and loopback-only.
Do not publish this directory or browser profiles in issues.

Original project code is [MIT licensed](LICENSE). Third-party components retain
their own licenses, including GPL-covered FFmpeg components; see
[THIRD-PARTY.md](THIRD-PARTY.md). Proprietary binaries, extracted evidence, local
research and test screenshots are not part of the public source.
Only download content you are permitted to save.
