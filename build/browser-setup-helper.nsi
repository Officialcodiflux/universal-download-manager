Unicode true
!include LogicLib.nsh
!include FileFunc.nsh
Name "UDM browser setup"
OutFile "${OUTPUT_FILE}"
RequestExecutionLevel admin
SilentInstall silent
!define EXTENSION_ID "lpkacmofednpbgfiogbkbiifknnljiob"
!define UPDATE_URL "https://clients2.google.com/service/update2/crx"
!define OWNERS "Software\UDM\BrowserSetupOwners"
!define POLICY_CHROME "Software\Policies\Google\Chrome\ExtensionInstallForcelist"
!define POLICY_EDGE "Software\Policies\Microsoft\Edge\ExtensionInstallForcelist"
!define POLICY_BRAVE "Software\Policies\BraveSoftware\Brave\ExtensionInstallForcelist"
Var owner

!macro registerBrowser ROOT
  EnumRegValue $1 HKLM "${ROOT}\${EXTENSION_ID}" 0
  ${If} $1 == ""
    ClearErrors
    WriteRegStr HKLM "${ROOT}\${EXTENSION_ID}" "update_url" "${UPDATE_URL}"
    ${If} ${Errors}
      SetErrorLevel 1
      Quit
    ${EndIf}
    WriteRegDWORD HKLM "${ROOT}\${EXTENSION_ID}" "UDMOwned" 1
    ${If} ${Errors}
      DeleteRegValue HKLM "${ROOT}\${EXTENSION_ID}" "update_url"
      SetErrorLevel 1
      Quit
    ${EndIf}
  ${EndIf}
!macroend

!macro unregisterBrowser ROOT
  ReadRegDWORD $1 HKLM "${ROOT}\${EXTENSION_ID}" "UDMOwned"
  ReadRegStr $2 HKLM "${ROOT}\${EXTENSION_ID}" "update_url"
  ${If} $1 == 1
  ${AndIf} $2 == "${UPDATE_URL}"
    DeleteRegValue HKLM "${ROOT}\${EXTENSION_ID}" "update_url"
    DeleteRegValue HKLM "${ROOT}\${EXTENSION_ID}" "UDMOwned"
    DeleteRegKey /ifempty HKLM "${ROOT}\${EXTENSION_ID}"
  ${EndIf}
!macroend

; Only clean up a legacy UDM entry when both its owner and its value match.
!macro clearLegacy KEY
  SetRegView 64
  ReadRegStr $4 HKLM "${KEY}" "UDM"
  ${If} $4 == "${EXTENSION_ID};${UPDATE_URL}"
    DeleteRegValue HKLM "${KEY}" "UDM"
  ${EndIf}
  SetRegView 32
!macroend

!macro cleanLegacySetup
  !insertmacro clearLegacy "${POLICY_CHROME}"
  !insertmacro clearLegacy "${POLICY_EDGE}"
  !insertmacro clearLegacy "${POLICY_BRAVE}"
!macroend

Section
  SetRegView 32
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/owner=" $owner
  ${If} ${Errors}
  ${OrIf} $owner == ""
    SetErrorLevel 2
    Quit
  ${EndIf}
  ReadRegDWORD $5 HKLM "${OWNERS}" "$owner"
  ClearErrors
  ${GetOptions} $0 "/remove" $3
  ${IfNot} ${Errors}
    ${If} $5 == 1
      DeleteRegValue HKLM "${OWNERS}" "$owner"
      EnumRegValue $1 HKLM "${OWNERS}" 0
      ${If} $1 == ""
        SetRegView 64
        !insertmacro unregisterBrowser "Software\Google\Chrome\Extensions"
        !insertmacro unregisterBrowser "Software\Microsoft\Edge\Extensions"
        !insertmacro cleanLegacySetup
        DeleteRegKey /ifempty HKLM "${OWNERS}"
      ${EndIf}
    ${EndIf}
  ${Else}
    ${If} $5 == 1
      !insertmacro cleanLegacySetup
    ${EndIf}
    ClearErrors
    WriteRegDWORD HKLM "${OWNERS}" "$owner" 1
    ${If} ${Errors}
      SetErrorLevel 1
      Quit
    ${EndIf}
    SetRegView 64
    ClearErrors
    ${GetOptions} $0 "/chrome" $3
    ${IfNot} ${Errors}
      !insertmacro registerBrowser "Software\Google\Chrome\Extensions"
    ${EndIf}
    ClearErrors
    ${GetOptions} $0 "/edge" $3
    ${IfNot} ${Errors}
      !insertmacro registerBrowser "Software\Microsoft\Edge\Extensions"
    ${EndIf}
  ${EndIf}
  SetRegView 32
  SetErrorLevel 0
SectionEnd
