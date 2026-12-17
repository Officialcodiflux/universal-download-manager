# Chrome Web Store and Edge Add-ons submission draft

## Listing

**Name:** UDM - Universal Download Manager

**Summary:** Detect downloadable media and send user-selected files to the
UDM desktop app.

**Category:** Productivity

**Language:** English

**Detailed description:**

UDM - Universal Download Manager connects supported web pages to the UDM
desktop application. It detects direct media and file downloads,
shows available qualities near supported video players and offers automatic
handoff of eligible downloads. Disable handoff globally or for a specific site
in the extension popup.

- Choose a detected video or audio quality from the page.
- Send links, video, and audio from the right-click menu.
- Review up to 100 page links and queue selected files.
- Automatic handoff pauses a browser transfer during a local desktop check.
  If preparation fails, UDM tries to resume the original browser item.
- Keep detection and download history on your computer; no project analytics or
  advertising service receives your browsing activity.

The free UDM desktop application must be installed for downloads
to start. Availability depends on the site and media format. DRM-protected,
live, private, and sign-in-restricted media may not work. Download only content
you own or are permitted to save.

**Homepage:** https://github.com/Officialcodiflux/universal-download-manager

**Privacy policy:**
https://github.com/Officialcodiflux/universal-download-manager/blob/main/PRIVACY.md

## Single purpose

Detect downloadable media and file links on the page the user is viewing and,
according to user preferences, transfer eligible downloads to the locally installed
UDM desktop application.

## Permission justifications

- **activeTab** gives the popup access to the selected tab for link review and site exclusions.
- **downloads** lets the extension pause an eligible item and release it only after local acceptance.
- **nativeMessaging** connects the installed desktop application to the extension.
- **storage** holds the latest error, automatic capture settings, site exclusions and temporary media candidates.
- **contextMenus** adds actions for links, video, audio and the current page.
- **webRequest** reads response metadata to detect media and download names. The extension does not read outgoing cookies, authorization headers or raw request bodies.
- **http://*/* and https://*/*:** Downloadable files and media can be hosted on
  any website or content-delivery domain. The extension needs page access to
  locate media and display its user-activated download control.

## Privacy dashboard answers

Disclose **Web history**, **Website content**, and **Authentication information**.
Explain that these categories are processed locally only to detect media and
handle a selected file or an eligible automatic download. They are sent only through
native messaging to the user's local desktop app and are not collected by the
developer, sold, used for advertising, or used for purposes unrelated to the
extension's single purpose.

Certify that the data is not sold, is not used or transferred for purposes
unrelated to the single purpose, is not used for creditworthiness or lending,
and is handled according to the published privacy policy.

## Submission files

Run `powershell -ExecutionPolicy Bypass -File integration/package-extension.ps1`.
Upload the resulting ZIP from `release-extension`. The package deliberately
excludes tests and the Firefox-only manifest.

The listing also requires the 128×128 icon already included in the package and
at least one 1280×800 or 640×400 screenshot of the real extension experience.


## Before submitting

Review the matching privacy policy and replace the screenshot with a capture
from the exact build. For Edge Add-ons, test its assigned extension ID and
native registration separately from Chrome. Confirm the listing URL and
permission disclosures against the actual package. No store submission or
automatic release is part of these checks.
