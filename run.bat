@echo off
REM ==========================================
REM CCTV Video Summarization System - Startup Script
REM Windows Batch File
REM ==========================================

echo.
echo ============================================
echo CCTV Video Summarization System
echo ============================================
echo.

REM Check if Python is installed
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo ERROR: Python is not installed or not in PATH
    echo Please install Python 3.8+ from https://www.python.org/
    echo Make sure to check "Add Python to PATH" during installation
    pause
    exit /b 1
)

echo [✓] Python found
python --version

REM Check if virtual environment exists
if not exist "venv" (
    echo.
    echo [*] Creating virtual environment...
    python -m venv venv
    
    if %errorlevel% neq 0 (
        echo ERROR: Failed to create virtual environment
        pause
        exit /b 1
    )
    echo [✓] Virtual environment created
)

REM Activate virtual environment
echo.
echo [*] Activating virtual environment...
call venv\Scripts\activate.bat

if %errorlevel% neq 0 (
    echo ERROR: Failed to activate virtual environment
    pause
    exit /b 1
)
echo [✓] Virtual environment activated

REM Check if requirements are installed
pip show flask >nul 2>&1
if %errorlevel% neq 0 (
    echo.
    echo [*] Installing required packages...
    echo This may take a few minutes on first run...
    echo.
    pip install --upgrade pip
    pip install -r requirements.txt
    
    if %errorlevel% neq 0 (
        echo ERROR: Failed to install requirements
        pause
        exit /b 1
    )
    echo [✓] All requirements installed
)

REM Check and download YOLO model if needed
echo.
echo [*] Checking YOLO model...
python -c "from ultralytics import YOLO; YOLO('yolov8n.pt')" 2>nul
if %errorlevel% neq 0 (
    echo [*] Downloading YOLO model (first run, ~100MB)...
    python -c "from ultralytics import YOLO; YOLO('yolov8n.pt')"
    echo [✓] YOLO model ready
)

REM Start the application
echo.
echo ============================================
echo [✓] Starting CCTV Video Summarization System
echo ============================================
echo.
echo Starting Flask server on http://localhost:5000
echo Press Ctrl+C to stop the server
echo.

python app.py

pause
