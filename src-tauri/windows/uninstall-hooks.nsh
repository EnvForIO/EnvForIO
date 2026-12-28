; Asks once more before the uninstaller deletes the user's data. Tauri's
; "Delete app data" box also shows when a new version offers to uninstall the
; old one first, and it takes the backups with it.
!macro NSIS_HOOK_PREUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Delete everything you have in EnvForIO?$\n$\nAll tasks, projects, ideas, papers and every backup will be deleted. This cannot be undone.$\n$\nIf you are updating EnvForIO, choose No." /SD IDNO IDYES +2
      StrCpy $DeleteAppDataCheckboxState 0
  ${EndIf}
!macroend
