; Tauri's NSIS installer hooks (tauri.conf.json > bundle > windows > nsis > installerHooks).

!macro NSIS_HOOK_PREUNINSTALL
  ; The FPS widget's helper task (src-tauri/src/remote/fps.rs). Left alone by
  ; updates, which uninstall on their way: the new Duri keeps using it.
  ${If} $UpdateMode <> 1
    nsExec::Exec 'schtasks.exe /query /tn "Duri FPS"'
    Pop $0
    ${If} $0 == 0
      nsExec::Exec 'schtasks.exe /delete /f /tn "Duri FPS"'
      Pop $0
      ; Made with the highest rights: removing it may take an administrator.
      ${If} $0 != 0
        ExecShellWait "runas" "schtasks.exe" '/delete /f /tn "Duri FPS"' SW_HIDE
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
