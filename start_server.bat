@echo off
chcp 65001 >nul
title StudyPlan Server
echo Starting StudyPlan...
echo.
echo PC: http://127.0.0.1:5500
echo.
echo Phone - try these:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do echo   http://%%a:5500
echo.
echo Close this window to stop.
echo.
start "" http://127.0.0.1:5500
node js/server.js
