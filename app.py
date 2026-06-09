"""
Main Flask Application
CCTV Video Summarization System
"""

import os
import sys
import logging
import subprocess
import threading
import time
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse, unquote
from urllib.request import Request, urlopen
from werkzeug.utils import secure_filename
from flask import Flask, render_template, request, jsonify, send_file, Response
from flask_cors import CORS

from config import CURRENT_CONFIG
from services.video_processor import VideoProcessor
from utils.intent_engine import IntentEngine
from utils.helpers import (
    setup_logger, allowed_file, get_video_duration_seconds,
    get_file_size_mb, save_metadata, cleanup_old_uploads
)

# Initialize Flask app
app = Flask(__name__)
app.config.from_object(CURRENT_CONFIG)

# Enable CORS
CORS(app)

# Setup logging
logger = setup_logger(__name__)

# Live analysis state
intent_engine = IntentEngine()
live_model = None
live_state_lock = threading.Lock()
LAST_FRAME = None
LIVE_STATE = {
    'intent': 'Waiting for stream',
    'explanation': [],
    'detections': []
}
FRAME_BUFFER = []


def get_live_model():
    global live_model

    if live_model is None:
        from ultralytics import YOLO
        from models.yolo_model import select_torch_device
        device = select_torch_device()
        live_model = YOLO("yolov8n.pt")
        try:
            live_model.to(device)
        except Exception as device_error:
            logger.warning(f"Could not move live YOLO model to {device}: {device_error}")
            device = 'cpu'
        live_model.device_name = device
        logger.info(f"Live YOLO model loaded successfully on device={device}")

    return live_model


def ensure_dependencies():
    """Ensure all required dependencies are installed"""
    required_packages = {
        'ultralytics': 'ultralytics',
        'cv2': 'opencv-python',
        'torch': 'torch',
    }

    missing_packages = []

    for import_name, package_name in required_packages.items():
        try:
            __import__(import_name)
        except ImportError:
            missing_packages.append(package_name)
            logger.warning(f"Missing package: {package_name}")

    if missing_packages:
        logger.info(f"Attempting to install missing packages: {missing_packages}")
        try:
            subprocess.check_call([
                sys.executable, "-m", "pip", "install", "--quiet"
            ] + missing_packages, timeout=120)
            logger.info("Successfully installed missing packages")
            return True
        except Exception as install_error:
            logger.error(f"Failed to auto-install packages: {install_error}")
            logger.error("Please run: pip install -r requirements.txt")
            return False

    return True


# Ensure dependencies before initializing VideoProcessor
logger.info("Checking dependencies...")
dependencies_ready = ensure_dependencies()

# Initialize video processor
logger.info("Initializing VideoProcessor...")
video_processor = None
initialization_error = None

try:
    video_processor = VideoProcessor()
    logger.info("VideoProcessor initialized successfully")
except ImportError as e:
    msg = f"Missing dependency - please install: pip install -r requirements.txt - Error: {e}"
    logger.error(msg)
    initialization_error = msg
except Exception as e:
    msg = f"Failed to initialize VideoProcessor: {e}"
    logger.error(msg)
    initialization_error = msg


@app.before_request
def before_request():
    """Clean up old uploads before each request"""
    # Cleanup every 10 requests (to avoid overhead)
    if os.environ.get('REQUEST_COUNT', '0') == '10':
        cleanup_old_uploads(max_age_hours=24)
        os.environ['REQUEST_COUNT'] = '0'
    else:
        os.environ['REQUEST_COUNT'] = str(int(os.environ.get('REQUEST_COUNT', '0')) + 1)


@app.route('/')
def index():
    """Render React UI"""
    logger.info("Index page accessed")
    return render_template('react.html', asset_version=int(datetime.now().timestamp()))


