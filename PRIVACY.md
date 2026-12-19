# UDM privacy policy

Effective date: December 19, 2026

UDM is a local desktop download manager with a companion browser
extension. The project does not operate an analytics, advertising, account, or
download-proxy service.

## Data the browser extension handles

The extension uses page addresses, media metadata, response types and file names
to show choices and identify downloads. It does not read outgoing cookies,
authorization headers or raw request bodies. Selected media addresses and
player metadata can still contain temporary access links. Some media requiring
browser authentication will work only in the browser.

For Google Takeout, the extension holds selected archive links in memory.
**Start in UDM** requests the selected archive in that browser profile and
streams the file name, length, version information and contents to the local
desktop application through native messaging. The signed address and Google
credentials stay in the browser. **Save in browser** uses the browser download
manager and its history instead. If you paste a direct Takeout address into
the desktop application, UDM requests it without browser credentials and
keeps the address in memory. Desktop history keeps the archive name and
transfer progress. After restarting UDM, a fresh link may be needed.

For a desktop download or an eligible automatic transfer, the extension sends
the download URL, optional file name, same-origin referrer without a query and
selected media metadata to UDM through native messaging. Media candidates
and up to 100 file links explicitly saved in a same-site project are kept
in browser session storage. Use Clear in the popup to discard a project.
Playlist preview sends the selected playlist ID to YouTube via the optional
local yt-dlp executable. It does not import browser login data. Local preferences and
the latest error message can persist across sessions.

The desktop application connects directly to the website that
hosts the selected file. Selected download history and settings remain on the
user's computer until the user removes them or uninstalls and deletes the app's
data.

## Sharing, selling, and remote collection

The project developer does not receive, store, sell, rent, or use browsing data,
download data, authentication information, or personal information for
advertising, profiling, credit decisions, or any unrelated purpose. The
extension contains no analytics or advertising SDK. Data is shared only with
the local UDM desktop application and the website hosting a file
that the user chooses to download.

The use of information received from Google APIs will adhere to the Chrome Web
Store User Data Policy, including the Limited Use requirements.

## Software updates

Installed desktop builds contact GitHub Releases to check for new UDM
versions. The update check uses GitHub's standard release service and
does not add a project-specific identifier or analytics event. Updates require
the user's approval before download and again before restart.

## User choices and deletion

Users can remove the extension from the browser, remove individual download
records from the desktop app, and uninstall the desktop application. Temporary
browser session data is cleared by closing the relevant tab or browser session.

## Contact

Questions or privacy reports can be filed in the public project issue tracker:
https://github.com/Officialcodiflux/universal-download-manager/issues

Do not include private URLs, cookies, authorization headers, or other secrets in
a public issue.
