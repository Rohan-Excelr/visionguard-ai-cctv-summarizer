# CCTV Video Summarization System - Architecture & Design Document

## 📐 System Architecture Overview

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     CLIENT LAYER                            │
│              (Web Browser, HD Dashboard UI)                 │
└─────────────────────────┬───────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│                   API LAYER (Flask)                         │
│  /upload  /process  /download  /api/status  /api/config    │
└─────────────────────────┬───────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              SERVICE/BUSINESS LOGIC LAYER                   │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │   Video      │  │   Motion     │  │   Scoring    │      │
│  │  Processor   │  │  Analyzer    │  │   Engine     │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
│              ┌──────────────┐                               │
│              │  Redundancy  │                               │
│              │   Remover    │                               │
│              └──────────────┘                               │
└─────────────────────────┬───────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│               MODEL/ML INFERENCE LAYER                      │
│           YOLO v8 Nano - Object Detection                  │
└─────────────────────────┬───────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│             FRAMEWORK/LIBRARY LAYER                         │
│  OpenCV   |  PyTorch  |  NumPy  |  Scikit-Image  |  Flask  │
└─────────────────────────┬───────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│                    STORAGE LAYER                            │
│     Disk Storage (Input/Output Videos, Metadata, Logs)     │
└─────────────────────────────────────────────────────────────┘
```

---

## 🔄 Video Processing Pipeline

### Stage 1: Frame Extraction
**Component**: `VideoProcessor.extract_frames()`

```
Input Video (MP4, AVI, etc.)
        │
        ▼
   OpenCV VideoCapture
        │
        ▼
   Frame-by-Frame Extraction
        │
        ├─ Read frame with cv2.read()
        ├─ Optional resizing for speed
        └─ Skip frames if desired
        │
        ▼
   List of NumPy Arrays (BGR format)
   + Video metadata (FPS, duration, frame count)
```

**Key Functions:**
- `cv2.VideoCapture()`: Open video file
- `cap.get(cv2.CAP_PROP_FPS)`: Get FPS
- `cap.get(cv2.CAP_PROP_FRAME_COUNT)`: Get total frames
- `cap.read()`: Extract frame

**Output:**
```python
frames: List[np.ndarray]  # Shape: (H, W, 3) BGR
fps: float
duration: float (seconds)
total_frames: int
```

---

### Stage 2: Object Detection (YOLO)
**Component**: `YOLOObjectDetector`

```
Frames (List[np.ndarray])
        │
        ▼
  YOLO v8 Nano Model
        │
   ┌────┴────┬────────┬──────────┐
   ▼         ▼        ▼          ▼
Classes   Confidence  BBox   Probability
   │         │        │          │
   └────┬────┴────┬───┴──────┬───┘
        │         │          │
        ▼         ▼          ▼
  Object Detection Results (Per Frame)
  ├─ class_name: string
  ├─ confidence: float (0-1)
  ├─ bbox: [x1, y1, x2, y2]
  ├─ class_id: int
  └─ area: int

        │
        ▼
  Calculate Object Density
  density = total_object_area / frame_area
  (normalized to 0-1)
```

**Architecture:**
- Model: YOLOv8 Nano (`yolov8n.pt` - 6.3MB)
- Input size: 640×640 (auto-scaled)
- Classes: COCO 80 classes
- Speed: ~50 FPS (CPU), ~500 FPS (GPU)

**Key Detectable Objects:**
```python
OBJECT_CLASSES = [
    'Person', 'Vehicle', 'Bicycle', 'Motorcycle',
    'Bus', 'Train', 'Truck', 'Backpack', 'Handbag',
    'Suitcase', 'Dog', 'Cat', 'Bird', 'Umbrella',
    'Fire Hydrant', 'Traffic Light', 'Stop Sign',
    'Bench', 'Chair', 'Table', ... (80 total)
]
```

---

### Stage 3: Motion Analysis
**Component**: `MotionAnalyzer`

```
Current Frame (n)
    │
    ├─ Convert BGR → Grayscale
    ├─ Apply Gaussian Blur (reduce noise)
    │
    └─ Previous Frame (n-1)
        │
        └─ Also grayscale & blurred
        │
        ▼
  Compute Absolute Difference
  diff = |frame_n - frame_n-1|
        │
        ▼
  Threshold at 30 (CV_8U)
  Pixels above threshold = motion_pixels
        │
        ▼
  Calculate Motion Intensity
  intensity = motion_pixels / total_pixels
  (normalized to 0-1)
