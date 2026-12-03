# Quita el arranque automático del sistema de inventario (no borra datos).
# Uso (PowerShell como administrador, en la carpeta del sistema):
#   powershell -ExecutionPolicy Bypass -File scripts\windows\quitar-arranque.ps1

$NombreTarea = "Sistema de inventario"
if (Get-ScheduledTask -TaskName $NombreTarea -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $NombreTarea -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $NombreTarea -Confirm:$false
}
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -like "*movil.mjs*" -or $_.CommandLine -like "*next*start*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Write-Host "Arranque automático quitado. Los datos siguen en la carpeta data."
