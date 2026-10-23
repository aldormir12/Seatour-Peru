@echo off
setlocal
title SeaTour Live - HTTPS de desarrollo
cd /d "%~dp0"

rem Angular local: cd seatour-frontend-angular y npm.cmd run start:tunnel.
rem Spring Boot sigue iniciandose desde VS Code: SeaTour local - DevTools.
rem El helper captura la URL y la publica en .seatour-local/config/tunnel.properties.
rem VS Code importa ese archivo en Spring y DevTools observa sus cambios.
rem No se inicia ni compila Angular, Spring Boot o Docker desde este BAT.

echo PC CLIENTE: http://localhost:4200/app/live
echo Ruta publica: HTTPS -^> Angular:4200 -^> /api -^> Spring Boot:8080
echo PostgreSQL local: Docker en 127.0.0.1:5433, sin cambiar su configuracion.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\iniciar-quick-tunnel.ps1" -Port 4200
set "seatourTunnelExit=%errorlevel%"
if not "%seatourTunnelExit%"=="0" pause
exit /b %seatourTunnelExit%
