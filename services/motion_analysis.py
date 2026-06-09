"""
Motion Analysis Service
Computes motion intensity between consecutive frames
"""

import logging
from typing import Tuple, List
import numpy as np
import cv2
from utils.helpers import setup_logger

logger = setup_logger(__name__)

class MotionAnalyzer:
    """
    Analyzes motion between consecutive frames
    Uses frame differencing and optical flow techniques
    """
    
    def __init__(self, blur_kernel: Tuple[int, int] = (15, 15)):
        """
        Initialize motion analyzer
        
        Args:
            blur_kernel: Kernel size for Gaussian blur (for noise reduction)
        """
        self.blur_kernel = blur_kernel
        self.prev_frame = None
        self.prev_bw_frame = None
    
    def reset(self) -> None:
        """Reset previous frames"""
        self.prev_frame = None
        self.prev_bw_frame = None
    
    def compute_motion_intensity(self, current_frame: np.ndarray) -> float:
        """
        Compute motion intensity between current and previous frame
        Using frame differencing technique
        
        Args:
            current_frame: Current frame in BGR format
        
        Returns:
            Motion intensity score (0-1)
        """
        try:
            # Convert to grayscale
            gray = cv2.cvtColor(current_frame, cv2.COLOR_BGR2GRAY)
            
            # Apply Gaussian blur to reduce noise
            blurred = cv2.GaussianBlur(gray, self.blur_kernel, 0)
            
            if self.prev_bw_frame is None:
                # First frame
                self.prev_frame = current_frame.copy()
                self.prev_bw_frame = blurred.copy()
                return 0.0
            
            # Compute absolute difference
            frame_diff = cv2.absdiff(self.prev_bw_frame, blurred)
            
            # Threshold the difference
            _, thresh = cv2.threshold(frame_diff, 30, 255, cv2.THRESH_BINARY)
            
            # Calculate motion intensity (percentage of pixels that changed)
            motion_pixels = np.count_nonzero(thresh)
            total_pixels = thresh.size
            motion_intensity = motion_pixels / total_pixels
            
            # Update previous frame
            self.prev_frame = current_frame.copy()
            self.prev_bw_frame = blurred.copy()
            
            # Normalize to 0-1 range (typically max motion is ~30%)
            motion_intensity = min(motion_intensity, 1.0)
            
            return float(motion_intensity)
        
        except Exception as e:
            logger.error(f"Error computing motion intensity: {e}")
            return 0.0
    
    def compute_optical_flow(self, current_frame: np.ndarray) -> Tuple[float, np.ndarray]:
        """
        Compute optical flow for more advanced motion detection
        
        Args:
            current_frame: Current frame in BGR format
        
        Returns:
            Tuple of (motion_magnitude, flow)
        """
        try:
            gray = cv2.cvtColor(current_frame, cv2.COLOR_BGR2GRAY)
            
            if self.prev_bw_frame is None:
                self.prev_frame = current_frame.copy()
                self.prev_bw_frame = gray.copy()
                return 0.0, None
            
            # Calculate optical flow using Farneback algorithm
            flow = cv2.calcOpticalFlowFarneback(
                self.prev_bw_frame, gray, None,
                pyr_scale=0.5, levels=3, winsize=15,
                iterations=3, n8=False, poly_n=5, poly_sigma=1.1, flags=0
            )
            
            # Calculate magnitude of optical flow
            mag, _ = cv2.cartToPolar(flow[..., 0], flow[..., 1])
            motion_magnitude = np.mean(mag)
            
            # Normalize to 0-1 range
            motion_magnitude = min(motion_magnitude / 50, 1.0)
            
            # Update previous frame
            self.prev_frame = current_frame.copy()
            self.prev_bw_frame = gray.copy()
            
            return float(motion_magnitude), flow
        
        except Exception as e:
            logger.error(f"Error computing optical flow: {e}")
            return 0.0, None
    
    def batch_compute_motion(self, frames: List[np.ndarray]) -> List[float]:
        """
        Compute motion intensity for a batch of frames
        
        Args:
            frames: List of frames
        
        Returns:
            List of motion intensities
        """
        self.reset()
        motion_scores = []
        
        for frame in frames:
            intensity = self.compute_motion_intensity(frame)
            motion_scores.append(intensity)
        
        return motion_scores