```

**Two Algorithms Available:**

1. **Frame Differencing** (default, fast)
   - Pixel-level intensity changes
   - Threshold: 30 (0-255 scale)
   - Speed: Real-time
   - Sensitivity: Medium

2. **Optical Flow** (optional, accurate)
   - Farneback algorithm
   - Calculates motion vectors
   - Speed: 10-30 FPS (CPU)
   - Sensitivity: High

**Output:**
```python
motion_intensity: float  # 0-1, where 1 = maximum change
```

---

### Stage 4: Importance Scoring
**Component**: `FrameScorer`

```
Object Density (per frame)          Motion Intensity (per frame)
    │                                       │
    ▼                                       ▼
 [0, 1]  ──────α─────→  ┌─────────────────┐
                        │  Combined Score │  ↑
 [0, 1]  ──────β─────→  │   importance    │  │
                        │  = α×dens +     │  │
                        │    β×motion     │  │ Score [0,1]
                        └─────────────────┘  ↑

Example Weights (from config.py):
- α = 0.6  (object density importance)
- β = 0.4  (motion importance)
- Normalize: α' = 0.6, β' = 0.4 (sum = 1.0)

Score Distribution:
- 0.0-0.2: Static, no objects (background)
- 0.2-0.5: Low importance (minimal activity)
- 0.5-0.7: Medium importance (some activity)
- 0.7-1.0: High importance (key moments)
```

**Ranking Process:**
```python
scores = [0.15, 0.42, 0.88, 0.25, 0.95, 0.12, ...]
sorted_indices = argsort(scores)[::-1]  # Descending order
# Result: [4, 2, 1, 3, 0, 5, ...]  (indices by importance)
```

---

### Stage 5: Frame Selection
**Component**: `FrameScorer` + `RedundancyRemover`

```
Key Importance Scores
    │
    ├─ Calculate optimal threshold for target reduction
    │  (e.g., reduce by 50% → keep top 50% of frames)
    │
    ├─ Select frames above threshold
    │  selected_indices = [f_i where score_i > threshold]
    │
    └─ Sort chronologically (maintain original sequence)
        │
        ▼
  Candidate Selected Frames
        │
        ├─ Not necessarily consecutive!
        ├─ Preserves temporal order
        └─ Removes low-importance frames
        │
        ▼
  Redundancy Check (SSIM)
    ├─ For each frame, compare with previous kept frame
    ├─ Compute: SSIM = structural_similarity(frame_i, frame_{i-1})
    │           (value: 0 = different, 1 = identical)
    │
    ├─ If SSIM > THRESHOLD (0.85): Similar, remove
    ├─ If SSIM < THRESHOLD: Different, keep
    │
    └─ Result: Final selected frames
        │
        ▼
  Final Frame Indices (chronological order)
  [0, 5, 12, 25, 37, 48, ...]
  (out of original 1000 frames)
```

**Selection Strategy:**

```python
# Method 1: Score-based (current)
threshold = compute_optimal_threshold(scores, reduction=0.5)
selected = [i for i, s in enumerate(scores) if s >= threshold]

# Method 2: Top-K (alternative)
selected = get_top_k_frames(scores, k=500)

