"""
Redundancy Removal Module
Uses SSIM (Structural Similarity Index Measure) to remove similar frames
"""

import logging
from typing import List, Tuple
import numpy as np
import cv2
from skimage import metrics

from config import CURRENT_CONFIG
from utils.helpers import setup_logger

logger = setup_logger(__name__)

class RedundancyRemover:
    """
    Removes redundant/similar frames using SSIM
    """
    
    def __init__(self, ssim_threshold: float = None):
        """
        Initialize redundancy remover
        
        Args:
            ssim_threshold: SSIM threshold for considering frames as duplicates
                           (default: from config)
        """
        self.ssim_threshold = ssim_threshold or CURRENT_CONFIG.SSIM_THRESHOLD
        logger.info(f"RedundancyRemover initialized: SSIM threshold={self.ssim_threshold}")
    
    def compute_ssim(self, frame1: np.ndarray, frame2: np.ndarray) -> float:
        """
        Compute SSIM between two frames
        
        Args:
            frame1: First frame (grayscale)
            frame2: Second frame (grayscale)
        
        Returns:
            SSIM score (0-1), where 1 = identical
        """
        try:
            # Convert to grayscale if needed
            if len(frame1.shape) == 3:
                frame1 = cv2.cvtColor(frame1, cv2.COLOR_BGR2GRAY)
            if len(frame2.shape) == 3:
                frame2 = cv2.cvtColor(frame2, cv2.COLOR_BGR2GRAY)
            
            # Resize to same size if needed
            if frame1.shape != frame2.shape:
                frame2 = cv2.resize(frame2, (frame1.shape[1], frame1.shape[0]))
            
            # Compute SSIM
            ssim_score = metrics.structural_similarity(frame1, frame2, data_range=255)
            
            return float(ssim_score)
        except Exception as e:
            logger.error(f"Error computing SSIM: {e}")
            return 0.0
    
    def remove_redundant_frames(self, frames: List[np.ndarray],
                               keep_indices: List[int] = None) -> Tuple[List[int], List[float]]:
        """
        Remove redundant frames from list of frames
        Keeps frames with highest importance scores
        
        Args:
            frames: List of frames
            keep_indices: If provided, only consider these frame indices
                         (assumes frames are in order and corresponds to indices)
        
        Returns:
            Tuple of (kept_indices, ssim_scores)
        """
        if not frames:
            return [], []
        
        if keep_indices is None:
            keep_indices = list(range(len(frames)))
        
        if len(keep_indices) <= 1:
            return keep_indices, []
        
        # Start with first frame
        kept_indices = [keep_indices[0]]
        ssim_scores = [1.0]
        
        # Compare each subsequent frame with the last kept frame
        for i in range(1, len(keep_indices)):
            current_idx = keep_indices[i]
            last_kept_idx = kept_indices[-1]
            
            # Map to actual frame indices
            current_frame_idx = current_idx
            last_kept_frame_idx = last_kept_idx
            
            if current_frame_idx >= len(frames) or last_kept_frame_idx >= len(frames):
                continue
            
            # Compute SSIM
            ssim_score = self.compute_ssim(frames[last_kept_frame_idx], frames[current_frame_idx])
            
            # Keep frame if it's different enough
            if ssim_score < self.ssim_threshold:
                kept_indices.append(current_idx)
                ssim_scores.append(ssim_score)
        
        logger.info(f"Redundancy removal: {len(keep_indices)} -> {len(kept_indices)} frames")
        return kept_indices, ssim_scores
    
    def remove_duplicates_by_threshold(self, frames: List[np.ndarray]) -> List[int]:
        """
        Remove consecutive duplicate frames based on SSIM threshold
        More aggressive - removes ALL similar frames, not just consecutive
        
        Args:
            frames: List of frames
        
        Returns:
            List of kept frame indices
        """
        if len(frames) <= 1:
            return list(range(len(frames)))
        
        kept_indices = [0]
        
        for i in range(1, len(frames)):
            # Check against all kept frames, keep if sufficiently different
            keep_frame = True
            for kept_idx in kept_indices:
                ssim = self.compute_ssim(frames[kept_idx], frames[i])
                if ssim >= self.ssim_threshold:
                    keep_frame = False
                    break
            
            if keep_frame:
                kept_indices.append(i)
        
        logger.info(f"Duplicate removal: {len(frames)} -> {len(kept_indices)} frames")
        return kept_indices
    
    def compute_frame_distances(self, frames: List[np.ndarray]) -> np.ndarray:
        """
        Compute pairwise SSIM distances between all frames
        
        Args:
            frames: List of frames
        
        Returns:
            MxM matrix of SSIM distances
        """
        n = len(frames)
        distances = np.zeros((n, n))
        
        for i in range(n):
            for j in range(i, n):
                if i == j:
                    distances[i, j] = 1.0
                else:
                    ssim = self.compute_ssim(frames[i], frames[j])
                    distances[i, j] = ssim
                    distances[j, i] = ssim
        
        return distances
