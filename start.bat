@echo off
setlocal
title ShowProof
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js was not found on this PC.
    echo Install Node 22.5 or newer from https://nodejs.org then run this again.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo First run - installing dependencies, this takes a minute...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed. See the message above.
        pause
        exit /b 1
    )
)

if "%PORT%"=="" set "PORT=3000"

echo ============================================
echo  ShowProof is starting...
echo  Gallery: http://localhost:%PORT%/g/sunshine-pressure-washing
echo  Admin:   http://localhost:%PORT%/admin  (admin / showproof-dev-change-me)
echo  Press Ctrl+C to stop the server.
echo ============================================

REM Open the sample gallery in the browser shortly after the server boots.
powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep 2; Start-Process 'http://localhost:%PORT%/g/sunshine-pressure-washing'"

call npm start

echo.
echo ShowProof has stopped.
pause
endlocal
