@echo off
setlocal

set "SCRIPT_DIR=%~dp0"
set "MOD_DIR=%SCRIPT_DIR%blossom-mod"
set "OUT_DIR=%SCRIPT_DIR%src-tauri\resources"
set "WRAPPER_JAR=%MOD_DIR%\gradle\wrapper\gradle-wrapper.jar"

echo [Blossom] ============================================
echo [Blossom]  Building Fabric mod for Minecraft 1.21.4
echo [Blossom] ============================================

rem ── Step 1: Bootstrap Gradle wrapper JAR if missing ──────────────────────
if not exist "%WRAPPER_JAR%" (
    echo [Blossom] Gradle wrapper JAR not found. Downloading...
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$out = '%WRAPPER_JAR%'.Replace('\','\\'); " ^
      "$url = 'https://raw.githubusercontent.com/gradle/gradle/v8.10.2/gradle/wrapper/gradle-wrapper.jar'; " ^
      "[System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($out)) | Out-Null; " ^
      "Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing; " ^
      "if (Test-Path $out) { Write-Host '[Blossom] Wrapper JAR downloaded.' } " ^
      "else { Write-Error '[Blossom] FAILED to download wrapper JAR.'; exit 1 }"
    if errorlevel 1 (
        echo [Blossom] Could not download Gradle wrapper JAR.
        echo [Blossom] Please run: cd blossom-mod ^&^& gradle wrapper --gradle-version 8.10.2
        exit /b 1
    )
)

rem ── Step 2: Build the mod ─────────────────────────────────────────────────
cd /d "%MOD_DIR%"
echo [Blossom] Running: gradlew build --no-daemon
call gradlew.bat build --no-daemon
if errorlevel 1 (
    echo [Blossom] Build FAILED — see output above.
    exit /b 1
)

rem ── Step 3: Copy JAR to resources ────────────────────────────────────────
echo [Blossom] Copying JAR to src-tauri\resources...
if not exist "%OUT_DIR%" mkdir "%OUT_DIR%"

set "COPIED="
for %%f in ("build\libs\blossom-client-mod-*.jar") do (
    echo %%~nf | findstr /i "sources" >nul
    if errorlevel 1 (
        copy /Y "%%f" "%OUT_DIR%\blossom-client-mod.jar" >nul
        echo [Blossom] Copied %%~nxf  ->  src-tauri\resources\blossom-client-mod.jar
        set "COPIED=yes"
    )
)

if not defined COPIED (
    echo [Blossom] WARNING: No output JAR found in build\libs\
    exit /b 1
)

echo [Blossom] Build complete.
endlocal