# Method 3: Temporal distribution
selected = distribute_frames_uniformly(n_original, n_target)
```

---

### Stage 6: Video Reconstruction
**Component**: `VideoProcessor.create_summary_video()`

```
Selected Frame Indices
    [0, 5, 12, 25, 37, 48, ...]
        │
        ▼
  Extract frames in order
  frames_out = [frames[i] for i in selected_indices]
        │
        ├─ Determine output size from first frame
        │  (H, W, 3)
        │
        ├─ Create VideoWriter
        │  fourcc = cv2.VideoWriter_fourcc(*'mp4v')
        │  writer = cv2.VideoWriter(output_path, fourcc, fps, (W, H))
        │
        └─ Write frames sequentially
            │
            ▼
  Output MP4 Video
  ├─ Codec: H.264
        ├─ FPS: 15 (configurable)
        └─ Resolution: Original
        │
        ▼
  Summary Video Generated ✓
```

**Quality vs. Size Trade-off:**

| FPS | File Size | Quality | Use Case |
|-----|-----------|---------|----------|
| 24  | ~100%     | Excellent | Archive |
| 15  | ~65%      | Good | Default |
| 10  | ~45%      | Fair | Archive |
| 5   | ~25%      | Poor | Preview |

---

## 🗂️ Module Design

### Models Package (`models/yolo_model.py`)

**Responsibilities:**
- Load and manage YOLO model
- Run inference on frames
- Parse and format detection results
- Calculate object density

**Key Methods:**
```python
class YOLOObjectDetector:
    def __init__(model_name: str)
        # Load YOLO weights
    
    def detect_objects(frame: np.ndarray) → Dict
        # Returns: detections, object_count, object_counts
    
    def draw_detections(frame, detections) → np.ndarray
        # Annotate frame with bboxes
    
    def calculate_object_density(detections) → float
        # 0-1 score
    
    def filter_detections_by_class(detections, class_name) → List
        # Filter to specific object type
```

**Design Decisions:**
- Use YOLO Nano (fastest, smallest) by default
- Lazy loading of model (load on first use)
- Single model instance (memory efficient)
- Results cached when possible

---

### Services Package

#### `video_processor.py` (Orchestrator)
**Responsibilities:**
- Coordinate all processing stages
- Manage memory and resources
- Handle errors gracefully
- Generate summary statistics

**Key Method:**
```python
def process_video_complete(
    video_path: str,
    output_path: str,
    selected_class: str = None,
    confidence: float = 0.5,
    reduction_factor: float = 0.5
) → Dict:
    """Complete pipeline"""
    # 1. Extract frames
    # 2. Detect objects
    # 3. Analyze motion
    # 4. Calculate scores
    # 5. Select frames
    # 6. Create video
    return metadata
```

#### `motion_analysis.py`
**Responsibilities:**
- Compute motion intensity
- Maintain frame history
- Support multiple algorithms

**Algorithm:**
```python
Frame Differencing:
├─ Frame n-1 (grayscale, blurred)
├─ Frame n (grayscale, blurred)
├─ Difference = |F_n - F_{n-1}|
├─ Threshold at intensity 30
└─ Ratio = motion_pixels / total_pixels
```

#### `scoring.py`
**Responsibilities:**
- Combine object density and motion
- Rank frames by importance
- Calculate statistics
- Determine optimal thresholds

**Score Formula:**
```
score_i = α × density_i + β × motion_i

Where:
- α, β ∈ [0, 1], α + β = 1
- density_i ∈ [0, 1]
- motion_i ∈ [0, 1]
- Result: score_i ∈ [0, 1]
```

#### `redundancy.py`
**Responsibilities:**
- Calculate frame similarity
- Remove duplicate/similar frames
- Preserve temporal continuity

**SSIM Algorithm:**
```
SSIM(a, b) = (2μ_a μ_b + C1)(2σ_ab + C2) /
             ((μ_a² + μ_b² + C1)(σ_a² + σ_b² + C2))

