!include nsDialogs.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include MUI2.nsh
!include "${BUILD_RESOURCES_DIR}\shell-exec-result.nsh"
!system '"${NSISDIR}\makensis.exe" /V2 "/DOUTPUT_FILE=${BUILD_RESOURCES_DIR}\browser-setup-helper.exe" "${BUILD_RESOURCES_DIR}\browser-setup-helper.nsi"' = 0

!ifndef BUILD_UNINSTALLER
Var chromeBox
Var edgeBox
Var braveBox
Var browserFlags
Var braveFlag
Var setupVisited

!macro customPageAfterChangeDir
  Page custom browserSetupPage browserSetupLeave
!macroend

; Match the standard Windows locations used by desktop/browser-setup.cjs.
!macro browserChoice target relative caption top flag
  StrCpy ${target} 0
  ${If} ${FileExists} "$LOCALAPPDATA\${relative}"
  ${OrIf} ${FileExists} "$PROGRAMFILES64\${relative}"
  ${OrIf} ${FileExists} "$PROGRAMFILES32\${relative}"
    ${NSD_CreateCheckbox} 0 ${top} 100% 15u "${caption}"
    Pop ${target}
    ${If} $setupVisited == ""
      ${NSD_Check} ${target}
    ${Else}
      ClearErrors
      ${GetOptions} "$browserFlags $braveFlag" "${flag}" $1
      ${IfNot} ${Errors}
        ${NSD_Check} ${target}
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

Function browserSetupPage
  ${If} ${Silent}
    Abort
  ${EndIf}
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "--updated" $1
  ${IfNot} ${Errors}
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Connect your browsers" "Choose where to offer the UDM extension."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 34u "Chrome and Edge can offer the extension from the Chrome Web Store to all users on this PC. Windows asks for administrator approval. Uncheck a browser to skip it."
  Pop $0
  !insertmacro browserChoice $chromeBox "Google\Chrome\Application\chrome.exe" "Google Chrome" 38u "/chrome"
  !insertmacro browserChoice $edgeBox "Microsoft\Edge\Application\msedge.exe" "Microsoft Edge" 56u "/edge"
  !insertmacro browserChoice $braveBox "BraveSoftware\Brave-Browser\Application\brave.exe" "Brave - open the official store when UDM launches" 74u "--brave-store"
  ${If} $chromeBox == 0
  ${AndIf} $edgeBox == 0
  ${AndIf} $braveBox == 0
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 99u 100% 40u "Restart your browser, then approve the extension if prompted. You can disable or remove it at any time. For more options, open Browser integration in UDM."
  Pop $0
  nsDialogs::Show
FunctionEnd

Function browserSetupLeave
  StrCpy $setupVisited 1
  StrCpy $browserFlags ""
  StrCpy $braveFlag ""
  ${If} $chromeBox != 0
    ${NSD_GetState} $chromeBox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $browserFlags "/chrome "
    ${EndIf}
  ${EndIf}
  ${If} $edgeBox != 0
    ${NSD_GetState} $edgeBox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $browserFlags "$browserFlags/edge "
    ${EndIf}
  ${EndIf}
  ${If} $braveBox != 0
    ${NSD_GetState} $braveBox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $braveFlag "--brave-store"
    ${EndIf}
  ${EndIf}
FunctionEnd

!macro customFinishPage
  Function StartApp
    ${If} ${isUpdated}
      StrCpy $1 "--updated"
    ${ElseIf} $browserFlags != ""
    ${OrIf} $braveFlag != ""
      StrCpy $1 "--browser-setup $braveFlag"
    ${Else}
      StrCpy $1 "--skip-browser-setup"
    ${EndIf}
    ; Launch the executable installed by THIS wizard, not an older shortcut.
    ${StdUtils.ExecShellAsUser} $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "open" "$1"
  FunctionEnd
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !insertmacro MUI_PAGE_FINISH
!macroend

!macro customInstall
  ${IfNot} ${Silent}
  ${AndIf} $browserFlags != ""
    InitPluginsDir
    File /oname=$PLUGINSDIR\UdmBrowserSetup.exe "${BUILD_RESOURCES_DIR}\browser-setup-helper.exe"
    !insertmacro UdmShellExecResult "runas" "$PLUGINSDIR\UdmBrowserSetup.exe" '$browserFlags/owner=$\"$INSTDIR$\"' $0 $1
    ${If} $1 != 0
      MessageBox MB_OK "The app is installed. Automatic browser setup was not completed. You can install the extension later from Browser integration."
    ${ElseIf} $0 != 0
      WriteRegDWORD SHCTX "${INSTALL_REGISTRY_KEY}" "AutomaticBrowserSetup" 1
      ${If} $0 == 2
        MessageBox MB_OK "The app is installed, but the browser setup helper received an invalid installation path (error 2). Please report this installer error. Manual extension setup is available in Browser integration."
      ${ElseIf} $0 == 1
        MessageBox MB_OK "The app is installed, but Windows denied a browser setup registry operation (error 1). Check your Windows administrator permissions. Manual extension setup is available in Browser integration."
      ${Else}
        MessageBox MB_OK "The app is installed, but browser setup returned error $0. Please report this code. Manual extension setup is available in Browser integration."
      ${EndIf}
    ${Else}
      WriteRegDWORD SHCTX "${INSTALL_REGISTRY_KEY}" "AutomaticBrowserSetup" 1
    ${EndIf}
  ${EndIf}
!macroend
!endif

!macro customUnInstall
  ${IfNot} ${isUpdated}
    ReadRegDWORD $0 SHCTX "${INSTALL_REGISTRY_KEY}" "AutomaticBrowserSetup"
    ${If} $0 == 1
      InitPluginsDir
      File /oname=$PLUGINSDIR\UdmBrowserSetup.exe "${BUILD_RESOURCES_DIR}\browser-setup-helper.exe"
      !insertmacro UdmShellExecResult "runas" "$PLUGINSDIR\UdmBrowserSetup.exe" '/remove /owner=$\"$INSTDIR$\"' $0 $1
      ${If} $1 != 0
      ${OrIf} $0 != 0
        ${IfNot} ${Silent}
          MessageBox MB_OK "Automatic browser registration could not be removed. Approve the Windows permission prompt when uninstalling to clean it up."
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
