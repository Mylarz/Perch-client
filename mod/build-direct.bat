@echo off
setlocal EnableDelayedExpansion

set JAVAC="C:\Program Files\Eclipse Adoptium\jdk-25.0.2.10-hotspot\bin\javac.exe"
set JAR_CMD="C:\Program Files\Eclipse Adoptium\jdk-25.0.2.10-hotspot\bin\jar.exe"

set DATA=C:\Users\nikla\AppData\Roaming\com.blossom.client
set PROC=%DATA%\instances\b8ff9330-ccfb-40b6-81b0-1800cd25395e\.fabric\processedMods
set LOADER=%DATA%\versions\fabric-loader-0.19.2-26.1.2\fabric-loader-0.19.2-26.1.2.jar

set "CP=%LOADER%;%PROC%\fabric-lifecycle-events-v1-4.0.6+a9b9c1764c-11c052413bc5b65b.jar;%PROC%\fabric-key-mapping-api-v1-2.0.4+e2bdee784c-d1ce15fddc2ab5e2.jar;%PROC%\fabric-rendering-v1-23.0.5+08c26e364c-1c5ee70e75424f2b.jar"

echo Building Blossom Client mod for MC 26.1.2...

if exist bin\out rmdir /s /q bin\out
mkdir bin\out

rem Write source files list with quoted paths
(for /r src\main\java %%f in (*.java) do echo "%%f") > src_files.txt

echo Compiling...
%JAVAC% --release 21 -classpath "%CP%" -d bin\out @src_files.txt

if errorlevel 1 (
  echo FAILED - see errors above
  del src_files.txt
  exit /b 1
)
del src_files.txt

echo Packaging...
xcopy /e /i /y src\main\resources bin\out >nul 2>&1

%JAR_CMD% --create --file blossom-client-mod.jar -C bin\out .
if errorlevel 1 ( echo JAR failed & exit /b 1 )

copy /y blossom-client-mod.jar "..\src-tauri\resources\blossom-client-mod.jar" >nul
echo.
echo SUCCESS - JAR copied to src-tauri/resources/
