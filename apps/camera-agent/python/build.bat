@echo off
setlocal
cd /d "%~dp0"

echo Avtomaktab kamera agenti - EXE yig'ish
echo.

python --version >nul 2>&1
if errorlevel 1 (
  echo Python topilmadi. https://python.org dan Python 3.11+ o'rnating.
  exit /b 1
)

python -m pip install -r requirements-build.txt
if errorlevel 1 exit /b 1

python -m PyInstaller build.spec --noconfirm --clean
if errorlevel 1 exit /b 1

if not exist release mkdir release
copy /Y dist\AvtomaktabCameraAgent.exe release\
if not exist release\config.json copy /Y config.example.json release\config.json

echo.
echo Tayyor: release\AvtomaktabCameraAgent.exe
echo release\config.json ni tahrirlang va exe ni ishga tushiring.
endlocal
