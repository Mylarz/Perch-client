@echo off
setlocal

where gradle >nul 2>nul
if errorlevel 1 (
  echo Gradle 9.2.0 was not found on PATH.
  echo Install Gradle or use the repository build command: npm run build:mod
  exit /b 1
)

gradle %*
exit /b %ERRORLEVEL%
