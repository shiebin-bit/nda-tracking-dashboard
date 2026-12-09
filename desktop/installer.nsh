; Preserve the existing install directory during a silent --updated /D=... run.
; The builder 26 assisted directory-page sanitizer otherwise appends APP_FILENAME
; even when the updater supplied the exact directory of the running executable.
!include "MUI2.nsh"

!ifdef allowToChangeInstallationDirectory
  !undef allowToChangeInstallationDirectory
  !define NDA_ALLOW_CHANGE_INSTALLATION_DIRECTORY
!endif

!ifndef BUILD_UNINSTALLER
  !include "StrContains.nsh"

  !macro customPageAfterChangeDir
    !ifdef NDA_ALLOW_CHANGE_INSTALLATION_DIRECTORY
      !insertmacro skipPageIfUpdated
      !insertmacro MUI_PAGE_DIRECTORY
      ; Restore the standard reinstall semantics after skipping its sanitizer.
      !define allowToChangeInstallationDirectory
      Function NdaInstFilesPre
        ${IfNot} ${isUpdated}
        ${AndIfNot} ${Silent}
        ${AndIfNot} ${FileExists} "$INSTDIR\${PRODUCT_FILENAME}.exe"
          ${StrContains} $0 "${APP_FILENAME}" $INSTDIR
          ${If} $0 == ""
            StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
          ${EndIf}
        ${EndIf}
      FunctionEnd
      !define MUI_PAGE_CUSTOMFUNCTION_PRE NdaInstFilesPre
    !endif
  !macroend

  !macro customInstall
    ; Refresh existing shortcuts while respecting a removed desktop shortcut.
    ${If} ${isUpdated}
      ${If} ${FileExists} "$newStartMenuLink"
        CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
        ClearErrors
        WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
      ${EndIf}
      ${If} ${FileExists} "$newDesktopLink"
        CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
        ClearErrors
        WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
      ${EndIf}
    ${EndIf}
  !macroend
!endif