@app.route('/upload', methods=['POST'])
def upload_video():
    """
    Handle video upload

    Returns:
        JSON response with file info
    """
    logger.info("Video upload started")

    try:
        # Check if file is in request
        if 'video' not in request.files:
            logger.warning("No video file in request")
            return jsonify({'error': 'No video file provided'}), 400

        file = request.files['video']

        if file.filename == '':
            logger.warning("Empty filename")
            return jsonify({'error': 'No selected file'}), 400

        if not allowed_file(file.filename):
            logger.warning(f"Invalid file type: {file.filename}")
            return jsonify({
                'error': f'File type not allowed. Allowed: {", ".join(CURRENT_CONFIG.ALLOWED_EXTENSIONS)}'
            }), 400

        # Save file
        filename = secure_filename(file.filename)
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S_')
        filename = timestamp + filename

        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(filepath)

        logger.info(f"File saved: {filename}")

        # Get file information
        file_size_mb = get_file_size_mb(filepath)
        duration = get_video_duration_seconds(filepath)

        if file_size_mb > 500:
            os.remove(filepath)
            logger.warning(f"File too large: {file_size_mb} MB")
            return jsonify({'error': 'File too large (max 500MB)'}), 400

        response = {
            'success': True,
            'filename': filename,
            'filepath': filename,
            'size_mb': file_size_mb,
            'duration_seconds': duration
        }

        logger.info(f"Upload successful: {filename} ({file_size_mb:.2f}MB, {duration:.2f}s)")
        return jsonify(response)

    except Exception as e:
        logger.error(f"Error during upload: {e}")
        return jsonify({'error': str(e)}), 500


def extension_from_content_type(content_type):
    """Map common video content types to allowed extensions."""
    if not content_type:
        return None

    content_type = content_type.split(';', 1)[0].strip().lower()
    mapping = {
        'video/mp4': 'mp4',
        'video/x-msvideo': 'avi',
        'video/quicktime': 'mov',
        'video/x-matroska': 'mkv',
        'video/x-flv': 'flv',
        'video/x-ms-wmv': 'wmv',
        'video/webm': 'webm',
    }
    return mapping.get(content_type)


def infer_url_video_filename(video_url, content_type=None):
    """Infer a safe filename for a downloaded URL video."""
    parsed = urlparse(video_url)
    basename = os.path.basename(unquote(parsed.path or ''))

    if basename and allowed_file(basename):
        return secure_filename(basename)

    extension = extension_from_content_type(content_type) or 'mp4'
    return f"remote_video.{extension}"


def is_youtube_url(video_url):
    """Return True for common YouTube URL hosts."""
    host = (urlparse(video_url).netloc or '').lower()
    return host in {'youtu.be', 'www.youtu.be'} or host.endswith('youtube.com')


