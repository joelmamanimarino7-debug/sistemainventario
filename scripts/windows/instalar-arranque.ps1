# Deja el sistema de inventario funcionando solo en una computadora con Windows:
#   - compila la versión optimizada (npm run build),
#   - crea una tarea programada que lo arranca al encender la computadora (aunque nadie inicie sesión)
#     y lo vuelve a levantar si se cae,
#   - evita que la computadora se suspenda mientras está enchufada.
#
# Uso: abrir PowerShell COMO ADMINISTRADOR en la carpeta del sistema y ejecutar
#   powershell -ExecutionPolicy Bypass -File scripts\windows\instalar-arranque.ps1
#
# Para quitarlo:  powershell -ExecutionPolicy Bypass -File scripts\windows\quitar-arranque.ps1
# Registro del servidor: data\registros\servidor.log

$ErrorActionPreference = "Stop"
$NombreTarea = "Sistema de inventario"

$esAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $esAdmin) {
  Write-Host "Abre PowerShell como administrador (clic derecho > Ejecutar como administrador) y vuelve a intentar." -ForegroundColor Red
  exit 1
}

$carpeta = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
$npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
if (-not $node -or -not $npm) {
  Write-Host "No se encontró Node.js. Instálalo desde https://nodejs.org (versión LTS) y vuelve a intentar." -ForegroundColor Red
  exit 1
}

Write-Host "Carpeta del sistema: $carpeta"
Write-Host "Node.js: $node"

# Si ya estaba instalado, se detiene antes de compilar.
if (Get-ScheduledTask -TaskName $NombreTarea -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $NombreTarea -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
    Where-Object { $_.CommandLine -like "*movil.mjs*" -or $_.CommandLine -like "*next*start*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

Write-Host "`nCompilando la versión optimizada (tarda 1 o 2 minutos)..." -ForegroundColor Cyan
Push-Location $carpeta
try {
  & $npm run build
  if ($LASTEXITCODE -ne 0) { throw "La compilación falló. Revisa los mensajes de arriba." }
} finally {
  Pop-Location
}

$registros = Join-Path $carpeta "data\registros"
New-Item -ItemType Directory -Force -Path $registros | Out-Null
$log = Join-Path $registros "servidor.log"

# cmd /c ""node.exe" scripts\movil.mjs produccion >> "servidor.log" 2>&1"
$argumentos = "/c `"`"$node`" scripts\movil.mjs produccion >> `"$log`" 2>&1`""
$accion = New-ScheduledTaskAction -Execute "cmd.exe" -Argument $argumentos -WorkingDirectory $carpeta
$disparador = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName $NombreTarea -Action $accion -Trigger $disparador -Principal $principal `
  -Settings $ajustes -Description "Arranca el sistema de inventario al encender la computadora." -Force | Out-Null

# Que la computadora no se duerma enchufada (si se duerme, el sistema deja de responder).
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0

Start-ScheduledTask -TaskName $NombreTarea
Write-Host "`nListo. El sistema arranca solo al encender la computadora." -ForegroundColor Green
Write-Host "En unos segundos abre: http://localhost:3000"
Write-Host "Registro del servidor: $log"
