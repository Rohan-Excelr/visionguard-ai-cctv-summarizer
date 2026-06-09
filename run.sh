#!/bin/bash

# ==========================================
# CCTV Video Summarization System - Startup Script
# Bash Script for macOS/Linux
# ==========================================

echo ""
echo "============================================"
echo "CCTV Video Summarization System"
echo "============================================"
echo ""

# Check if Python is installed
if ! command -v python3 &> /dev/null; then
    echo "ERROR: Python 3 is not installed"
    echo "Please install Python 3.8+ from https://www.python.org/"
    exit 1
fi

echo "[✓] Python found"
python3 --version

# Check if virtual environment exists
if [ ! -d "venv" ]; then
    echo ""
    echo "[*] Creating virtual environment..."
    python3 -m venv venv
    
    if [ $? -ne 0 ]; then
        echo "ERROR: Failed to create virtual environment"
        exit 1
    fi
    echo "[✓] Virtual environment created"
fi

# Activate virtual environment
echo ""
echo "[*] Activating virtual environment..."
source venv/bin/activate

if [ $? -ne 0 ]; then
    echo "ERROR: Failed to activate virtual environment"
    exit 1
fi
echo "[✓] Virtual environment activated"

# Check if requirements are installed
pip show flask > /dev/null 2>&1
if [ $? -ne 0 ]; then
    echo ""
    echo "[*] Installing required packages..."
    echo "This may take a few minutes on first run..."
    echo ""
    pip install --upgrade pip
    pip install -r requirements.txt
    
    if [ $? -ne 0 ]; then
        echo "ERROR: Failed to install requirements"
        exit 1
    fi
    echo "[✓] All requirements installed"
fi

# Check and download YOLO model if needed
echo ""
echo "[*] Checking YOLO model..."
python -c "from ultralytics import YOLO; YOLO('yolov8n.pt')" 2>/dev/null
if [ $? -ne 0 ]; then
    echo "[*] Downloading YOLO model (first run, ~100MB)..."
    python -c "from ultralytics import YOLO; YOLO('yolov8n.pt')"
    echo "[✓] YOLO model ready"
fi

# Start the application
echo ""
echo "============================================"
echo "[✓] Starting CCTV Video Summarization System"
echo "============================================"
echo ""
echo "Starting Flask server on http://localhost:5000"
echo "Press Ctrl+C to stop the server"
echo ""

python app.py
