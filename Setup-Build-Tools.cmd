@echo off
setlocal
title Perch - Optional Windows build tools
where winget.exe >nul 2>nul || goto missing
echo This optional helper uses Windows Package Manager to install missing tools.
echo You will see the list before installation. Windows might request administrator access.
echo Existing Node.js and Rust versions will stay in place.
choice /C YN /M "Check and install missing Node 24, JDK 25, C++ tools, Rust and WebView2"
if errorlevel 2 exit /b 0
where node.exe >nul 2>nul
if errorlevel 1 (
  powershell.exe -NoProfile -Command "$v=winget.exe show --source winget --id OpenJS.NodeJS.LTS --exact --versions | ForEach-Object { if($_.Trim() -match '^24\.[0-9]+\.[0-9]+$'){[version]($_.Trim())} } | Sort-Object -Descending | Select-Object -First 1; if(!$v){exit 1}; winget.exe install --source winget --exact --id OpenJS.NodeJS.LTS --version ($v.ToString()) --architecture x64; exit $LASTEXITCODE"
  if errorlevel 1 echo Install Node 24 x64 manually using START-HERE.txt.
)
javac.exe -version 2>&1 | findstr /b /c:"javac 25." >nul
if errorlevel 1 winget.exe install --source winget --exact --id EclipseAdoptium.Temurin.25.JDK --architecture x64 --no-upgrade
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
set "FOUNDVC="
if exist "%VSWHERE%" (
  "%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath | findstr /r "." >nul && set "FOUNDVC=1"
)
if not defined FOUNDVC winget.exe install --source winget --exact --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended" --no-upgrade
where rustc.exe >nul 2>nul
if errorlevel 1 winget.exe install --source winget --exact --id Rustlang.Rustup --no-upgrade
winget.exe install --source winget --exact --id Microsoft.EdgeWebView2Runtime --no-upgrade
echo Review any failures above. Existing Visual Studio installations might need the C++ workload added in Visual Studio Installer.
echo Close this window and open Build-Perch.cmd in a fresh session to check the installed tools.
pause
exit /b 0
:missing
echo Windows Package Manager unavailable. Follow START-HERE.txt for manual installation.
pause
exit /b 1
