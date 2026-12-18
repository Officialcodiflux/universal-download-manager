# Media components in the Windows 1.1.2 release

UDM invokes FFmpeg as a separate program for local media assembly and conversion.
The Windows release uses FFmpeg 8.0.1 and LAME 3.100, built from unmodified
source for Windows x64. The build uses LGPL components and disables networking.
The installer carries their license texts and FFmpeg configuration in the
resources/licenses folder. The release asset UDM-Media-Source.tar contains
both source archives, hashes, toolchain details and the build script.
To rebuild, extract the tar in a new directory on Ubuntu 24.04, install the
packages listed at the top of windows-media.sh and run bash windows-media.sh.
The executable in out/ can replace the installed ffmpeg.exe in
resources/app.asar.unpacked/node_modules/ffmpeg-static with UDM closed.

- [FFmpeg source and license information](https://ffmpeg.org/legal.html)
- [LAME project](https://lame.sourceforge.io/)
- [ffmpeg-static 5.3.0](https://github.com/eugeneware/ffmpeg-static) supplies the
  executable path. Its GPL-3.0-or-later wrapper source is attached as
  ffmpeg-static-5.3.0.tgz. The development dependency installation downloads
  a different executable which the release workflow replaces before packaging.

Electron and other dependencies retain their upstream notices.

# YouTube SABR transport

The browser-capture download path uses `googlevideo` 5.0.1, an MIT-licensed library for YouTube's UMP/SABR transport. UDM supplies its own browser-session capture, format selection, desktop handoff, file writing, muxing, and user interface.

Source and license: https://github.com/LuanRT/GoogleVideo

# Optional YouTube extraction

The release excludes the [yt-dlp executable](https://github.com/yt-dlp/yt-dlp).
The notices under vendor refer to optional upstream components.
