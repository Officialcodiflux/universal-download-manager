// Until native registration is available elsewhere, direct HTTP downloads can
// run from source without ever trying to execute Windows registration tools.
function platformSupport(platform=process.platform,arch=process.arch) {
  const windows=platform==='win32';
  return Object.freeze({
    platform,arch,
    nativeBrowser:windows,
    loginItem:windows,
    windowsShell:windows,
    releaseUpdates:windows && arch==='x64',
    trayClose:windows
  });
}
module.exports={platformSupport};
