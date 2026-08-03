@echo off
setlocal
cd /d "%~dp0"

if not exist AvtomaktabCameraAgent.exe (
  echo AvtomaktabCameraAgent.exe topilmadi. Avval build.bat ni ishga tushiring.
  exit /b 1
)

set "INSTALL_DIR=%ProgramFiles%\Avtomaktab\CameraAgent"
echo O'rnatish: %INSTALL_DIR%

if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"
copy /Y AvtomaktabCameraAgent.exe "%INSTALL_DIR%\"
if not exist "%INSTALL_DIR%\config.json" (
  copy /Y config.example.json "%INSTALL_DIR%\config.json"
  echo config.json yaratildi - token kiriting: %INSTALL_DIR%\config.json
)

set "SHORTCUT=%USERPROFILE%\Desktop\Avtomaktab Kamera Agent.lnk"
powershell -NoProfile -Command ^
  "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%SHORTCUT%');" ^
  "$s.TargetPath='%INSTALL_DIR%\AvtomaktabCameraAgent.exe';" ^
  "$s.WorkingDirectory='%INSTALL_DIR%';" ^
  "$s.Save()"

echo.
echo O'rnatildi. Desktop shortcut yaratildi.
echo Keyin %INSTALL_DIR%\config.json ga API URL va token kiriting.
endlocal
