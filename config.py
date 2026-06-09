"""
Configuration module for CCTV Video Summarization System
Handles all application settings, paths, and constants
"""

import os
from pathlib import Path

# Base paths
BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / 'static' / 'uploads'
OUTPUT_DIR = BASE_DIR / 'static' / 'uploads' / 'output'
LOG_DIR = BASE_DIR / 'logs'

# Create necessary directories if they don't exist
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
LOG_DIR.mkdir(parents=True, exist_ok=True)

class Config:
    """Base configuration"""
    SECRET_KEY = os.environ.get('SECRET_KEY') or 'dev-secret-key-change-in-production'
    
    # Flask settings
    MAX_CONTENT_LENGTH = 500 * 1024 * 1024  # 500MB max file size
    UPLOAD_FOLDER = str(UPLOAD_DIR)
    OUTPUT_FOLDER = str(OUTPUT_DIR)
    
    # Video processing settings
    ALLOWED_EXTENSIONS = {'mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm'}
    
    # YOLO and Object Detection
    YOLO_MODEL = 'yolov8n.pt'  # nano model for speed
    CONFIDENCE_THRESHOLD = 0.5
    
    # Scoring parameters
    ALPHA = 0.6  # Weight for object density
    BETA = 0.4   # Weight for motion intensity
    
    # Frame processing
    FRAME_SKIP_RATIO = 1  # Process every nth frame (1 = process all)
    MOTION_THRESHOLD = 5  # Minimum motion intensity to consider
    
    # Redundancy removal
    SSIM_THRESHOLD = 0.85  # Structural similarity threshold for removing duplicates
    
    # Video output
    OUTPUT_FPS = 15
    FOURCC = 'libx264'  # Video codec
    
    # Object classes to detect (from COCO)
    OBJECT_CLASSES = [
        'Person', 'Vehicle', 'Bicycle', 'Motorcycle', 'Bus', 'Train', 'Truck',
        'Backpack', 'Handbag', 'Suitcase', 'Dog', 'Cat', 'Bird', 'Umbrella',
        'Fire Hydrant', 'Traffic Light', 'Stop Sign', 'Bench', 'Chair', 'Table'
    ]
    
    # Logging
    LOG_LEVEL = os.environ.get('LOG_LEVEL') or 'INFO'
    LOG_FORMAT = '%(asctime)s - %(name)s - %(levelname)s - %(message)s'

class DevelopmentConfig(Config):
    """Development configuration"""
    DEBUG = True
    TESTING = False

class ProductionConfig(Config):
    """Production configuration"""
    DEBUG = False
    TESTING = False
    SECRET_KEY = os.environ.get('SECRET_KEY') or 'change-this-in-production'

class TestingConfig(Config):
    """Testing configuration"""
    TESTING = True
    DEBUG = True

# Select config based on environment
config = os.environ.get('FLASK_ENV') or 'development'
CONFIG_DICT = {
    'development': DevelopmentConfig,
    'production': ProductionConfig,
    'testing': TestingConfig
}

CURRENT_CONFIG = CONFIG_DICT.get(config, DevelopmentConfig)
