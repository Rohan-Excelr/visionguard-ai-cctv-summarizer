# 🎥 AI-Based CCTV Video Summarization System

A production-ready Flask web application that intelligently summarizes CCTV surveillance videos using AI-powered object detection, motion analysis, and frame scoring.

## 📋 Table of Contents
  
- [Features](#features)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Configuration](#configuration)
- [Running the Application](#running-the-application)
- [API Documentation](#api-documentation)
- [Usage Guide](#usage-guide)
- [Project Structure](#project-structure)
- [Performance Optimization](#performance-optimization)
- [Troubleshooting](#troubleshooting)

## ✨ Features

### Core Functionality
- **AI Object Detection**: YOLO v8 (Nano) for real-time object detection
- **Motion Analysis**: Computes motion intensity using frame differencing
- **Importance Scoring**: Combined score from object density + motion intensity
- **Redundancy Removal**: SSIM-based duplicate frame elimination
- **Video Summarization**: Generates compressed video with key moments preserved

### Advanced Features
- **Object Filtering**: Filter analysis to specific object types (person, vehicle, etc.)
- **Confidence Tuning**: Adjustable detection confidence threshold
- **Frame Reduction**: Configurable target reduction percentage
- **Comprehensive Analytics**: Detailed statistics on processing results
- **Metadata Tracking**: JSON logs for each processed video

### User Interface
- **Modern Dashboard**: Bootstrap 5-powered responsive design
- **Drag & Drop Upload**: Easy file upload with visual feedback
- **Real-time Progress**: Live processing status updates
- **Video Preview**: In-browser video playback of results
- **Detailed Statistics**: Complete analysis metrics display

## 🏗️ Architecture

### Project Structure
```
project_root/
├── app.py                          # Main Flask application
├── config.py                       # Configuration management
├── requirements.txt                # Python dependencies
│
├── models/
│   └── yolo_model.py              # YOLO object detector
│
├── services/
│   ├── video_processor.py         # Main orchestrator
│   ├── motion_analysis.py         # Motion computation
│   ├── scoring.py                 # Frame importance scoring
│   └── redundancy.py              # Duplicate removal
│
├── static/
│   ├── css/
│   │   └── style.css              # Modern styling
│   ├── js/
│   │   └── main.js                # Frontend logic
│   └── uploads/
│       ├── *.mp4, *.avi           # Uploaded videos
│       └── output/                # Summary videos
│
├── templates/
│   ├── base.html                  # Base template
│   ├── index.html                 # Upload interface
│   └── result.html                # Results display
│
├── utils/
│   └── helpers.py                 # Utility functions
│
└── logs/
    └── *.log                      # Application logs
```

### Processing Pipeline

```
1. VIDEO UPLOAD
   ↓
2. FRAME EXTRACTION (OpenCV)
   ↓
3. OBJECT DETECTION (YOLO v8)
   ↓
4. MOTION ANALYSIS
   ├─ Frame differencing
   └─ Optical flow (optional)
   ↓
5. IMPORTANCE SCORING
   ├─ score = α·object_density + β·motion_intensity
   └─ Rank frames by importance
   ↓
6. REDUNDANCY REMOVAL (SSIM)
   ├─ Remove similar consecutive frames
   └─ Preserve temporal information
   ↓
7. VIDEO RECONSTRUCTION
   ├─ Write selected frames to output
   └─ Encode to MP4
   ↓
8. RESULTS & DOWNLOAD
   ├─ Display analytics
   └─ Provide download link
```

## 📦 Prerequisites

### System Requirements
- **OS**: Windows, macOS, or Linux
- **Python**: 3.8 or higher
- **RAM**: 4GB minimum (8GB recommended)
- **GPU**: Optional but recommended (NVIDIA with CUDA for faster processing)
- **Storage**: 2GB free space for dependencies

### Software Requirements
- Python 3.8+
- pip (Python package manager)
- Virtual environment support

## 🚀 Installation

### Step 1: Clone/Download Project
```bash
cd d:\cctv part2
```

### Step 2: Create Virtual Environment
**Windows:**
```bash
python -m venv venv
venv\Scripts\activate
```

**macOS/Linux:**
```bash
python -m venv venv
source venv/bin/activate
```

### Step 3: Install Dependencies
```bash
pip install -r requirements.txt
```

This will install:
- **Flask 3.0.0** - Web framework
- **Flask-CORS 4.0.0** - Cross-Origin Resource Sharing
- **OpenCV 4.8.1.78** - Computer vision library
- **PyTorch & TorchVision** - Deep learning framework
- **Ultralytics 8.0.195** - YOLO implementation
- **NumPy & Scikit-Image** - Numerical computing
- **Pillow** - Image processing

### Step 4: Download YOLO Model (First Run)
The application will automatically download the YOLO v8 nano model on first run (~100MB).

```bash
python -c "from ultralytics import YOLO; YOLO('yolov8n.pt')"
```

## ⚙️ Configuration

### Environment Variables (Optional)
Create a `.env` file in the project root:

```env
FLASK_ENV=development
SECRET_KEY=your-secret-key-here
LOG_LEVEL=INFO
```

### Configuration File (config.py)

Key parameters can be modified in `config.py`:

```python
# Object Detection
CONFIDENCE_THRESHOLD = 0.5           # Detection confidence (0-1)
YOLO_MODEL = 'yolov8n.pt'           # Model size (n, s, m, l, x)

# Scoring
ALPHA = 0.6                          # Weight for object density
BETA = 0.4                           # Weight for motion intensity

# Video Output
OUTPUT_FPS = 15                      # Frames per second
SSIM_THRESHOLD = 0.85               # Structural similarity threshold

# File Constraints
MAX_CONTENT_LENGTH = 500 * 1024 * 1024  # 500MB max upload
```

## ▶️ Running the Application

### Start the Server
```bash
python app.py
```

You should see:
```
 * Running on http://0.0.0.0:5000
 * Debug mode: on
```

### Access the Web Interface
Open your browser and navigate to:
```
http://localhost:5000
```

### Stop the Server
Press `Ctrl+C` in the terminal

## 📡 API Documentation

### Endpoints

#### 1. Upload Video
**POST** `/upload`

Upload a video file for processing.

**Request:**
```
Content-Type: multipart/form-data
- video: (binary file)
```

**Response (Success - 200):**
```json
{
  "success": true,
  "filename": "20240614_120000_sample.mp4",
  "filepath": "20240614_120000_sample.mp4",
  "size_mb": 45.23,
  "duration_seconds": 120.5
}
```

**Response (Error):**
```json
{
  "error": "File too large (max 500MB)"
}
```

#### 2. Process Video
**POST** `/process`

Start video processing.

**Request (JSON):**
```json
{
  "filename": "20240614_120000_sample.mp4",
  "selected_class": "person",
  "confidence": 0.5,
  "reduction_factor": 0.5
}
```

**Response (Success - 200):**
```json
{
  "success": true,
  "output_path": "/path/to/output_summary.mp4",
  "original_frames": 3600,
  "original_duration": 120.0,
  "original_duration_str": "00:02:00",
  "summary_frames": 1800,
  "summary_duration": 60.0,
  "summary_duration_str": "00:01:00",
  "reduction_percentage": 50.0,
  "fps": 15.0,
  "output_size_mb": 22.1,
  "statistics": {
    "mean": 0.45,
    "std": 0.12,
    "min": 0.05,
    "max": 0.95,
    "median": 0.42
  }
}
```

#### 3. Download Video
**GET** `/download/<filename>`

Download processed video file.

#### 4. Get Status
**GET** `/api/status`

Get application status.

**Response:**
```json
{
  "status": "online",
  "version": "1.0.0",
  "processor_initialized": true,
  "timestamp": "2024-06-14T12:00:00"
}
```

#### 5. Get Configuration
**GET** `/api/config`

Get application configuration.

**Response:**
```json
{
  "max_file_size_mb": 500,
  "allowed_formats": ["mp4", "avi", "mov", "mkv", "flv", "wmv", "webm"],
  "object_classes": ["Person", "Vehicle", "Bicycle", ...],
  "default_confidence": 0.5,
  "yolo_model": "yolov8n.pt"
}
```

## 💡 Usage Guide

### Basic Workflow

1. **Upload Video**
   - Click the upload area or drag & drop a video file
   - Wait for upload to complete
   - Verify file size and duration

2. **Configure Options**
   - Select specific object class (optional) - "All Objects" for complete analysis
   - Set confidence threshold (0.1-0.95) - higher = stricter detection
   - Set frame reduction target (10-90%) - target percentage of frames to keep

3. **Process**
   - Click "Start Processing"
   - Monitor progress bar
   - Wait for completion (time varies based on video length and system specs)

4. **Review Results**
   - View summarized video
   - Check statistics and analytics
   - Download processed video

### Advanced Usage

#### Example: Traffic Scene Analysis
```javascript
// Focus on vehicles with high confidence
{
  "selected_class": "vehicle",
  "confidence": 0.7,
  "reduction_factor": 0.3  // Keep 70% of frames
}
```

#### Example: Crowd Detection
```javascript
// Detect all people with conservative threshold
{
  "selected_class": "person",
  "confidence": 0.4,
  "reduction_factor": 0.6  // Keep 40% of frames
}
```

## 📊 Performance Optimization

### Processing Speed Tips

1. **Use YOLO Nano Model** (default)
   - Fastest inference
   - Good accuracy for most use cases
   - ~50 FPS on CPU

2. **Adjust Confidence Threshold**
   - Higher confidence = faster processing (fewer detections)
   - Lower confidence = more thorough but slower

3. **GPU Acceleration**
   - Install CUDA-compatible PyTorch
   - ~5-10x faster processing
   - Requires NVIDIA GPU

### Memory Usage
- ~1.5GB for 1 hour video (1080p)
- ~3GB for 4 hours
- System RAM >= 8GB recommended

### Disk Space
- Keep 10-20GB free for temporary files
- Output videos ~30-50% of input size

## 🔧 Troubleshooting

### Common Issues

#### 1. YOLO Model Not Downloading
**Problem:** `FileNotFoundError: yolov8n.pt`

**Solution:**
```bash
python -c "from ultralytics import YOLO; YOLO('yolov8n.pt')"
```

#### 2. Port Already in Use
**Problem:** `Address already in use`

**Solution:**
```bash
# Change port in app.py
app.run(port=5001)
```

#### 3. CUDA/GPU Issues
**Problem:** `RuntimeError: CUDA device not found`

**Solution:**
- Falls back to CPU automatically
- Or reinstall PyTorch CPU version

#### 4. Memory Error
**Problem:** `MemoryError` or `CUDA out of memory`

**Solution:**
- Reduce video resolution
- Process shorter clips
- Increase system RAM

#### 5. Slow Processing
**Problem:** Processing takes too long

**Solution:**
- Ensure GPU acceleration (if available)
- Reduce video resolution
- Use higher confidence threshold
- Close other applications

### Debug Mode

Enable detailed logging:

```python
# In app.py
if __name__ == '__main__':
    logger.info("Debug mode enabled")
    app.run(debug=True, host='0.0.0.0', port=5000)
```

Check logs:
```bash
# View today's log file
cat logs/20240614.log

# Follow log in real-time
tail -f logs/20240614.log
```

## 📝 Example Workflow

### Processing a CCTV Video

```bash
# 1. Activate environment
venv\Scripts\activate

# 2. Start application
python app.py

# 3. Open browser
# Navigate to http://localhost:5000

# 4. Upload video
# Drag person_detection.mp4 (200MB, 5 minutes)

# 5. Configure
# - Class: Person
# - Confidence: 0.6
# - Reduction: 50%

# 6. Process
# Wait ~2-3 minutes on CPU, ~20-30 seconds on GPU

# 7. Download
# Get compressed video (~100MB) with 50% frame reduction
# Key moments with people clearly preserved
```

## 🔬 Technical Details

### Scoring Formula
```
importance_score = (α × object_density) + (β × motion_intensity)

Where:
- α = 0.6 (weight for object density)
- β = 0.4 (weight for motion intensity)
- Both scores normalized to [0, 1]
```

### Motion Analysis
- **Frame Differencing**: Pixel-level intensity changes
- **Optical Flow**: Vector field of motion
- Threshold: 5% pixel change = motion detected

### SSIM Redundancy Removal
- Structural Similarity Index Measure (SSIM)
- Threshold: 0.85 = frames considered similar
- Preserves temporal continuity

## 📚 References

- **YOLO**: https://github.com/ultralytics/ultralytics
- **OpenCV**: https://opencv.org/
- **Flask**: https://flask.palletsprojects.com/
- **Bootstrap 5**: https://getbootstrap.com/
- **PyTorch**: https://pytorch.org/

## 📄 License

This project is provided as-is for educational and commercial use.

## 🤝 Contributing

Contributions are welcome! Areas for enhancement:
- Multi-GPU support
- Advanced tracking algorithms
- Custom model training
- Real-time streaming support
- Cloud deployment options

## 📞 Support

For issues or questions:
1. Check the Troubleshooting section
2. Review application logs in `/logs`
3. Verify system requirements
4. Test with sample video first

---

**Version**: 1.0.0  
**Last Updated**: 2024-06-14  
**Status**: Production Ready ✅
Testing Git