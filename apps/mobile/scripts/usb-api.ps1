# USB kabel orqali telefonda API ga ulanish
# Ishga tushirish: .\scripts\usb-api.ps1
$adb = "D:\Android\Sdk\platform-tools\adb.exe"
if (-not (Test-Path $adb)) {
  Write-Host "adb topilmadi: $adb" -ForegroundColor Red
  exit 1
}
& $adb reverse tcp:3001 tcp:3001
Write-Host "OK: telefon 127.0.0.1:3001 -> PC :3001" -ForegroundColor Green
& $adb reverse --list