def download_youtube_video(video_url):
    """
    Download a YouTube-style URL with yt-dlp into the uploads folder.

    This is intentionally separate from the direct URL downloader so the
    regular upload/process pipeline still receives a normal local filename.
    """
    try:
        from yt_dlp import YoutubeDL
        from yt_dlp.utils import DownloadError
    except ImportError:
        return None, {
            'error': 'YouTube URLs require yt-dlp. Install it with: pip install yt-dlp'
        }, 400

    max_bytes = app.config['MAX_CONTENT_LENGTH']
    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S_')
    output_template = os.path.join(
        app.config['UPLOAD_FOLDER'],
        f"{timestamp}youtube_%(id)s.%(ext)s"
    )

    ydl_opts = {
        'outtmpl': output_template,
        'format': 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
        'merge_output_format': 'mp4',
        'noplaylist': True,
        'restrictfilenames': True,
        'quiet': True,
        'no_warnings': True,
        'max_filesize': max_bytes,
    }

    def clean_download_error(error):
        return re.sub(r'\x1b\[[0-9;]*m', '', str(error))

    try:
        with YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(video_url, download=True)
            prepared_path = ydl.prepare_filename(info)

        expected_prefix = f"{timestamp}youtube_"
        candidates = sorted(
            Path(app.config['UPLOAD_FOLDER']).glob(f"{expected_prefix}*"),
            key=lambda path: path.stat().st_mtime,
            reverse=True
        )

        downloaded_path = None
        for candidate in candidates:
            if candidate.is_file() and allowed_file(candidate.name):
                downloaded_path = candidate
                break

        if downloaded_path is None:
            prepared = Path(prepared_path)
            if prepared.exists() and allowed_file(prepared.name):
                downloaded_path = prepared

        if downloaded_path is None:
            return None, {'error': 'YouTube video download finished, but no supported video file was produced'}, 400

        file_size_mb = get_file_size_mb(str(downloaded_path))
        if file_size_mb > 500:
            downloaded_path.unlink(missing_ok=True)
            return None, {'error': 'Downloaded YouTube video is too large (max 500MB)'}, 400

        duration = get_video_duration_seconds(str(downloaded_path))
        if duration <= 0:
            downloaded_path.unlink(missing_ok=True)
            return None, {'error': 'Downloaded YouTube video could not be opened as a video'}, 400

        return {
            'filename': downloaded_path.name,
            'filepath': downloaded_path.name,
            'size_mb': file_size_mb,
            'duration_seconds': duration,
            'source_url': video_url,
            'source_type': 'youtube'
        }, None, 200

    except DownloadError as e:
        clean_error = clean_download_error(e)
        logger.warning(f"yt-dlp URL download failed: {clean_error}")
        return None, {'error': f'Unable to download YouTube video: {clean_error}'}, 400
    except Exception as e:
        logger.error(f"yt-dlp URL download failed: {e}", exc_info=True)
        return None, {'error': f'Unable to download YouTube video: {e}'}, 500


@app.route('/upload_url', methods=['POST'])
def upload_video_url():
    """
    Download a video from a URL into the normal uploads folder.

    The existing /process pipeline still receives a local filename, so this
    path does not alter the core video summarization contract.
    """
    logger.info("URL video upload started")

    try:
        data = request.get_json() or {}
        video_url = (data.get('url') or '').strip()

        if not video_url:
            return jsonify({'error': 'Video URL is required'}), 400

        parsed = urlparse(video_url)
        if parsed.scheme not in {'http', 'https'} or not parsed.netloc:
            return jsonify({'error': 'Only valid http/https video URLs are allowed'}), 400

        if is_youtube_url(video_url):
            download_data, error_data, status_code = download_youtube_video(video_url)
            if error_data:
                return jsonify(error_data), status_code

            download_data['success'] = True
            logger.info(
                f"YouTube URL upload successful: {download_data['filename']} "
                f"({download_data['size_mb']:.2f}MB, {download_data['duration_seconds']:.2f}s)"
            )
            return jsonify(download_data)

        request_headers = {
            'User-Agent': 'CCTVVideoSummarizer/1.0',
            'Accept': 'video/*,*/*;q=0.8'
        }
        url_request = Request(video_url, headers=request_headers)

        max_bytes = app.config['MAX_CONTENT_LENGTH']
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S_')

        with urlopen(url_request, timeout=30) as response:
            content_type = response.headers.get('Content-Type', '')
            content_length = response.headers.get('Content-Length')

            if content_length and int(content_length) > max_bytes:
                return jsonify({'error': 'Remote video is too large (max 500MB)'}), 400

            filename = infer_url_video_filename(video_url, content_type)
            if not allowed_file(filename):
                return jsonify({
                    'error': f'URL does not look like a supported video. Allowed: {", ".join(CURRENT_CONFIG.ALLOWED_EXTENSIONS)}'
                }), 400

            filename = timestamp + filename
            filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)

            downloaded = 0
            with open(filepath, 'wb') as output_file:
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break

                    downloaded += len(chunk)
                    if downloaded > max_bytes:
                        output_file.close()
                        os.remove(filepath)
                        return jsonify({'error': 'Remote video is too large (max 500MB)'}), 400

                    output_file.write(chunk)

        file_size_mb = get_file_size_mb(filepath)
        duration = get_video_duration_seconds(filepath)

        if duration <= 0:
            os.remove(filepath)
            return jsonify({
                'error': 'Downloaded URL could not be opened as a video. Use a direct video file URL, or a YouTube URL with yt-dlp installed.'
            }), 400

        response_data = {
            'success': True,
            'filename': filename,
            'filepath': filename,
            'size_mb': file_size_mb,
            'duration_seconds': duration,
            'source_url': video_url,
            'source_type': 'url'
        }

        logger.info(f"URL upload successful: {filename} ({file_size_mb:.2f}MB, {duration:.2f}s)")
        return jsonify(response_data)

    except Exception as e:
        logger.error(f"Error during URL upload: {e}", exc_info=True)
        return jsonify({'error': f'Unable to download video URL: {e}'}), 500


