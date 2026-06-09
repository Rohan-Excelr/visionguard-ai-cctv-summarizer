"""
Utility helpers for CCTV Video Summarization System
Contains common functions used across modules
"""

import os
import logging
import json
from datetime import datetime
from pathlib import Path
from typing import List, Tuple, Dict, Any
import cv2
import numpy as np
from config import CURRENT_CONFIG, LOG_DIR

# Setup logging
def setup_logger(name: str) -> logging.Logger:
    """
    Setup logger with file and console handlers
    
    Args:
        name: Logger name (usually __name__)
    
    Returns:
        Configured logger instance
    """
    logger = logging.getLogger(name)
    logger.setLevel(getattr(logging, CURRENT_CONFIG.LOG_LEVEL))
    
    # Prevent duplicate handlers
    if logger.handlers:
        return logger
    
    # Console handler
    console_handler = logging.StreamHandler()
    console_handler.setFormatter(
        logging.Formatter(CURRENT_CONFIG.LOG_FORMAT)
    )
    logger.addHandler(console_handler)
    
    # File handler
    log_file = LOG_DIR / f"{datetime.now().strftime('%Y%m%d')}.log"
    file_handler = logging.FileHandler(log_file)
    file_handler.setFormatter(
        logging.Formatter(CURRENT_CONFIG.LOG_FORMAT)
    )
    logger.addHandler(file_handler)
    
    return logger

logger = setup_logger(__name__)

def allowed_file(filename: str, allowed_extensions: set = None) -> bool:
    """
    Check if file has allowed extension
    
    Args:
        filename: Name of the file
        allowed_extensions: Set of allowed extensions
    
    Returns:
        True if file is allowed, False otherwise
    """
    if allowed_extensions is None:
        allowed_extensions = CURRENT_CONFIG.ALLOWED_EXTENSIONS
    
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in allowed_extensions

def get_file_size_mb(filepath: str) -> float:
    """
    Get file size in MB
    
    Args:
        filepath: Path to file
    
    Returns:
        File size in MB
    """
    return os.path.getsize(filepath) / (1024 * 1024)

def get_video_duration_seconds(filepath: str) -> float:
    """
    Get video duration in seconds
    
    Args:
        filepath: Path to video file
    
    Returns:
        Duration in seconds
    """
    try:
        cap = cv2.VideoCapture(filepath)
        fps = cap.get(cv2.CAP_PROP_FPS)
        frame_count = cap.get(cv2.CAP_PROP_FRAME_COUNT)
        cap.release()
        
        if fps <= 0:
            return 0
        return frame_count / fps
    except Exception as e:
        logger.error(f"Error getting video duration: {e}")
        return 0

def format_seconds(seconds: float) -> str:
    """
    Format seconds to HH:MM:SS format
    
    Args:
        seconds: Duration in seconds
    
    Returns:
        Formatted time string
    """
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    secs = int(seconds % 60)
    return f"{hours:02d}:{minutes:02d}:{secs:02d}"

def create_thumbnail(frame: np.ndarray, size: Tuple[int, int] = (150, 150)) -> np.ndarray:
    """
    Create thumbnail from frame
    
    Args:
        frame: Input frame
        size: Thumbnail size (width, height)
    
    Returns:
        Thumbnail image
    """
    return cv2.resize(frame, size, interpolation=cv2.INTER_AREA)

def save_image_to_base64(image: np.ndarray) -> str:
    """
    Convert image to base64 string for embedding in HTML
    
    Args:
        image: Image array
    
    Returns:
        Base64 encoded string
    """
    import base64
    _, buffer = cv2.imencode('.jpg', image)
    img_base64 = base64.b64encode(buffer).decode('utf-8')
    return f"data:image/jpeg;base64,{img_base64}"

def cleanup_old_uploads(max_age_hours: int = 24) -> None:
    """
    Remove old uploaded files to save space
    
    Args:
        max_age_hours: Maximum age of files to keep (in hours)
    """
    try:
        upload_dir = Path(CURRENT_CONFIG.UPLOAD_FOLDER)
        current_time = datetime.now().timestamp()
        
        for file_path in upload_dir.rglob('*'):
            if file_path.is_file():
                file_age_hours = (current_time - file_path.stat().st_mtime) / 3600
                if file_age_hours > max_age_hours:
                    file_path.unlink()
                    logger.info(f"Deleted old file: {file_path}")
    except Exception as e:
        logger.error(f"Error cleaning up old uploads: {e}")

def save_metadata(filepath: str, metadata: Dict[str, Any]) -> None:
    """
    Save processing metadata to JSON file
    
    Args:
        filepath: Path to save metadata
        metadata: Dictionary containing metadata
    """
    try:
        with open(filepath, 'w') as f:
            json.dump(metadata, f, indent=4)
        logger.info(f"Metadata saved: {filepath}")
    except Exception as e:
        logger.error(f"Error saving metadata: {e}")

def load_metadata(filepath: str) -> Dict[str, Any]:
    """
    Load metadata from JSON file
    
    Args:
        filepath: Path to metadata file
    
    Returns:
        Dictionary containing metadata
    """
    try:
        with open(filepath, 'r') as f:
            return json.load(f)
    except Exception as e:
        logger.error(f"Error loading metadata: {e}")
        return {}
