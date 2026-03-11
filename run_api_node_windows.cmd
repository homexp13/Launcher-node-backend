@echo off
setlocal
cd /d "%~dp0"

if not exist "node_modules" (
  echo [cm-api-node] Installing dependencies...
  call npm install
  if errorlevel 1 goto :error
)

echo [cm-api-node] Starting server...
call npm start
exit /b %errorlevel%

:error
echo [cm-api-node] Failed with exit code %errorlevel%
exit /b %errorlevel%