def process_video_file(filename, selected_class=None, confidence=None, reduction_factor=0.5, source_url=None, restricted_zones=None):
    """Run the existing summarization pipeline for a stored upload file."""
    if video_processor is None:
        logger.error("VideoProcessor not initialized")
        error_msg = initialization_error or "System not initialized - dependencies missing"
        install_cmd = "pip install -r requirements.txt"
        return {
            'error': error_msg,
            'fix': install_cmd,
            'details': f"{error_msg}\n\nFix: Run '{install_cmd}' in your terminal"
        }, 500

    confidence = float(confidence if confidence is not None else CURRENT_CONFIG.CONFIDENCE_THRESHOLD)
    reduction_factor = float(reduction_factor if reduction_factor is not None else 0.5)

    confidence = max(0.1, min(confidence, 0.95))
    reduction_factor = max(0.1, min(reduction_factor, 0.9))

    input_path = os.path.join(app.config['UPLOAD_FOLDER'], filename)
    if not os.path.exists(input_path):
        logger.warning(f"Input file not found: {input_path}")
        return {'error': 'File not found'}, 404

    base_name = os.path.splitext(filename)[0]
    output_filename = f"{base_name}_summary.mp4"
    output_path = os.path.join(app.config['OUTPUT_FOLDER'], output_filename)

    logger.info(f"Processing: {filename}")
    logger.info(f"Config: class={selected_class}, conf={confidence}, reduction={reduction_factor}")

    result = video_processor.process_video_complete(
        input_path,
        output_path,
        selected_class=selected_class,
        confidence=confidence,
        reduction_factor=reduction_factor,
        restricted_zones=restricted_zones
    )

    if not result.get('success'):
        logger.error(f"Processing failed: {result.get('error')}")
        return result, 500

    logger.info(f"Top frames: {len(result.get('top_frames', []))} frames")
    logger.info(f"SCI: {result.get('sci', 'N/A')}")
    logger.info(f"Timeline data points: {len(result.get('timeline_data', []))}")

    metadata = {
        'input_filename': filename,
        'output_filename': output_filename,
        'timestamp': datetime.now().isoformat(),
        'source_url': source_url,
        'restricted_zones': restricted_zones or [],
        'selected_class': selected_class,
        'confidence': confidence,
        'reduction_factor': reduction_factor,
        **result
    }

    metadata_path = output_path.replace('.mp4', '.json')
    save_metadata(metadata_path, metadata)

    result['input_filename'] = filename
    result['selected_class'] = selected_class
    result['confidence'] = confidence
    result['reduction_factor'] = reduction_factor
    result['source_url'] = source_url
    result['restricted_zones'] = restricted_zones or []

    logger.info("Processing completed successfully")
    return result, 200


