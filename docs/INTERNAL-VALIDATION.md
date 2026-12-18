# Development branch validation

This branch is for internal testing. Keep the public release and version unchanged while the remaining checks are open.

## Local checks

- Run `npm ci` and `npm test` on a clean checkout. Windows CI also builds the installer and runs the NSIS fixture. A built installer alone does not verify a fresh user profile, UAC or extension permissions.
- Run `node benchmarks/archive-queue.mjs` for a synthetic 348-file ZIP workload with a three-file limit. It stops and reopens the engine, refreshes a rejected link, verifies 347 good files by SHA-256, rejects a deliberately damaged download and removes a good file to check the missing-file report. It does not access any Google account.
- Run `node benchmarks/ranges.mjs 1 2 4 8 16 32` to compare three trials per limit. The fixture deliberately slows requests starting at byte zero. Results include server CPU time. Peak memory is cumulative for the process. Some virtual file systems report zero write operations. Record wall time, OS disk counters and memory separately on Windows before making a performance claim.

### Example loopback results

Median MB/s for a 32 MiB test file on the same Linux host. The new engine distributes pieces over available workers. This experiment favors that algorithm. CPU use increased on several runs. A real 100 Mbps link and a normal server are still needed to check sustained Internet throughput.

| Connections | Original 1.0.3 | Worker pool |
| --- | --- | --- |
| 1 | 10.24 | 10.29 |
| 2 | 20.52 | 76.78 |
| 4 | 40.38 | 126.14 |
| 8 | 69.33 | 140.40 |
| 16 | 124.74 | 172.07 |
| 32 | 146.53 | 153.22 |

Do not change the default connection count based on this fixture. The evidence does not isolate a CPU bottleneck in Node. Retain the current engine and profile hashing, disk writes and renderer updates separately before considering a native implementation.

## Recovery and account boundaries

Only the same-origin referring page path, when available in the current session, can be opened using Refresh download address. Copy a new direct URL yourself. UDM rechecks range support, size and a strong validator before reusing bytes from an updated address. A server that changes the resource requires an explicit restart. Check a real forced Windows restart separately from orderly shutdown.

Use a disposable, authorized export for live Drive or Takeout validation. Known Google export and sign-in URLs remain in the browser. Never copy cookies, authorization headers or raw browser requests. The extension checks public access before taking a file. HEAD-only denial can leave a public download in the browser too. Test signed link expiry, one-use URLs and browser cancellations before widening detection. The signed query filter recognizes known parameter names only. Keep diagnostic logs private.

## Automation and platform decisions

- Save selected files on each open page to build one same-origin session project. Only simple URLs without queries or fragments can be saved. The limit is 100 saved links and 1–100 per batch. UDM never follows pages on its own. Paste a permitted public YouTube playlist into Add URL and preview up to 500 entries with optional yt-dlp. Select videos and choose Download Later to review them paused. Test live compatibility separately.
- Keep extraction opt-in. A future ZIP extractor needs path traversal, link, collision, decompression ratio and space tests before it can write files. Use existing category folders. Avoid automatically reading or deleting a duplicate on disk. A matching name or URL cannot prove equal file contents. A future duplicate report can verify same-sized candidates with SHA-256 on demand.
- Prefer manual network speed profiles before automatic hotspot detection. A network name alone cannot reliably classify a metered connection. Queue and file limits remain available. On Windows, enable the shutdown prompt in Scheduler and save settings. It lasts for this session only. Keep PC on is the default. An active transfer or scheduled job prevents shutdown. Automated tests use a fake action.
- Windows x64 stays the primary target. Linux and macOS development runs skip Windows setup, login settings and updater startup. Validate native dialogs and direct downloads from source first, then package per OS with local FFmpeg, native messaging manifests and appropriate signing. Test Windows ARM64 on native hardware before enabling architecture-specific updates.
- For Firefox, test the alternate manifest and native connection before preparing a signed add-on. Validate popups, direct link capture, cancellations and reloads on real browsers. For future Urdu UI, mobile notifications and FTP support, record actual user demand before setting priorities. No external survey has been conducted.

## Additional release checks

- Set UDM_SIMULATE_100 to 1 and run node benchmarks/ranges.mjs 8 for a shared 100 Mbps loopback cap. For real throughput run node benchmarks/line.mjs https://host/fixture.bin trusted-sha256 with your own stable file and published digest. Use the same 256 MiB or larger fixture for both builds on an otherwise idle 100 Mbps line. Each run of the script transfers three copies and removes them. The measurement includes assembly. Each trial is then verified separately.
- The crash fixture interrupts a child after a slow byte range splits. The restarted engine checks disk lengths, reconstructs the original SHA-256 and leaves manual pauses untouched. Physical power loss and Windows restart still need separate validation.
- For HLS or DASH, refresh the expired manifest in the row menu. The new address must use the same manifest type. A different segment list requires explicit restart. Re-select separately supplied audio tracks in the browser.
- The disposable Windows runner checks the silent setup, extension payload and Chromium ZIP. Test native messaging permissions, real Chrome and Edge extension IDs and user-facing installation separately before submitting.

## Opt-in Windows QA

Include `[udm-qa]` in a development push message to run the additional checks on disposable Windows hosts. They do not publish builds or submit listings.

- The installed extension is loaded into a fresh Playwright Chromium profile. The test verifies its permissions, local test-page link selection, exclusion of a Takeout link, the two per-user registration manifests, and delivery of one paused local URL through the installed native host. Store-assigned IDs and the Chrome and Edge store builds still require separate validation.
- The throughput job compares the pinned 1.0.3 commit with the current checkout, alternating three HTTPS downloads per build. The official Electron 44.9.1 Windows x64 ZIP serves as an opaque range-capable fixture. The digest comes from the pinned npm package checksums. For a single-stream comparison, the previous public npm fixture is recorded in [the earlier Windows run](https://github.com/Officialcodiflux/universal-download-manager/actions/runs/50196039157). The runner checks its SHA-256 after each timed transfer and deletes the temporary copy. The application cap is 12,207 KiB/s, approximately 100 Mbps. For a physical line, run the same command without `--compare-capped` from each build with the same current benchmark harness. The timer includes assembly and excludes the independent hash check.
- The interrupted-process test damages the primary history and truncates a partial file in a temporary directory. Recovery uses the sanitized mirror, verifies disk lengths and compares the output with the original SHA-256. A failed primary and mirror leave history untouched for investigation. This test does not restart a computer or interrupt its power.
