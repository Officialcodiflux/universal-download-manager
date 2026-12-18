# Install and use UDM

## Download

Windows 10/11, 64-bit Intel/AMD PCs are the intended target. Native ARM builds
are not provided. YouTube speed and compatibility vary.

Open the project's [latest release](https://github.com/Officialcodiflux/universal-download-manager/releases/latest)
and download **UDM-Setup.exe** from Assets. You do not need a GitHub
account, Git, Node.js, or a terminal to install the application. Do not download
the automatically generated "Source code" archives to install it.

The installer is currently unsigned. Windows may show an unknown-publisher
warning. Do not disable antivirus or other security protections; check the source
of your download and the release's SHA-256 checksum before deciding to run it.

Run the installer and follow the wizard. Launch **UDM** from the
Start menu. Keep the app installed at its chosen location so browser integration
can find it.

## Browser setup

On a new interactive install, choose the detected browsers in **Connect your browsers**.
Chrome and Edge are selected by default. Uncheck either to skip it. Windows
asks for administrator approval to register the store offer for all users.
Restart the browser, then approve UDM if prompted. The browser controls updates
and removal. The installer does not write a force-install policy.

Selecting Brave opens the official listing when UDM starts, if the extension
is missing. Choose Add to Chrome in Brave and confirm. Automatic app updates
skip the setup page. If no prompt appears, you declined Windows elevation,
or you removed the extension before, open **Browser setup**, select the browser
and open the [official store](https://chromewebstore.google.com/detail/lpkacmofednpbgfiogbkbiifknnljiob).
Use **Refresh** to check the connection. A store-installed extension needs
neither Developer mode nor an extracted ZIP.

### Google Takeout

Use the browser signed in to the export account. The updated extension leaves
Takeout downloads there. An earlier extension may still intercept downloads.
If that happens, disable automatic handoff or turn off the old extension before
starting a part from [Manage exports](https://takeout.google.com/manage).
For an old failed or cancelled entry, select **Takeout** in the toolbar or
**Open Takeout** in the download window, then select
the needed part again. The browser controls its save folder and resume support.
UDM cannot renew expired export links or merge its partial files into a browser download.
For several direct links, open **Google Takeout queue** in the updated UDM
extension. Paste up to 500 direct HTTPS archive links, one per line, and
choose **Start in this browser**. Keep this tab open. The browser downloads
one file at a time. Repeated paths use the last link supplied. The queue
stops if a part fails. If Google requires verification or only supplies a
Download button, download from the export page. Closing the queue discards
waiting links. The browser may retain download history.

Never share private URLs or sign-in details in reports.

### Optional manual setup for the exact GitHub build

Download UDM-Extension-1.1.2.zip from this release and extract it to a permanent
folder. Avoid enabling two copies at once. The store version may be older.

1. Open UDM and select **Browser setup**.
2. Select your browser. Use the extracted folder for the next steps.
3. Open `chrome://extensions`, `edge://extensions`, `brave://extensions`
   or `opera://extensions` in your browser.
4. On the browser's Extensions page, switch on **Developer mode**. In Chrome it
   is usually at the upper right. In Edge, check the left sidebar; expand the menu
   if the sidebar is hidden.
5. Click **Load unpacked** on the Extensions page. This opens a **Windows folder
   selection window**. The following step happens in that new window.
6. Choose the extracted folder from step 2. It must contain manifest.json.
7. Click **Select Folder** (some versions say **Select**) at the bottom of that
   Windows window. Choose the **extension folder itself**, not a file inside it
   and not its `icons` subfolder.
8. The browser's Extensions page should now show **UDM - Universal
   Download Manager**. Make sure its switch is on. Leave Developer mode on while using
   this unpacked extension.
9. Return to UDM and click **Refresh**. The selected browser's
   card changes to **Connected** after the extension is found and its local
   connector is registered. No extension ID or commands need to be entered.
10. Return to the video website, refresh the page, and play the video briefly.
    Look for **Download this video**, then follow the download steps below.

### Which folder should I choose?

If the manual guide offers the bundled extension, a normal installed copy uses:

`C:\Users\YOUR-WINDOWS-USERNAME\.udm\BrowserIntegration\extension`

That path is an example; **Copy extension folder path** copies your actual path
with your own Windows username. **Show folder** opens that folder in
File Explorer if you want to inspect it. It contains `manifest.json` and an
`icons` folder. You select the enclosing `extension` folder, not `manifest.json`.
Do not move or delete this folder after loading it into your browser.

### If setup does not work

- **“Manifest file is missing or unreadable”:** Cancel the folder selection and
  click **Show folder** in UDM. Confirm that the opened
  folder contains `manifest.json`. Return to the Extensions page, choose **Load
  unpacked**, and select that exact opened `extension` folder—not the app's
  installation folder, Downloads, `manifest.json` itself, or the `icons` folder.
- **No connection message:** Keep the app running, confirm the extension is
  switched on in the same browser you set up, then click **Refresh** in
  the app. Reload the extension on the browser's Extensions page and retry.
- **No video button:** Refresh the video page after setup and start playback.
  Some sites and protected media are not supported.
- **No Developer mode or Load unpacked button:** A workplace or school may
  restrict extension installation. Ask its administrator about permitted setup.

Only install the extension if you trust this project. Its page/network permissions
allow it to detect media and hand the selected media session to the desktop app.
Firefox is a supported browser option. **Set up Firefox** creates its
browser-specific folder and opens Firefox's add-on setup page. Choose
**This Firefox**, then **Load Temporary Add-on**, and select `manifest.json` from
the folder shown by the app. Firefox removes a temporary add-on when it restarts;
a signed AMO release is still required for permanent consumer installation.

## Download a file or video

- For a file link, use **Add URL** in the app.
- For a supported video, play it briefly, click **Download this video**, and select
  a quality such as 1080p. Only download content you are permitted to save.
- In **Download File Info**, choose a name, folder, and category. Choose
  **Start Download**, **Download Later**, or **Cancel**.
- Start Download opens progress. On completion, use **Open** or **Open folder**.
- Repeated clicks reuse the active download. Cancel closes the progress window.

Closing the main window keeps the app in the tray. Use **Tasks → Exit** to quit.
Paused/queued YouTube sessions may expire; reselect the video in the browser if
resuming later fails. DRM, private/sign-in-required videos, and live streams are
not supported. Slow YouTube transfers remain a known limitation.

## Updates and uninstall

UDM checks GitHub Releases for updates after startup and every
six hours. It asks before downloading and again before restarting. Active
downloads are never restarted automatically; choose **Later** and let them
finish first. You can also choose **Help → Check for updates** at any time.
After an extension update, reload your video tabs if their download button is
missing.

Uninstall through Windows **Settings → Apps**. Remove the browser extension
separately. Downloads and the `.udm` folder in your Windows user
folder are not automatically deleted.