@app.route('/process', methods=['POST'])
def process_video():
    """
    Process uploaded video

    Expected JSON:
    {
        "filename": "uploaded_filename",
        "selected_class": "person",
        "confidence": 0.5,
        "reduction_factor": 0.5
    }

    Returns:
        JSON response with processing results
    """
    logger.info("Video processing started")

    try:
        data = request.get_json()

        if not data:
            return jsonify({'error': 'No JSON data provided'}), 400

        filename = data.get('filename')
        selected_class = data.get('selected_class', None)
        confidence = float(data.get('confidence', CURRENT_CONFIG.CONFIDENCE_THRESHOLD))
        reduction_factor = float(data.get('reduction_factor', 0.5))
        source_url = data.get('source_url')
        restricted_zones = data.get('restricted_zones') or []

        if not filename:
            return jsonify({'error': 'Filename required'}), 400

        result, status_code = process_video_file(
            filename,
            selected_class=selected_class,
            confidence=confidence,
            reduction_factor=reduction_factor,
            source_url=source_url,
            restricted_zones=restricted_zones
        )
        return jsonify(result), status_code

    except Exception as e:
        logger.error(f"Error during processing: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500


@app.route('/download/<filename>')
def download_video(filename):
    """
    Download summarized video

    Args:
        filename: Name of output file

    Returns:
        Video file or error
    """
    try:
        filename = secure_filename(filename)
        filepath = os.path.join(app.config['OUTPUT_FOLDER'], filename)

        if not os.path.exists(filepath):
            logger.warning(f"Download file not found: {filepath}")
            return jsonify({'error': 'File not found'}), 404

        logger.info(f"Downloading: {filename}")
        return send_file(filepath, as_attachment=True)

    except Exception as e:
        logger.error(f"Error during download: {e}")
        return jsonify({'error': str(e)}), 500


# NEW CODE START - Frame image serving endpoint
@app.route('/api/frame/<int:frame_idx>')
def get_frame_image(frame_idx):
    """
    Serve frame image

    Args:
        frame_idx: Frame index

    Returns:
        Frame image or error
    """
    try:
        filename = f"frame_{frame_idx}.jpg"
        filepath = os.path.join('static', 'frames', filename)

        if not os.path.exists(filepath):
            logger.warning(f"Frame image not found: {filepath}")
            return jsonify({'error': 'Frame not found'}), 404

        logger.debug(f"Serving frame image: {filename}")
        return send_file(filepath, mimetype='image/jpeg')

    except Exception as e:
        logger.error(f"Error serving frame image: {e}")
        return jsonify({'error': str(e)}), 500
# NEW CODE END - Frame image serving endpoint


@app.route('/api/upload_frame/<path:filename>')
def get_upload_preview_frame(filename):
    """Serve a stable preview frame from an uploaded video for zone drawing."""
    try:
        import cv2

        safe_filename = secure_filename(filename)
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], safe_filename)

        if not os.path.exists(filepath):
            logger.warning(f"Upload preview not found: {filepath}")
            return jsonify({'error': 'Uploaded video not found'}), 404

        cap = cv2.VideoCapture(filepath)
        if not cap.isOpened():
            return jsonify({'error': 'Could not open uploaded video'}), 400

        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        target_frame = min(max(int(fps), 0), max(total_frames - 1, 0))
        if target_frame > 0:
            cap.set(cv2.CAP_PROP_POS_FRAMES, target_frame)

        success, frame = cap.read()
        if not success:
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            success, frame = cap.read()
        cap.release()

        if not success:
            return jsonify({'error': 'Could not read preview frame'}), 400

        ok, buffer = cv2.imencode('.jpg', frame, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
        if not ok:
            return jsonify({'error': 'Could not encode preview frame'}), 500

        return Response(buffer.tobytes(), mimetype='image/jpeg')

    except Exception as e:
        logger.error(f"Error serving upload preview frame: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500


@app.route('/api/status')
def get_status():
    """Get application status"""
    return jsonify({
        'status': 'online',
        'version': '1.0.0',
        'processor_initialized': video_processor is not None,
        'timestamp': datetime.now().isoformat()
    })


@app.route('/api/config')
def get_config():
    """Get application configuration"""
    return jsonify({
        'max_file_size_mb': CURRENT_CONFIG.MAX_CONTENT_LENGTH / (1024 * 1024),
        'allowed_formats': list(CURRENT_CONFIG.ALLOWED_EXTENSIONS),
        'object_classes': CURRENT_CONFIG.OBJECT_CLASSES,
        'default_confidence': CURRENT_CONFIG.CONFIDENCE_THRESHOLD,
        'yolo_model': CURRENT_CONFIG.YOLO_MODEL
    })


@app.route('/live')
def live_page():
    """Render React live analysis page"""
    logger.info("Live analysis page accessed")
    return render_template('react.html', asset_version=int(datetime.now().timestamp()))


def get_available_cameras():
    import cv2

    for index in range(4):
        cap = cv2.VideoCapture(index)
        if cap.isOpened():
            cap.release()
            yield index
        else:
            cap.release()


@app.route('/api/cameras')
def get_cameras():
    # Fast default for the UI. On Windows, probing camera indexes with OpenCV
    # can block for a long time when no device is present or a driver is busy.
    # The old UI already defaulted to Camera 0, so keep that path responsive.
    if os.environ.get('CCTV_SCAN_CAMERAS', '').lower() not in {'1', 'true', 'yes'}:
        cameras = [0]
    else:
        cameras = list(get_available_cameras())
    return jsonify({
        'cameras': cameras
    })


@app.route('/api/live_state')
def get_live_state():
    with live_state_lock:
        return jsonify({
            'intent': LIVE_STATE['intent'],
            'explanation': list(LIVE_STATE['explanation']),
            'detections': list(LIVE_STATE['detections'])
        })


def open_webcam(camera_index=0):
    import cv2

    cap = cv2.VideoCapture(camera_index)
    if cap.isOpened():
        logger.info(f"Webcam opened on index {camera_index}")
        return cap

    cap.release()

    for index in get_available_cameras():
        cap = cv2.VideoCapture(index)
        if cap.isOpened():
            logger.info(f"Webcam opened on index {index}")
            return cap
        cap.release()

    logger.error("Camera failed")
    return None


def save_frames_to_video(frames, output_path, fps=20):
    import cv2

    if not frames:
        raise ValueError("No frames captured")

    height, width = frames[0].shape[:2]
    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out = cv2.VideoWriter(output_path, fourcc, fps, (width, height))

    if not out.isOpened():
        raise ValueError("Cannot create live capture video")

    try:
        for frame in frames:
            out.write(frame)
    finally:
        out.release()


def generate_frames(cap):
    import cv2
    global LAST_FRAME, FRAME_BUFFER

    model = get_live_model()
    time.sleep(2)

    try:
        while True:
            ret, frame = cap.read()

            if not ret:
                continue

            LAST_FRAME = frame.copy()
            FRAME_BUFFER.append(frame.copy())

            results = model(
                frame,
                verbose=False,
                device=getattr(model, 'device_name', None),
                half=str(getattr(model, 'device_name', '')).startswith('cuda')
            )[0]

            detections = []
            for box in results.boxes:
                cls = int(box.cls[0])
                label = model.names[cls]
                x1, y1, x2, y2 = map(int, box.xyxy[0])
                conf = float(box.conf[0])

                detections.append({
                    'class': label,
                    'box': [x1, y1, x2, y2],
                    'confidence': round(conf, 4)
                })

            intent_data = intent_engine.analyze(detections)

            with live_state_lock:
                LIVE_STATE['intent'] = intent_data['intent']
                LIVE_STATE['explanation'] = intent_data['explanation']
                LIVE_STATE['detections'] = intent_data['detections']

            plotted_frame = results.plot()
            cv2.putText(
                plotted_frame,
                intent_data['intent'],
                (20, 40),
                cv2.FONT_HERSHEY_SIMPLEX,
                1,
                (0, 255, 0),
                2
            )

            ret, buffer = cv2.imencode('.jpg', plotted_frame)
            if not ret:
                continue

            frame_bytes = buffer.tobytes()

            yield (b'--frame\r\n'
                   b'Content-Type: image/jpeg\r\n\r\n' +
                   frame_bytes +
                   b'\r\n')
    finally:
        cap.release()


@app.route('/video_feed')
def video_feed():
    global FRAME_BUFFER

    try:
        camera_index = int(request.args.get('camera', 0))
    except (TypeError, ValueError):
        camera_index = 0

    FRAME_BUFFER = []
    cap = open_webcam(camera_index)
    if cap is None:
        return jsonify({'error': 'Camera failed'}), 503

    return Response(
        generate_frames(cap),
        mimetype='multipart/x-mixed-replace; boundary=frame'
    )


@app.route('/process_live', methods=['POST'])
def process_live():
    global FRAME_BUFFER

    try:
        if len(FRAME_BUFFER) == 0:
            return jsonify({'error': 'No frames captured'}), 400

        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S_')
        filename = f"{timestamp}live_input.mp4"
        temp_video_path = os.path.join(app.config['UPLOAD_FOLDER'], filename)

        save_frames_to_video(FRAME_BUFFER, temp_video_path)

        # Convert the recorded live clip to H264 when possible so the
        # "Original Video" player in the results UI is browser-compatible.
        if video_processor is not None:
            converted_live_path = temp_video_path.replace('.mp4', '_h264.mp4')
            try:
                if video_processor.convert_video_h264_ffmpeg(temp_video_path, converted_live_path):
                    os.replace(converted_live_path, temp_video_path)
                    logger.info("Live capture converted to H264 successfully")
            except Exception as conversion_error:
                logger.warning(f"Live capture conversion skipped: {conversion_error}")

        FRAME_BUFFER = []

        result, status_code = process_video_file(
            filename,
            selected_class=None,
            confidence=CURRENT_CONFIG.CONFIDENCE_THRESHOLD,
            reduction_factor=0.5
        )
        return jsonify(result), status_code

    except Exception as e:
        logger.error(f"Error during live processing: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500


@app.route('/api/evidence', methods=['POST'])
def get_evidence():
    import cv2
    global LAST_FRAME

    data = request.get_json() or {}
    box = data.get('box')
    label = data.get('label', 'Unknown')

    if LAST_FRAME is None:
        return jsonify({'error': 'No live frame available yet'}), 400

    if not box or len(box) != 4:
        return jsonify({'error': 'Invalid box'}), 400

    frame = LAST_FRAME.copy()
    height, width = frame.shape[:2]

    x1, y1, x2, y2 = [int(value) for value in box]
    x1 = max(0, min(x1, width - 1))
    y1 = max(0, min(y1, height - 1))
    x2 = max(x1 + 1, min(x2, width))
    y2 = max(y1 + 1, min(y2, height))

    crop = frame[y1:y2, x1:x2]
    if crop.size == 0:
        return jsonify({'error': 'Empty crop'}), 400

    evidence_dir = os.path.join('static', 'evidence')
    os.makedirs(evidence_dir, exist_ok=True)

    filename = f"evidence_{int(time.time() * 1000)}.jpg"
    save_path = os.path.join(evidence_dir, filename)
    cv2.imwrite(save_path, crop)

    return jsonify({
        'image': f"static/evidence/{filename}",
        'label': label
    })


@app.errorhandler(404)
def not_found(error):
    """Handle 404 errors"""
    return jsonify({'error': 'Resource not found'}), 404


@app.errorhandler(500)
def internal_error(error):
    """Handle 500 errors"""
    logger.error(f"Internal error: {error}")
    return jsonify({'error': 'Internal server error'}), 500


if __name__ == '__main__':
    logger.info("Starting Flask application...")
    logger.info(f"Debug mode: {app.debug}")
    logger.info(f"Upload folder: {app.config['UPLOAD_FOLDER']}")
    logger.info(f"Output folder: {app.config['OUTPUT_FOLDER']}")

    # Create folders if they don't exist
    os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
    os.makedirs(app.config['OUTPUT_FOLDER'], exist_ok=True)

    # Keep debug logs/errors, but disable the auto-reloader. The reloader
    # restarts the process when uploads/outputs/logs change, which can reset
    # long-running /process requests in the middle of YOLO inference.
    app.run(debug=True, host='0.0.0.0', port=5000, use_reloader=False, threaded=True)