Where:
- μ = mean
- σ = variance
- σ_ab = covariance
- C1, C2 = stability constants

Result: 0 (completely different) to 1 (identical)
```

---

### Application Layer (`app.py`)

**Responsibilities:**
- HTTP request/response handling
- File upload management
- Session/state management
- Error handling and logging

**Key Routes:**

| Route | Method | Purpose |
|-------|--------|---------|
| `/` | GET | Render dashboard |
| `/upload` | POST | Handle file upload |
| `/process` | POST | Start processing |
| `/download/<f>` | GET | Download result |
| `/api/status` | GET | System status |
| `/api/config` | GET | Configuration |

**Request/Response Flow:**

```
1. User uploads video
   ├─ POST /upload
   ├─ Validate file
   ├─ Save to disk
   └─ Return: {filename, size, duration}
   
2. User configures options
   ├─ Adjust sliders
   └─ Select class filter
   
3. User starts processing
   ├─ POST /process with JSON payload
   ├─ VideoProcessor.process_video_complete()
   └─ Return: {statistics, duration, frames, size}
   
4. User downloads result
   ├─ GET /download/output_filename.mp4
   └─ Send file from disk
```

---

## 💾 Data Structures

### Frame Detection Result
```python
{
    'detections': [
        {
            'bbox': [x1, y1, x2, y2],      # Pixel coordinates
            'confidence': 0.95,             # 0-1
            'class_id': 0,                  # 0-79 (COCO)
            'class_name': 'person',         # String
            'area': 15000                   # Pixels²
        },
        ...
    ],
    'object_count': 5,
    'object_counts': {'person': 3, 'car': 2},
    'frame_width': 1920,
    'frame_height': 1080,
    'success': True
}
```

### Processing Result
```python
{
    'success': True,
    'output_path': '/path/to/summary.mp4',
    'original_frames': 3600,
    'original_duration': 120.0,
    'summary_frames': 1800,
    'summary_duration': 60.0,
    'reduction_percentage': 50.0,
    'fps': 15.0,
    'output_size_mb': 22.1,
    'statistics': {
        'mean': 0.45,
        'std': 0.12,
        'min': 0.05,
        'max': 0.95,
        'median': 0.42,
        'q25': 0.25,
        'q75': 0.65
    }
}
```

---

## 🎯 Design Patterns Used

### 1. **Separation of Concerns**
- Models: Pure ML/detection logic
- Services: Business logic and algorithms
- App: HTTP and request handling
- Utils: Reusable utilities

### 2. **Orchestrator Pattern**
- `VideoProcessor` coordinates all components
- Each component has single responsibility
- Components are testable independently

### 3. **Configuration Object Pattern**
- `Config` class for settings
- Different environments (dev, prod, test)
- Easy parameter tuning

### 4. **Strategy Pattern**
- Multiple motion analysis strategies
- Multiple scoring algorithms
- Pluggable components

### 5. **Singleton Pattern**
- Single YOLO model instance
- VideoProcessor initialized once
- Resource efficient

---

## ⚙️ Configuration Hierarchy

```
1. Code Defaults (config.py)
   ├─ ALPHA = 0.6
   ├─ BETA = 0.4
   ├─ CONFIDENCE_THRESHOLD = 0.5
   └─ ...
        │
        ▼
2. Environment Variables (.env)
   ├─ Override specific settings
   ├─ LOG_LEVEL = INFO
   └─ SECRET_KEY = xyz
        │
        ▼
3. Runtime Parameters (API call)
   ├─ selected_class = 'person'
   ├─ confidence = 0.7
   └─ reduction_factor = 0.6
```

**Priority:** Runtime > Environment > Code Defaults

---

## 📊 Performance Considerations

### Memory Usage
```
1 hour video (1920×1080, 30 FPS):
├─ Original frames in RAM: ~500 MB
├─ YOLO model: ~300 MB
├─ Processing buffers: ~200 MB
└─ Total: ~1 GB

