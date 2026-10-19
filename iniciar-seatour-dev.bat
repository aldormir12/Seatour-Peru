@echo off
setlocal
title SeaTour Live - HTTPS de desarrollo
cd /d "%~dp0"

rem Requisitos, iniciados por separado:
rem   PostgreSQL: docker compose up -d --no-build --no-deps postgres
rem   Spring Boot local: puerto 8080, datasource localhost:5433/seatour_db.
rem   Angular local: cd seatour-frontend-angular ^& npm.cmd run start:tunnel
rem Angular reutiliza src/proxy.conf.json: /api/** -> http://localhost:8080.
rem Este script no compila ni inicia/reinicia Angular, Spring Boot o Docker.

where cloudflared >nul 2>&1
if errorlevel 1 (
    echo No se encontro cloudflared en el PATH.
    pause
    exit /b 1
)

powershell -NoProfile -Command "$faltantes = @(4200,8080 | Where-Object { -not (Get-NetTCPConnection -State Listen -LocalPort $_ -ErrorAction SilentlyContinue) }); if ($faltantes.Count) { Write-Host ('Faltan servidores locales en los puertos: ' + ($faltantes -join ', ')); exit 1 }"
if errorlevel 1 (
    echo Inicia Spring Boot local en 8080 y Angular local en 4200 antes de continuar.
    echo Angular: cd seatour-frontend-angular y npm.cmd run start:tunnel
    echo PostgreSQL de Docker se alcanza desde Spring Boot por localhost:5433.
    pause
    exit /b 1
)

echo.
echo PC CLIENTE: http://localhost:4200/app/live
echo Ruta publica: HTTPS -^> Angular:4200 -^> /api -^> Spring Boot:8080
echo Copia el enlace https://...trycloudflare.com que aparecera debajo.
echo iPhone OPERADOR: abre el enlace HTTPS de Cloudflare e inicia sesion.
echo PC CLIENTE: usa localhost:4200/app/live e inicia sesion con otra cuenta.
echo Ambas sesiones usan el mismo backend local y LiveKit.
echo Manten esta ventana abierta.
echo Angular debe estar iniciado con npm.cmd run start:tunnel.
echo Angular conserva hot reload. Para cerrar el tunel, pulsa Ctrl+C.
echo.
cloudflared tunnel --url http://localhost:4200
exit /b %errorlevel%
