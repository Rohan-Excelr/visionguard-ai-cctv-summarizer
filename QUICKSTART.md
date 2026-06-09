# Quick Start Guide - CCTV Video Summarization System

## 🚀 5-Minute Quick Start

### For Windows Users

1. **Download and Extract**
   - Navigate to the project folder: `d:\cctv part2`

2. **Run the Startup Script**
   ```bash
   run.bat
   ```
   - This will automatically:
     - Create virtual environment
     - Install all dependencies
     - Download YOLO model (~100MB, first run only)
     - Start the Flask server

3. **Open Browser**
   - Go to: http://localhost:5000

4. **Process Your Video**
   - Upload a video file
   - Configure options (optional)
   - Click "Start Processing"
   - Download results

5. **Stop Server**
   - Press `Ctrl+C` in the terminal

---

### For macOS/Linux Users

1. **Make Script Executable**
   ```bash
   chmod +x run.sh
   ```

2. **Run Startup Script**
   ```bash
   ./run.sh
   ```

3. **Open Browser**
   - Go to: http://localhost:5000

4. **Process Your Video** (same as Windows)

5. **Stop Server**
   - Press `Ctrl+C` in the terminal

---

## 📍 Manual Setup (if scripts don't work)

### Step 1: Create Virtual Environment
**Windows:**
```bash
python -m venv venv
venv\Scripts\activate
```

**macOS/Linux:**
```bash
python3 -m venv venv
source venv/bin/activate
```

### Step 2: Install Dependencies
```bash
pip install -r requirements.txt
```

### Step 3: Download YOLO Model
```bash
python -c "from ultralytics import YOLO; YOLO('yolov8n.pt')"
```

### Step 4: Start Application
```bash
python app.py
```

### Step 5: Access Web Interface
Open browser: http://localhost:5000

---

## 🎯 First-Time Test

### Test with Sample Video (Recommended)

Create a simple test video:

**Option A: Using Python**
```python
import cv2
import numpy as np

# Create 10-second test video
fourcc = cv2.VideoWriter_fourcc(*'mp4v')
out = cv2.VideoWriter('test_video.mp4', fourcc, 30.0, (640, 480))

for i in range(300):
    frame = np.random.randint(0, 255, (480, 640, 3), dtype=np.uint8)
    out.write(frame)

out.release()
print("Test video created: test_video.mp4")
```

**Option B: Using Online Resources**
- Download from: https://www.pexels.com/search/video/
- Choose any short video (CCTV-like content preferred)

### Process Test Video

1. Start application: `python app.py`
2. Open: http://localhost:5000
3. Upload test video
4. Use default settings
5. Click process
6. Wait for completion (2-5 minutes depending on system)
7. Download and review results

---

## ⚙️ Key Configuration Points

### For Faster Processing
```python
# Edit config.py
CONFIDENCE_THRESHOLD = 0.7  # More selective
YOLO_MODEL = 'yolov8n.pt'   # Nano (already set)
OUTPUT_FPS = 10             # Lower FPS if needed
```

### For Better Detection
```python
# Better accuracy but slower
CONFIDENCE_THRESHOLD = 0.3  # Less selective
ALPHA = 0.7                 # More emphasis on objects
BETA = 0.3                  # Less emphasis on motion
```

### For Maximum Compression
```python
# Reduce more frames
reduction_factor = 0.8      # Keep only 20% of frames
```

---

## 🐛 Common First-Run Issues & Fixes

### Issue 1: "Python not found"
**Fix:**
```bash
# Verify Python installation
python --version

# Or use python3
python3 --version

# Add to PATH if needed
```

### Issue 2: "Module not found"
**Fix:**
```bash
# Make sure virtual environment is activated
# Windows:
venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

# Reinstall requirements
pip install -r requirements.txt --force-reinstall
```

### Issue 3: "Port already in use"
**Fix:**
```bash
# Change port in app.py line ~50
# Change: port=5000
# To: port=5001

# Then run: python app.py
```

### Issue 4: "CUDA/GPU errors"
**Fix:**
- These errors can be ignored; system will use CPU
- Processing will be slower but functional
- No action needed if you don't have GPU

### Issue 5: Memory error with large videos
**Fix:**
```bash
# Process shorter videos first
# Or restart system to free memory
# Or use higher confidence threshold
```

---

## 📊 Expected Performance

### System Performance (Approximate)

**CPU Only (Intel i7, 8GB RAM):**
- 1-minute video: 2-3 minutes processing
- 5-minute video: 10-15 minutes processing

**GPU (NVIDIA RTX 3060, 12GB VRAM):**
- 1-minute video: 15-30 seconds processing
- 5-minute video: 1-2 minutes processing

**Output Size:**
- Processing time varies with video resolution and scene complexity
- Output typically 30-50% of input size with 50% frame reduction

---

## ✅ Verification Checklist

After successful first run, verify:

- [ ] Virtual environment activated
- [ ] Flask server running without errors
- [ ] Web interface accessible at http://localhost:5000
- [ ] Can upload test video
- [ ] Processing starts without error
- [ ] Summary video downloads successfully
- [ ] Statistics display correctly

---

## 🎓 Understanding the Results

### Output Statistics

- **Original Duration**: Total time of video
- **Summary Duration**: Time of compressed video
- **Reduction %**: Percentage of frames removed
- **Frames Kept**: Number of selected frames
- **Mean Score**: Average importance across frames
- **Output Size**: File size of summary video

### Quality Indicators

- **High Mean Score** (>0.5): Lots of important content
- **Low Std Dev** (<0.15): Consistent content throughout
- **High Reduction %** (>70%): Video had repetitive scenes
- **Low Reduction %** (<30%): Video is dynamic, few redundant frames

---

## 🔧 Next Steps

### For Development
1. Review code structure in `models/`, `services/`, `utils/`
2. Modify `config.py` for custom parameters
3. Extend with additional features
4. Deploy using Flask in production mode

### For Production Deployment
1. Change SECRET_KEY in config.py
2. Set FLASK_ENV=production
3. Use production WSGI server (Gunicorn, uWSGI)
4. Set up SSL/TLS certificates
5. Deploy on cloud (AWS, Azure, GCP)

### For Advanced Usage
1. Try different YOLO models: yolov8s, yolov8m, yolov8l
2. Adjust ALPHA/BETA weights for different content types
3. Implement custom object classes
4. Add real-time streaming support
5. Integrate with existing CCTV systems

---

## 📞 Need Help?

1. Check logs: `logs/` directory
2. Review README.md for detailed documentation
3. Verify all requirements installed: `pip list`
4. Test with different videos
5. Check system resources (RAM, CPU, disk space)

---

**You're ready to go!** 🎉

If everything works, you now have a production-ready AI-powered CCTV video summarization system.

Enjoy! 🎥✨