Recommendation: 8GB RAM minimum for 4+ hours
```

### Processing Speed
```
CPU (Intel i7, 8 cores):
├─ Frame extraction: ~100 FPS
├─ YOLO inference: ~30 FPS (batch)
├─ Motion analysis: ~500 FPS
├─ Overall: ~15-20 FPS

GPU (NVIDIA RTX 3060):
├─ YOLO inference: ~300 FPS (batch)
├─ Overall: ~150-200 FPS

For 1-hour video (108,000 frames @ 30 FPS):
├─ CPU: ~1.5 hours
└─ GPU: ~10 minutes
```

### Optimization Strategies
1. **Batch Processing**: Process frames in batches for YOLO
2. **Frame Skipping**: Skip every Nth frame if tempo allows
3. **Resolution Reduction**: Process at lower resolution internally
4. **GPU Acceleration**: Use CUDA if available
5. **Lazy Loading**: Load YOLO model only when needed

---

## 🔐 Security Considerations

### Input Validation
- File type checking (whitelist extensions)
- File size limits (500MB max)
- Path traversal prevention (secure_filename)
- Input parameter validation

### Data Security
- Uploaded files in isolated directory
- Automatic cleanup of old files
- No sensitive data in logs
- Metadata stored separately

### Production Deployment
- Change SECRET_KEY
- Enable HTTPS/TLS
- Use production WSGI server
- Set DEBUG=False
- Implement rate limiting
- Add authentication if needed

---

## 🧪 Testing Strategy

### Unit Tests (TBD)
```python
def test_yolo_detection():
    # Test detection accuracy
    
def test_motion_calculation():
    # Verify motion algorithm
    
def test_scoring_logic():
    # Test score calculation
    
def test_redundancy_removal():
    # Test SSIM similarity
```

### Integration Tests (TBD)
```python
def test_complete_pipeline():
    # End-to-end processing
    
def test_api_endpoints():
    # HTTP requests
    
def test_file_handling():
    # Upload/download
```

---

## 🚀 Future Enhancements

### Short Term
- [ ] Batch video processing
- [ ] Video streaming support
- [ ] Custom YOLO fine-tuning
- [ ] Advanced filtering UI
- [ ] Real-time preview

### Medium Term
- [ ] Multi-GPU support
- [ ] Cloud deployment templates
- [ ] REST API authentication
- [ ] Advanced analytics dashboard
- [ ] Video annotation output

### Long Term
- [ ] Real-time CCTV integration
- [ ] Distributed processing
- [ ] Machine learning-based scoring
- [ ] Custom model support
- [ ] Multi-language UI

---

## 📚 Dependency Justification

| Dependency | Version | Purpose | Alternatives |
|------------|---------|---------|--------------|
| Flask | 3.0.0 | Web framework | Django, FastAPI |
| OpenCV | 4.8.1 | Video I/O, image ops | Pillow, scikit-image |
| PyTorch | 2.1.1 | Deep learning | TensorFlow |
| Ultralytics | 8.0 | YOLO implementation | - (canonical) |
| NumPy | 1.24.3 | Array operations | - (required) |
| scikit-image | 0.22.0 | SSIM calculation | OpenCV (built-in) |
| Pillow | 10.1.0 | Image ops fallback | OpenCV |

---

## 🔍 Code Quality Metrics

### Target Metrics
- **Code Coverage**: >80%
- **Cyclomatic Complexity**: <10
- **Documentation**: 100% public APIs
- **Type Hints**: 100% type coverage
- **Linting**: PEP 8 compliant

### Quality Tools
```bash
# Code formatting
black app.py

# Linting
pylint app.py

# Type checking
mypy app.py

# Coverage
pytest --cov=.
```

---

**Document Version**: 1.0  
**Last Updated**: 2024-06-14  
**Status**: Complete ✅
