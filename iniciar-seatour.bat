@echo off
setlocal
title SeaTour Launcher
cd /d "%~dp0"

rem Conserva Compose, puertos y volumenes del proyecto existente.
rem El helper obtiene la URL, recrea solo backend con ella y recarga Nginx.
rem No compila imagenes ni utiliza DevTools en Docker.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools/iniciar-quick-tunnel.ps1" -Docker
set "seatourTunnelExit=%errorlevel%"
if not "%seatourTunnelExit%"=="0" pause
exit /b %seatourTunnelExit%
