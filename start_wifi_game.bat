@echo off
rem Double-click to host a Settlers of the World game for the other computers on the same WiFi (Windows).
rem It runs multiplayer\host.cs with the PowerShell that comes with Windows; nothing is installed.
title Settlers of the World - WiFi game
cd /d "%~dp0"
if not exist "multiplayer\host.cs" (
  echo.
  echo   The game files are missing. Unpack the whole ZIP file first ^(right-click, "Extract All"^),
  echo   then double-click start_wifi_game.bat in the unpacked folder.
  echo.
  pause
  exit /b 1
)
set "SETTLERS_ARGS=%*"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "$ErrorActionPreference = 'Stop'; Add-Type -Path 'multiplayer\host.cs' -ReferencedAssemblies 'System.Core' -IgnoreWarnings; exit [SettlersHost]::Run($env:SETTLERS_ARGS)"
if errorlevel 1 pause
