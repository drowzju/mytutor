@echo off
setlocal EnableExtensions

rem ---------------------------------------------------------------
rem  DeepTutor launcher - Windows helper for local runs.
rem    deeptutor.cmd          start detached and open the browser
rem    deeptutor.cmd stop     stop the running instance
rem    deeptutor.cmd status   show whether it is up
rem    deeptutor.cmd logs     open the launcher log
rem ---------------------------------------------------------------

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "DEEPTUTOR_HOME=%ROOT%"
set "DT=%ROOT%\.venv\Scripts\deeptutor.exe"
set "LOG=%ROOT%\data\user\runtime\launcher.log"
set "CA=%USERPROFILE%\.aicoding-hook\corporate-roots.pem"

if not exist "%DT%" goto :novenv

rem Corporate CA bundle. Without it every HTTPS call fails with
rem "No such file or directory", so only set it when the file is there.
if exist "%CA%" set "SSL_CERT_FILE=%CA%"

if /i "%~1"=="stop"   goto :stop
if /i "%~1"=="status" goto :status
if /i "%~1"=="logs"   goto :logs
goto :start


:start
curl -s -o nul --max-time 2 http://127.0.0.1:8001/health/ready
if not errorlevel 1 goto :already

echo Starting DeepTutor ...
"%DT%" start --detach
if errorlevel 1 goto :startfailed

echo.
echo   Frontend  http://127.0.0.1:3782
echo   Backend   http://127.0.0.1:8001
echo   Log       %LOG%
echo.
echo   The browser opens when the frontend is ready.
echo   A first run, or any frontend change, rebuilds it first: 1-2 minutes.
if "%~1"=="" timeout /t 8 >nul
exit /b 0

:already
echo DeepTutor is already running.
echo   Frontend  http://127.0.0.1:3782
echo   Backend   http://127.0.0.1:8001
start "" http://127.0.0.1:3782
if "%~1"=="" timeout /t 5 >nul
exit /b 0

:startfailed
echo.
echo [ERROR] Start failed. See %LOG%
if "%~1"=="" pause
exit /b 1


:stop
echo Stopping DeepTutor ...
"%DT%" stop
if "%~1"=="" timeout /t 5 >nul
exit /b 0


:status
curl -s -o nul --max-time 2 http://127.0.0.1:8001/health/ready
if errorlevel 1 goto :notrunning
echo DeepTutor is running.
echo   Frontend  http://127.0.0.1:3782
echo   Backend   http://127.0.0.1:8001
if "%~1"=="" pause
exit /b 0

:notrunning
echo DeepTutor is not running.
if "%~1"=="" pause
exit /b 0


:logs
if not exist "%LOG%" goto :nolog
start "" notepad "%LOG%"
exit /b 0

:nolog
echo No log yet: %LOG%
if "%~1"=="" pause
exit /b 1


:novenv
echo [ERROR] Virtual environment not found: %DT%
echo.
echo   Create it from the project root:
echo     python -m venv .venv
echo     .venv\Scripts\python.exe -m pip install -r requirements\modules\web.txt -r requirements\modules\providers.txt
echo     .venv\Scripts\python.exe -m pip install -e . --no-deps
if "%~1"=="" pause
exit /b 1
