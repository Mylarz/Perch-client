@echo off
setlocal
cd /d "%~dp0" || exit /b 1
title Perch Client 1.1.0 - Windows installer
if not exist "scripts\windows-local.cjs" goto missing
where node.exe >nul 2>nul || goto node
where npm.cmd >nul 2>nul || goto node
node scripts\windows-local.cjs
if errorlevel 1 goto failed
pause
exit /b 0
:node
echo Run Setup-Build-Tools.cmd or install Node.js 24 x64 with npm, then open a fresh terminal.
goto failed
:missing
echo Extract the entire ZIP into a new short folder before running this file.
:failed
echo Build stopped. Review the error above and START-HERE.txt.
pause
exit /b 1
