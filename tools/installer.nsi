; One-file Windows installer. Build the app first, then:
; makensis -DVERSION=0.1.0 "-DSRC=<folder with DeepLine.exe>" "-DOUT=<installer.exe>" tools/installer.nsi
; Installs for the current user only, so Windows never asks for an administrator.
Unicode true
!include MUI2.nsh
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\DeepLine"
Name "Deep Line"
OutFile "${OUT}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Deep Line"
SetCompressor /SOLID lzma
BrandingText "Deep Line ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Deep Line"
VIAddVersionKey FileDescription "Deep Line Setup"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey LegalCopyright "Copyright (c) 2026 Matt"
!define MUI_ICON "..\desktop\icon.ico"
!define MUI_UNICON "..\desktop\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\DeepLine.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Play Deep Line now"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; An open copy of the game would lock its files.
!macro CLOSED
  again:
  IfFileExists "$INSTDIR\DeepLine.exe" 0 free
  ClearErrors
  FileOpen $0 "$INSTDIR\DeepLine.exe" a
  IfErrors 0 shut
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Deep Line is open. Close it, then press Retry." /SD IDCANCEL IDRETRY again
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
  Delete "$INSTDIR\DeepLine.exe"
!macroend

Section
  !insertmacro CLOSED
  !insertmacro CLEAR
  SetOutPath "$INSTDIR"
  File /r "${SRC}/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Deep Line.lnk" "$INSTDIR\DeepLine.exe"
  CreateShortcut "$DESKTOP\Deep Line.lnk" "$INSTDIR\DeepLine.exe"
  WriteRegStr HKCU "${KEY}" DisplayName "Deep Line"
  WriteRegStr HKCU "${KEY}" DisplayVersion "${VERSION}"
  WriteRegStr HKCU "${KEY}" DisplayIcon "$INSTDIR\DeepLine.exe"
  WriteRegStr HKCU "${KEY}" UninstallString '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${KEY}" NoModify 1
  WriteRegDWORD HKCU "${KEY}" NoRepair 1
SectionEnd

Section Uninstall
  !insertmacro CLOSED
  !insertmacro CLEAR
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Deep Line.lnk"
  Delete "$DESKTOP\Deep Line.lnk"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
