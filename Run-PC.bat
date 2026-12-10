@echo off
cd /d "%~dp0"
if not exist "dist\index.html" (
  echo Dang build ban PC...
  call npm run build
)
start "" http://127.0.0.1:4173
echo Nihongo Path dang chay tai http://127.0.0.1:4173 (dong cua so nay de tat).
call npm run preview
