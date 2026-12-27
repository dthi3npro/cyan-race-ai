@echo off
title Cyan Race - Xe Dua Thong Thai AI
echo ================================================================
echo   CYAN RACE - XE DUA THONG THAI AI (CHAY 100%% OFFLINE)
echo ================================================================
echo.
echo Dang khoi dong may chu cuc bo (tu dong mo trinh duyet)...
echo.

where python >nul 2>nul
if %errorlevel%==0 (
  python "%~dp0run_game.py"
  goto :end
)

where py >nul 2>nul
if %errorlevel%==0 (
  py "%~dp0run_game.py"
  goto :end
)

echo Khong co Python - dang chay bang Windows PowerShell co san...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_server.ps1"

:end
pause
