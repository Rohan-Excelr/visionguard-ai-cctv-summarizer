"""
Scoring Module
Computes importance score for each frame
Combined score from object density and motion intensity
"""

import logging
from typing import List, Dict, Tuple
import numpy as np
from config import CURRENT_CONFIG
from utils.helpers import setup_logger

logger = setup_logger(__name__)

class FrameScorer:
    """
    Scores frames based on object density and motion intensity
    Higher score = more important frame
    """
    
    def __init__(self, alpha: float = None, beta: float = None):
        """
        Initialize scorer with weights
        
        Args:
            alpha: Weight for object density (default: from config)
            beta: Weight for motion intensity (default: from config)
        """
        self.alpha = alpha if alpha is not None else CURRENT_CONFIG.ALPHA
        self.beta = beta if beta is not None else CURRENT_CONFIG.BETA
        
        # Normalize weights
        total = self.alpha + self.beta
        self.alpha = self.alpha / total
        self.beta = self.beta / total
        
        logger.info(f"FrameScorer initialized: alpha={self.alpha:.2f}, beta={self.beta:.2f}")
    
    def compute_score(self, object_density: float, 
                     motion_intensity: float) -> float:
        """
        Compute combined importance score
        
        score = alpha * object_density + beta * motion_intensity
        
        Args:
            object_density: Object density (0-1)
            motion_intensity: Motion intensity (0-1)
        
        Returns:
            Combined score (0-1)
        """
        score = (self.alpha * object_density) + (self.beta * motion_intensity)
        return float(np.clip(score, 0.0, 1.0))
    
    def score_frames(self, object_densities: List[float],
                    motion_intensities: List[float]) -> Tuple[List[float], List[int]]:
        """
        Score multiple frames and return ranked indices
        
        Args:
            object_densities: List of object density scores
            motion_intensities: List of motion intensity scores
        
        Returns:
            Tuple of (scores, sorted_indices)
        """
        if len(object_densities) != len(motion_intensities):
            raise ValueError("Density and motion lists must have same length")
        
        scores = []
        for density, motion in zip(object_densities, motion_intensities):
            score = self.compute_score(density, motion)
            scores.append(score)
        
        # Get sorted indices (descending order - highest score first)
        sorted_indices = np.argsort(scores)[::-1].tolist()
        
        return scores, sorted_indices
    
    def get_top_frames(self, scores: List[float], top_k: int = 10) -> List[int]:
        """
        Get indices of top-k scoring frames
        
        Args:
            scores: List of frame scores
            top_k: Number of top frames to return
        
        Returns:
            List of indices for top frames
        """
        sorted_indices = np.argsort(scores)[::-1].tolist()
        return sorted_indices[:min(top_k, len(sorted_indices))]
    
    def get_frames_above_threshold(self, scores: List[float],
                                   threshold: float = 0.5) -> List[int]:
        """
        Get indices of frames with score above threshold
        
        Args:
            scores: List of frame scores
            threshold: Score threshold (0-1)
        
        Returns:
            List of indices for frames above threshold
        """
        indices = [i for i, score in enumerate(scores) if score >= threshold]
        return indices
    
    def compute_statistics(self, scores: List[float]) -> Dict[str, float]:
        """
        Compute statistics on frame scores
        
        Args:
            scores: List of frame scores
        
        Returns:
            Dictionary containing statistics
        """
        scores_array = np.array(scores)
        
        return {
            'mean': float(np.mean(scores_array)),
            'std': float(np.std(scores_array)),
            'min': float(np.min(scores_array)),
            'max': float(np.max(scores_array)),
            'median': float(np.median(scores_array)),
            'q25': float(np.percentile(scores_array, 25)),
            'q75': float(np.percentile(scores_array, 75))
        }
    
    def get_optimal_threshold(self, scores: List[float],
                             target_reduction: float = 0.5) -> float:
        """
        Calculate optimal threshold to achieve target reduction
        
        Args:
            scores: List of frame scores
            target_reduction: Target reduction factor (0-1)
        
        Returns:
            Optimal threshold value
        """
        scores_array = np.array(scores)
        target_count = max(1, int(len(scores) * (1 - target_reduction)))
        
        sorted_scores = np.sort(scores_array)
        optimal_threshold = sorted_scores[len(scores) - target_count]
        
        return float(optimal_threshold)
