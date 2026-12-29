; One-file Windows installer. Build the app first, then:
; makensis -DVERSION=0.1.0 "-DSRC=<folder with SharksAndCables.exe>" "-DOUT=<installer.exe>" tools/installer.nsi
; Installs for the current user only, so Windows never asks for an administrator.
Unicode true
!include MUI2.nsh
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SharksAndCables"
Name "Sharks & Cables" "Sharks && Cables"
OutFile "${OUT}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Sharks and Cables"
SetCompressor /SOLID lzma
BrandingText "Sharks & Cables ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Sharks & Cables"
VIAddVersionKey FileDescription "Sharks & Cables Setup"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey LegalCopyright "Copyright (c) 2026 Matt"
!define MUI_ICON "..\desktop\icon.ico"
!define MUI_UNICON "..\desktop\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\SharksAndCables.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Play Sharks & Cables now"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; An open copy of the game would lock its files.
!macro CLOSED
  again:
  IfFileExists "$INSTDIR\SharksAndCables.exe" 0 free
  ClearErrors
  FileOpen $0 "$INSTDIR\SharksAndCables.exe" a
  IfErrors 0 shut
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Sharks & Cables is open. Close it, then press Retry." /SD IDCANCEL IDRETRY again
  Abort
  shut:
  FileClose $0
  free:
!macroend

; Only the game's own files are ever removed, never the whole folder blindly.
!macro CLEAR
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  RMDir /r "$INSTDIR\licenses"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\vk_swiftshader_icd.json"
  Delete "$INSTDIR\LICENSE*"
  Delete "$INSTDIR\version"
  Delete "$INSTDIR\SharksAndCables.exe"
!macroend

Section
  !insertmacro CLOSED
  !insertmacro CLEAR
  ; Take out the copy from when the game was called Deep Line.
  IfFileExists "$LOCALAPPDATA\Programs\Deep Line\Uninstall.exe" 0 +2
  ExecWait '"$LOCALAPPDATA\Programs\Deep Line\Uninstall.exe" /S'
  SetOutPath "$INSTDIR"
  File /r "${SRC}/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Sharks and Cables.lnk" "$INSTDIR\SharksAndCables.exe"
  CreateShortcut "$DESKTOP\Sharks and Cables.lnk" "$INSTDIR\SharksAndCables.exe"
  WriteRegStr HKCU "${KEY}" DisplayName "Sharks & Cables"
  WriteRegStr HKCU "${KEY}" DisplayVersion "${VERSION}"
  WriteRegStr HKCU "${KEY}" DisplayIcon "$INSTDIR\SharksAndCables.exe"
  WriteRegStr HKCU "${KEY}" UninstallString '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${KEY}" NoModify 1
  WriteRegDWORD HKCU "${KEY}" NoRepair 1
SectionEnd

Section Uninstall
  !insertmacro CLOSED
  !insertmacro CLEAR
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Sharks and Cables.lnk"
  Delete "$DESKTOP\Sharks and Cables.lnk"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
