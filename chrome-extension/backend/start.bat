@echo off
title DataPicker Backend Server
cd /d "%~dp0"

echo ========================================
echo   DataPicker v2.0 Backend
echo ========================================
echo.

if not exist "venv" goto CREATE_VENV
echo [1/3] venv found... OK
goto ACTIVATE

:CREATE_VENV
echo [1/3] Creating venv...
python -m venv venv
if errorlevel 1 goto NO_PYTHON
echo       Done

:ACTIVATE
call venv\Scripts\activate.bat

echo [2/3] Installing packages...
pip install -r requirements.txt -q
if errorlevel 1 goto PKG_FAIL
echo       Done

if not exist "datapicker.db" goto START
echo [2.5] Running DB migration...
python migrate_v2.py

:START
echo [3/3] Starting server...
echo.
echo   URL:  http://localhost:8002
echo   Docs: http://localhost:8002/docs
echo   Stop: Ctrl+C
echo ========================================
echo.
python main.py
pause
goto END

:NO_PYTHON
echo [ERROR] Python not found. Please install Python 3.11+
pause
goto END

:PKG_FAIL
echo [ERROR] Package install failed.
pause
goto END

:END
