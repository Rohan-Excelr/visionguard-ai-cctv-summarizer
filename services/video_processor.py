"""
Video Processor Service
Main orchestrator for video processing pipeline
Combines all components: YOLO, motion analysis, scoring, redundancy removal
"""

import logging
import os
import subprocess
from typing import List, Dict, Tuple, Optional
import numpy as np
import cv2
from pathlib import Path

from config import CURRENT_CONFIG
from models.yolo_model import YOLOObjectDetector
from services.motion_analysis import MotionAnalyzer
from services.scoring import FrameScorer
from services.redundancy import RedundancyRemover
from utils.causality_engine import CausalityEngine
from utils.helpers import setup_logger, get_video_duration_seconds, format_seconds

logger = setup_logger(__name__)

class VideoProcessor:
    """
    Complete video processing pipeline:
    1. Extract frames from video
    2. Detect objects using YOLO
    3. Compute motion intensity
    4. Compute importance scores
    5. Remove redundant frames
    6. Generate summarized video
    """
    
    def __init__(self):
        """Initialize all components"""
        try:
            self.yolo_detector = YOLOObjectDetector()
            self.motion_analyzer = MotionAnalyzer()
            self.frame_scorer = FrameScorer()
            self.redundancy_remover = RedundancyRemover()
            logger.info("VideoProcessor initialized successfully")
        except Exception as e:
            logger.error(f"Error initializing VideoProcessor: {e}")
            raise
    
    def extract_frames(self, video_path: str, 
                      frame_skip: int = 1) -> Tuple[List[np.ndarray], float, float, int]:
        """
        Extract frames from video
        
        Args:
            video_path: Path to video file
            frame_skip: Extract every nth frame (1 = all frames)
        
        Returns:
            Tuple of (frames, fps, duration, total_frame_count)
        """
        try:
            logger.info(f"Extracting frames from: {video_path}")
            
            cap = cv2.VideoCapture(video_path)
            
            if not cap.isOpened():
                raise ValueError(f"Cannot open video: {video_path}")
            
            fps = cap.get(cv2.CAP_PROP_FPS)
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            
            if fps <= 0:
                fps = 30  # Default FPS
            
            duration = total_frames / fps
            
            frames = []
            frame_count = 0
            extracted_count = 0
            
            while True:
                ret, frame = cap.read()
                
                if not ret:
                    break
                
                if frame_count % frame_skip == 0:
                    # Resize frame for faster processing (optional)
                    # frame = cv2.resize(frame, (640, 480))
                    frames.append(frame)
                    extracted_count += 1
                
                frame_count += 1
            
            cap.release()
            
            logger.info(f"Extracted {extracted_count} frames from {total_frames} total frames")
            logger.info(f"Video info: {fps:.2f} FPS, {duration:.2f} seconds")
            
            return frames, fps, duration, total_frames
        
        except Exception as e:
            logger.error(f"Error extracting frames: {e}")
            raise
    
    def process_frames_with_detection(self, frames: List[np.ndarray],
                                     selected_class: str = None,
                                     confidence: float = None) -> Dict:
        """
        Process all frames with object detection
        
        Args:
            frames: List of frames
            selected_class: Filter detections to specific class (e.g., 'person')
            confidence: Confidence threshold
        
        Returns:
            Dictionary with detection results
        """
        try:
            logger.info(f"Processing {len(frames)} frames with YOLO detection")
            
            detections_per_frame = []
            object_densities = []
            class_counts_per_frame = []
            
            batch_size = getattr(self.yolo_detector, 'batch_size', 1)

            for batch_start in range(0, len(frames), batch_size):
                batch_frames = frames[batch_start:batch_start + batch_size]
                batch_results = self.yolo_detector.detect_objects_batch(batch_frames, conf=confidence)

                for offset, detection_result in enumerate(batch_results):
                    idx = batch_start + offset
                    if (idx + 1) % max(1, len(frames) // 10) == 0:
                        logger.info(f"Processing frame {idx + 1}/{len(frames)}")

                    detections = detection_result['detections']

                    # Filter by class if specified
                    if selected_class:
                        detections = self.yolo_detector.filter_detections_by_class(
                            detections, selected_class
                        )

                    detections_per_frame.append(detections)
                    class_counts = {}
                    for detection in detections:
                        class_name = detection['class_name'].lower()
                        class_counts[class_name] = class_counts.get(class_name, 0) + 1
                    class_counts_per_frame.append(class_counts)

                    # Calculate object density
                    detection_result['detections'] = detections
                    detection_result['object_count'] = len(detections)
                    density = self.yolo_detector.calculate_object_density(detection_result)
                    object_densities.append(density)
            
            logger.info(f"Object detection completed for all frames")
            
            return {
                'detections_per_frame': detections_per_frame,
                'class_counts_per_frame': class_counts_per_frame,
                'object_densities': object_densities,
                'success': True
            }
        
        except Exception as e:
            logger.error(f"Error in frame detection: {e}")
            return {'success': False, 'error': str(e)}
    
    def compute_frame_scores(self, frames: List[np.ndarray],
                            detections_per_frame: List[list],
                            object_densities: List[float]) -> Dict:
        """
        Compute importance scores for frames
        
        Args:
            frames: List of frames
            detections_per_frame: Object detections per frame
            object_densities: Object density per frame
        
        Returns:
            Dictionary with scores and statistics
        """
        try:
            logger.info(f"Computing importance scores for {len(frames)} frames")
            
            # Reset motion analyzer
            self.motion_analyzer.reset()
            
            # Compute motion intensity
            motion_intensities = []
            for frame in frames:
                motion = self.motion_analyzer.compute_motion_intensity(frame)
                motion_intensities.append(motion)
            
            # Compute combined scores
            scores, sorted_indices = self.frame_scorer.score_frames(
                object_densities, motion_intensities
            )
            
            stats = self.frame_scorer.compute_statistics(scores)
            
            logger.info(f"Scoring completed. Mean score: {stats['mean']:.4f}, Std: {stats['std']:.4f}")
            
            return {
                'scores': scores,
                'motion_intensities': motion_intensities,
                'object_densities': object_densities,
                'sorted_indices': sorted_indices,
                'statistics': stats,
                'success': True
            }
        
        except Exception as e:
            logger.error(f"Error computing scores: {e}")
            return {'success': False, 'error': str(e)}
    
    def select_summary_frames(self, scores: List[float],
                             reduction_factor: float = 0.5) -> List[int]:
        """
        Select frames for summarized video
        
        Args:
            scores: Frame importance scores
            reduction_factor: Target reduction (0.5 = keep 50% of frames)
        
        Returns:
            List of selected frame indices
        """
        try:
            # Calculate optimal threshold
            threshold = self.frame_scorer.get_optimal_threshold(scores, reduction_factor)
            
            # Get frames above threshold
            selected_indices = self.frame_scorer.get_frames_above_threshold(scores, threshold)
            
            # Sort by original frame order
            selected_indices = sorted(selected_indices)
            
            logger.info(f"Selected {len(selected_indices)} frames (threshold: {threshold:.4f})")
            
            return selected_indices
        
        except Exception as e:
            logger.error(f"Error selecting summary frames: {e}")
            return []

    def select_summary_segments(self, scores: List[float],
                                fps: float,
                                reduction_factor: float = 0.5) -> Tuple[List[Tuple[int, int]], List[int]]:
        """
        Select continuous event segments instead of isolated frames.

        The reduction factor remains a soft target. We first find high-score
        frame clusters, expand them with temporal context, merge nearby events,
        and then keep the strongest segments within the target budget.
        """
        try:
            if not scores:
                return [], []

            total_frames = len(scores)
            target_keep = max(1, int(total_frames * (1 - reduction_factor)))
            fps = fps if fps and fps > 0 else CURRENT_CONFIG.OUTPUT_FPS

            threshold = self.frame_scorer.get_optimal_threshold(scores, reduction_factor)
            important_indices = [idx for idx, score in enumerate(scores) if score >= threshold]

            if not important_indices:
                important_indices = [int(np.argmax(scores))]

            max_gap = max(3, int(fps * 0.75))
            pre_context = max(1, int(fps * 1.5))
            post_context = max(1, int(fps * 1.5))
            merge_gap = max(1, int(fps * 0.75))
            min_segment_len = max(1, int(fps * 0.75))

            raw_segments = []
            start = important_indices[0]
            prev = important_indices[0]

            for idx in important_indices[1:]:
                if idx - prev <= max_gap:
                    prev = idx
                    continue

                raw_segments.append((start, prev))
                start = idx
                prev = idx

            raw_segments.append((start, prev))

            expanded_segments = []
            for start_idx, end_idx in raw_segments:
                peak_idx = max(range(start_idx, end_idx + 1), key=lambda i: scores[i])
                expanded_start = max(0, start_idx - pre_context)
                expanded_end = min(total_frames - 1, end_idx + post_context)

                if expanded_end - expanded_start + 1 < min_segment_len:
                    needed = min_segment_len - (expanded_end - expanded_start + 1)
                    left_extra = needed // 2
                    right_extra = needed - left_extra
                    expanded_start = max(0, expanded_start - left_extra)
                    expanded_end = min(total_frames - 1, expanded_end + right_extra)

                expanded_segments.append({
                    'start': expanded_start,
                    'end': expanded_end,
                    'peak': peak_idx,
                    'max_score': float(max(scores[start_idx:end_idx + 1])),
                    'mean_score': float(np.mean(scores[start_idx:end_idx + 1]))
                })

            expanded_segments.sort(key=lambda item: item['start'])
            merged_segments = []

            for segment in expanded_segments:
                if not merged_segments or segment['start'] - merged_segments[-1]['end'] > merge_gap:
                    merged_segments.append(segment.copy())
                    continue

                previous = merged_segments[-1]
                previous['end'] = max(previous['end'], segment['end'])
                if segment['max_score'] > previous['max_score']:
                    previous['peak'] = segment['peak']
                    previous['max_score'] = segment['max_score']
                previous['mean_score'] = float(np.mean(scores[previous['start']:previous['end'] + 1]))

            def segment_length(segment):
                return segment['end'] - segment['start'] + 1

            selected_segments = []
            used_frames = 0
            ranked_segments = sorted(
                merged_segments,
                key=lambda item: (item['max_score'], item['mean_score'], -item['start']),
                reverse=True
            )

            for segment in ranked_segments:
                length = segment_length(segment)
                remaining = target_keep - used_frames

                if remaining <= 0:
                    break

                if length <= remaining or not selected_segments:
                    if length > remaining and not selected_segments:
                        budget = max(1, remaining)
                        half = budget // 2
                        new_start = max(segment['start'], segment['peak'] - half)
                        new_end = min(segment['end'], new_start + budget - 1)
                        new_start = max(segment['start'], new_end - budget + 1)
                        segment = {**segment, 'start': new_start, 'end': new_end}
                        length = segment_length(segment)

                    selected_segments.append(segment)
                    used_frames += length

            if not selected_segments and merged_segments:
                selected_segments = [merged_segments[0]]

            selected_segments.sort(key=lambda item: item['start'])

            summary_segments = [
                (int(segment['start']), int(segment['end']))
                for segment in selected_segments
            ]
            final_indices = self.segments_to_indices(summary_segments, total_frames)

            logger.info(
                "Segment selection: %s important frames -> %s segments -> %s frames "
                "(target=%s, threshold=%.4f)",
                len(important_indices),
                len(summary_segments),
                len(final_indices),
                target_keep,
                threshold
            )

            return summary_segments, final_indices

        except Exception as e:
            logger.error(f"Error selecting summary segments: {e}")
            fallback_indices = self.select_summary_frames(scores, reduction_factor)
            return [(idx, idx) for idx in fallback_indices], fallback_indices

    def segments_to_indices(self, segments: List[Tuple[int, int]], total_frames: int) -> List[int]:
        """Expand inclusive frame segments into ordered frame indices."""
        selected = set()
        for start_idx, end_idx in segments:
            safe_start = max(0, int(start_idx))
            safe_end = min(total_frames - 1, int(end_idx))
            selected.update(range(safe_start, safe_end + 1))

        return sorted(selected)

    def normalize_restricted_zones(self, restricted_zones: List[Dict], frame_width: int, frame_height: int) -> List[Dict]:
        """Convert normalized UI polygons into pixel-space restricted zones."""
        normalized_zones = []

        for index, zone in enumerate(restricted_zones or [], start=1):
            raw_points = zone.get('points') or []
            if len(raw_points) < 3:
                continue

            points = []
            for point in raw_points:
                x_value = float(point.get('x', 0))
                y_value = float(point.get('y', 0))

                if 0 <= x_value <= 1 and 0 <= y_value <= 1:
                    x_value *= frame_width
                    y_value *= frame_height

                points.append([
                    int(max(0, min(frame_width - 1, round(x_value)))),
                    int(max(0, min(frame_height - 1, round(y_value))))
                ])

            target_classes = [
                str(item).lower()
                for item in zone.get('classes', ['person', 'vehicle'])
            ]

            normalized_zones.append({
                'id': zone.get('id') or f'zone_{index}',
                'label': zone.get('label') or f'Restricted Zone {index}',
                'risk_level': zone.get('risk_level') or 'High Risk',
                'classes': target_classes,
                'points': points,
                'normalized_points': raw_points
            })

        return normalized_zones

    def detection_matches_zone_class(self, class_name: str, target_classes: List[str]) -> bool:
        """Match detection class against zone targets, including vehicle group."""
        class_name = class_name.lower()
        vehicle_classes = {'car', 'bus', 'truck', 'motorcycle', 'bicycle', 'train'}

        if 'all' in target_classes:
            return True
        if class_name in target_classes:
            return True
        if 'vehicle' in target_classes and class_name in vehicle_classes:
            return True

        return False

    def detection_intersects_zone(self, detection: Dict, polygon_points: List[List[int]]) -> bool:
        """Return true if a detection bbox overlaps a restricted zone polygon."""
        if len(polygon_points) < 3:
            return False

        x1, y1, x2, y2 = detection.get('bbox', [0, 0, 0, 0])
        bbox_points = [
            (x1, y1),
            (x2, y1),
            (x2, y2),
            (x1, y2),
            ((x1 + x2) // 2, (y1 + y2) // 2),
            ((x1 + x2) // 2, y2)
        ]

        polygon = np.array(polygon_points, dtype=np.int32)
        for point in bbox_points:
            if cv2.pointPolygonTest(polygon, point, False) >= 0:
                return True

        for zone_x, zone_y in polygon_points:
            if x1 <= zone_x <= x2 and y1 <= zone_y <= y2:
                return True

        return False

    def cluster_frame_indices(self, frame_indices: List[int], max_gap: int) -> List[Tuple[int, int]]:
        """Group nearby frame indexes into inclusive segments."""
        if not frame_indices:
            return []

        sorted_indices = sorted(set(frame_indices))
        clusters = []
        start = sorted_indices[0]
        previous = sorted_indices[0]

        for frame_idx in sorted_indices[1:]:
            if frame_idx - previous <= max_gap:
                previous = frame_idx
                continue

            clusters.append((start, previous))
            start = frame_idx
            previous = frame_idx

        clusters.append((start, previous))
        return clusters

    def analyze_restricted_zones(self,
                                 frames: List[np.ndarray],
                                 detections_per_frame: List[list],
                                 scores: List[float],
                                 fps: float,
                                 restricted_zones: List[Dict]) -> Dict:
        """Detect dynamic restricted-zone violations from YOLO boxes."""
        if not frames or not restricted_zones:
            return {'zones': [], 'violations': [], 'violation_frames': []}

        frame_height, frame_width = frames[0].shape[:2]
        fps = fps if fps and fps > 0 else CURRENT_CONFIG.OUTPUT_FPS
        zones = self.normalize_restricted_zones(restricted_zones, frame_width, frame_height)
        max_gap = max(2, int(fps * 0.5))
        violations = []
        all_violation_frames = set()

        for zone in zones:
            zone_frame_hits = {}

            for frame_idx, detections in enumerate(detections_per_frame):
                matched_detections = []

                for detection in detections:
                    class_name = detection.get('class_name', '').lower()
                    if not self.detection_matches_zone_class(class_name, zone['classes']):
                        continue

                    if self.detection_intersects_zone(detection, zone['points']):
                        matched_detections.append(detection)

                if matched_detections:
                    zone_frame_hits[frame_idx] = matched_detections
                    all_violation_frames.add(frame_idx)

            for start_idx, end_idx in self.cluster_frame_indices(list(zone_frame_hits.keys()), max_gap=max_gap):
                event_frame_range = range(start_idx, end_idx + 1)
                evidence_candidates = [
                    idx for idx in event_frame_range
                    if idx in zone_frame_hits and idx < len(scores)
                ]
                evidence_frame = max(evidence_candidates, key=lambda idx: scores[idx]) if evidence_candidates else start_idx

                object_counts = {}
                for idx in event_frame_range:
                    for detection in zone_frame_hits.get(idx, []):
                        class_name = detection.get('class_name', 'object').lower()
                        object_counts[class_name] = object_counts.get(class_name, 0) + 1

                violations.append({
                    'zone_id': zone['id'],
                    'zone_label': zone['label'],
                    'zone_points': zone['normalized_points'],
                    'target_classes': zone['classes'],
                    'start_frame': int(start_idx),
                    'end_frame': int(end_idx),
                    'start_time': float(start_idx / fps),
                    'end_time': float(end_idx / fps),
                    'duration': float((end_idx - start_idx + 1) / fps),
                    'evidence_frame': int(evidence_frame),
                    'risk_level': zone['risk_level'],
                    'object_counts': object_counts,
                    'reason': f"Object entered {zone['label']}"
                })

        return {
            'zones': zones,
            'violations': violations,
            'violation_frames': sorted(all_violation_frames)
        }

    def merge_segments(self, segments: List[Tuple[int, int]], total_frames: int, merge_gap: int) -> List[Tuple[int, int]]:
        """Merge overlapping or nearby frame segments."""
        if not segments:
            return []

        safe_segments = sorted(
            (max(0, int(start)), min(total_frames - 1, int(end)))
            for start, end in segments
            if total_frames > 0 and int(start) <= int(end)
        )

        merged = [safe_segments[0]]
        for start_idx, end_idx in safe_segments[1:]:
            previous_start, previous_end = merged[-1]
            if start_idx - previous_end <= merge_gap:
                merged[-1] = (previous_start, max(previous_end, end_idx))
            else:
                merged.append((start_idx, end_idx))

        return merged

    def merge_zone_segments(self,
                            summary_segments: List[Tuple[int, int]],
                            zone_violations: List[Dict],
                            total_frames: int,
                            fps: float) -> List[Tuple[int, int]]:
        """Force restricted-zone violations into the summary video."""
        fps = fps if fps and fps > 0 else CURRENT_CONFIG.OUTPUT_FPS
        context = max(1, int(fps * 1.5))
        merge_gap = max(1, int(fps * 0.75))
        combined_segments = list(summary_segments)

        for violation in zone_violations:
            combined_segments.append((
                max(0, int(violation['start_frame']) - context),
                min(total_frames - 1, int(violation['end_frame']) + context)
            ))

        return self.merge_segments(combined_segments, total_frames, merge_gap)

    def generate_risk_timeline(self,
                               summary_segments: List[Tuple[int, int]],
                               detections_per_frame: List[list],
                               motion_values: List[float],
                               scores: List[float],
                               fps: float,
                               frame_causality: List[Dict],
                               restricted_zone_violations: List[Dict] = None) -> List[Dict]:
        """
        Build a dynamic, segment-level risk timeline from real video signals.

        Each entry answers: what happened, when, why it matters, and which
        frame is the best evidence. This is intentionally rule-based so the
        reason remains explainable for police/security review.
        """
        risk_timeline = []
        vehicle_classes = {'car', 'bus', 'truck', 'motorcycle', 'bicycle', 'train'}
        carried_object_classes = {'backpack', 'handbag', 'suitcase', 'umbrella'}

        restricted_zone_violations = restricted_zone_violations or []

        if not summary_segments:
            return risk_timeline

        fps = fps if fps and fps > 0 else CURRENT_CONFIG.OUTPUT_FPS

        for segment_index, (start_idx, end_idx) in enumerate(summary_segments, start=1):
            safe_start = max(0, int(start_idx))
            safe_end = min(len(scores) - 1, int(end_idx))

            if safe_start > safe_end:
                continue

            segment_range = range(safe_start, safe_end + 1)
            segment_scores = [float(scores[idx]) for idx in segment_range if idx < len(scores)]
            segment_motion = [float(motion_values[idx]) for idx in segment_range if idx < len(motion_values)]

            class_totals = {}
            max_person_count = 0
            max_vehicle_count = 0
            max_carried_count = 0
            max_object_count = 0

            for idx in segment_range:
                detections = detections_per_frame[idx] if idx < len(detections_per_frame) else []
                frame_person_count = 0
                frame_vehicle_count = 0
                frame_carried_count = 0

                for detection in detections:
                    class_name = detection.get('class_name', '').lower()
                    class_totals[class_name] = class_totals.get(class_name, 0) + 1

                    if class_name == 'person':
                        frame_person_count += 1
                    if class_name in vehicle_classes:
                        frame_vehicle_count += 1
                    if class_name in carried_object_classes:
                        frame_carried_count += 1

                max_person_count = max(max_person_count, frame_person_count)
                max_vehicle_count = max(max_vehicle_count, frame_vehicle_count)
                max_carried_count = max(max_carried_count, frame_carried_count)
                max_object_count = max(max_object_count, len(detections))

            avg_motion = float(np.mean(segment_motion)) if segment_motion else 0.0
            max_motion = float(np.max(segment_motion)) if segment_motion else 0.0
            avg_score = float(np.mean(segment_scores)) if segment_scores else 0.0
            max_score = float(np.max(segment_scores)) if segment_scores else 0.0
            peak_frame = safe_start + int(np.argmax(segment_scores)) if segment_scores else safe_start

            risk_score = 0.10
            reasons = []
            overlapping_zone_events = [
                violation for violation in restricted_zone_violations
                if not (
                    int(violation['end_frame']) < safe_start
                    or int(violation['start_frame']) > safe_end
                )
            ]

            if max_person_count > 0:
                risk_score += 0.18
                reasons.append(f"person activity detected ({max_person_count} max)")

            if max_vehicle_count > 0:
                risk_score += 0.16
                reasons.append(f"vehicle activity detected ({max_vehicle_count} max)")

            if max_carried_count > 0:
                risk_score += 0.10
                reasons.append("carried object detected")

            if max_object_count >= 5:
                risk_score += 0.18
                reasons.append(f"multiple objects visible ({max_object_count} max)")

            if max_person_count >= 4:
                risk_score += 0.22
                reasons.append("crowd-like human presence")

            if max_vehicle_count >= 4:
                risk_score += 0.20
                reasons.append("vehicle congestion pattern")

            if max_motion >= 0.20:
                risk_score += 0.25
                reasons.append("sudden high motion")
            elif avg_motion >= 0.08:
                risk_score += 0.14
                reasons.append("moderate motion across segment")

            if max_score >= 0.65:
                risk_score += 0.18
                reasons.append("high frame importance score")
            elif avg_score >= 0.35:
                risk_score += 0.10
                reasons.append("sustained important activity")

            causality_event = 'Normal Activity'
            if peak_frame < len(frame_causality):
                causality_event = frame_causality[peak_frame].get('event', 'Normal Activity')

            if causality_event == 'Activity Surge':
                risk_score += 0.18
                reasons.append("activity surge compared with previous frames")
            elif causality_event == 'Traffic Congestion':
                risk_score += 0.16
                reasons.append("traffic congestion signal")
            elif causality_event == 'Human-Object Interaction':
                risk_score += 0.12
                reasons.append("human-object interaction signal")

            if overlapping_zone_events:
                risk_score += 0.36
                zone_names = ', '.join(sorted({event['zone_label'] for event in overlapping_zone_events}))
                reasons.append(f"restricted zone violation in {zone_names}")

            risk_score = float(min(risk_score, 1.0))

            if risk_score >= 0.81:
                risk_level = 'Critical Risk'
            elif risk_score >= 0.61:
                risk_level = 'High Risk'
            elif risk_score >= 0.31:
                risk_level = 'Medium Risk'
            else:
                risk_level = 'Low Risk'

            if overlapping_zone_events:
                zone_names = ', '.join(sorted({event['zone_label'] for event in overlapping_zone_events}))
                event_name = f'Restricted zone activity detected: {zone_names}'
            elif max_person_count >= 4 and max_motion >= 0.08:
                event_name = 'Crowd-like activity detected'
            elif max_motion >= 0.20:
                event_name = 'Sudden movement detected'
            elif causality_event == 'Activity Surge':
                event_name = 'Activity surge detected'
            elif max_vehicle_count >= 4:
                event_name = 'Vehicle congestion detected'
            elif max_vehicle_count > 0:
                event_name = 'Vehicle activity detected'
            elif max_person_count > 0:
                event_name = 'Person activity detected'
            elif max_object_count > 0:
                event_name = 'Object activity detected'
            else:
                event_name = 'Normal scene activity'

            if not reasons:
                reasons.append('low motion and low object activity')

            risk_timeline.append({
                'segment_index': segment_index,
                'start_frame': int(safe_start),
                'end_frame': int(safe_end),
                'start_time': float(safe_start / fps),
                'end_time': float(safe_end / fps),
                'duration': float((safe_end - safe_start + 1) / fps),
                'event': event_name,
                'risk_level': risk_level,
                'risk_score': risk_score,
                'reason': ', '.join(reasons),
                'evidence_frame': int(peak_frame),
                'avg_motion': avg_motion,
                'max_motion': max_motion,
                'avg_importance_score': avg_score,
                'max_importance_score': max_score,
                'object_counts': class_totals,
                'max_person_count': int(max_person_count),
                'max_vehicle_count': int(max_vehicle_count),
                'max_object_count': int(max_object_count),
                'causality_event': causality_event,
                'restricted_zone_events': overlapping_zone_events
            })

        return risk_timeline
    
    def create_summary_video(self, video_path: str, output_path: str,
                            frames: List[np.ndarray],
                            selected_indices: List[int],
                            fps: float = None) -> Dict:
        """
        Create summarized video from selected frames
        
        Args:
            video_path: Original video path (for reference)
            output_path: Path to save summarized video
            frames: All frames from video
            selected_indices: Indices of frames to include
            fps: FPS for output video
        
        Returns:
            Dictionary with output information
        """
        try:
            logger.info(f"Creating summary video: {output_path}")
            
            if not selected_indices:
                logger.warning("No frames selected for summary")
                return {'success': False, 'error': 'No frames selected'}
            
            if fps is None:
                fps = CURRENT_CONFIG.OUTPUT_FPS
            
            # Get sample frame to determine size
            sample_frame = frames[selected_indices[0]]
            height, width = sample_frame.shape[:2]
            
            # Initialize video writer
            fourcc = cv2.VideoWriter_fourcc(*'mp4v')
            out = cv2.VideoWriter(output_path, fourcc, fps, (width, height))
            
            if not out.isOpened():
                raise ValueError("Cannot create video writer")
            
            # Write selected frames
            for idx in selected_indices:
                if idx < len(frames):
                    out.write(frames[idx])
            
            out.release()
            
            # Get output file size
            output_size_mb = os.path.getsize(output_path) / (1024 * 1024)
            output_duration = len(selected_indices) / fps
            
            logger.info(f"Summary video created: {output_size_mb:.2f} MB, {output_duration:.2f}s")
            
            return {
                'success': True,
                'path': output_path,
                'duration': output_duration,
                'frames_count': len(selected_indices),
                'fps': fps,
                'size_mb': output_size_mb
            }
        
        except Exception as e:
            logger.error(f"Error creating summary video: {e}")
            return {'success': False, 'error': str(e)}
    
    # ===================================
    # NEW CODE START - Video with Bounding Boxes
    # ===================================
    
    def create_summary_video_with_boxes(self, video_path: str, output_path: str,
                                       frames: List[np.ndarray],
                                       selected_indices: List[int],
                                       detections_data: Dict,
                                       selected_class: str = None,
                                       fps: float = None) -> Dict:
        """
        Create summarized video with bounding boxes drawn on frames
        
        Args:
            video_path: Original video path
            output_path: Output video path
            frames: All frames from video
            selected_indices: Indices of selected frames
            detections_data: Per-frame detection data
            selected_class: Selected object class (for filtering)
            fps: Output FPS
        
        Returns:
            Dictionary with output information
        """
        try:
            logger.info(f"Creating summary video with boxes: {output_path}")
            
            if not selected_indices:
                logger.warning("No frames selected for summary")
                return {'success': False, 'error': 'No frames selected'}
            
            if fps is None:
                fps = CURRENT_CONFIG.OUTPUT_FPS
            
            sample_frame = frames[selected_indices[0]]
            height, width = sample_frame.shape[:2]
            
            # Initialize video writer
            fourcc = cv2.VideoWriter_fourcc(*'mp4v')
            out = cv2.VideoWriter(output_path, fourcc, fps, (width, height))
            
            if not out.isOpened():
                raise ValueError("Cannot create video writer")
            
            # Write selected frames WITH bounding boxes
            for idx in selected_indices:
                if idx < len(frames):
                    frame = frames[idx].copy()
                    
                    # Draw detections on frame if available
                    if idx in detections_data and detections_data[idx]:
                        detections = detections_data[idx]
                        
                        # Filter by class if specified
                        if selected_class:
                            detections = self.yolo_detector.filter_detections_by_class(
                                detections, selected_class
                            )
                        
                        # Draw boxes on frame
                        if detections:
                            frame = self.yolo_detector.draw_detections(frame, detections)
                    
                    out.write(frame)
            
            out.release()
            
            output_size_mb = os.path.getsize(output_path) / (1024 * 1024)
            output_duration = len(selected_indices) / fps
            
            logger.info(f"Summary video with boxes created: {output_size_mb:.2f} MB")
            
            return {
                'success': True,
                'path': output_path,
                'duration': output_duration,
                'frames_count': len(selected_indices),
                'fps': fps,
                'size_mb': output_size_mb
            }
        
        except Exception as e:
            logger.error(f"Error creating summary video with boxes: {e}")
            return {'success': False, 'error': str(e)}
    
    # NEW CODE END - Video with Bounding Boxes
    # ===================================
    # NEW CODE START - Enhanced Video Conversion
    # ===================================
    
    def convert_video_h264_ffmpeg(self, input_path: str, output_path: str) -> bool:
        """
        Convert video to H264 codec for better browser compatibility
        
        Args:
            input_path: Input video file
            output_path: Output video file
        
        Returns:
            True if successful, False otherwise
        """
        try:
            logger.info(f"Converting video to H264: {input_path} -> {output_path}")
            
            # FFmpeg command: convert to H264 with fast encoding
            cmd = [
                'ffmpeg',
                '-i', input_path,
                '-c:v', 'libx264',
                '-preset', 'fast',
                '-crf', '23',
                '-c:a', 'aac',
                '-b:a', '128k',
                '-y',  # Overwrite output
                output_path
            ]
            
            # Run FFmpeg
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
            
            if result.returncode == 0:
                logger.info(f"Video conversion successful: {output_path}")
                return True
            else:
                logger.warning(f"FFmpeg conversion failed: {result.stderr}")
                logger.info("Continuing with original MP4V codec")
                return False
        
        except FileNotFoundError:
            logger.warning("FFmpeg not found. Install with: pip install ffmpeg-python")
            return False
        except subprocess.TimeoutExpired:
            logger.warning("FFmpeg conversion timed out")
            return False
        except Exception as e:
            logger.warning(f"FFmpeg conversion error: {e}. Using original video.")
            return False
    
    def compute_sci_per_segment(self, object_densities: List[float], 
                                motion_values: List[float]) -> Tuple[float, str]:
        """
        Compute Scene Complexity Index (SCI) as average of normalized density and motion
        
        Args:
            object_densities: Object density per frame
            motion_values: Motion intensity per frame
        
        Returns:
            Tuple of (average_sci, complexity_level)
        """
        try:
            if not object_densities or not motion_values:
                return 0.0, 'Low'
            
            # Normalize to 0-1 range
            max_density = max(object_densities) if object_densities else 1.0
            max_motion = max(motion_values) if motion_values else 1.0
            
            if max_density == 0:
                max_density = 1.0
            if max_motion == 0:
                max_motion = 1.0
            
            norm_densities = [d / max_density for d in object_densities]
            norm_motions = [m / max_motion for m in motion_values]
            
            # SCI = average of normalized density and motion
            sci_values = [(d + m) / 2 for d, m in zip(norm_densities, norm_motions)]
            avg_sci = np.mean(sci_values) if sci_values else 0.0
            
            # Classify complexity level
            if avg_sci < 0.33:
                complexity_level = 'Low'
            elif avg_sci < 0.66:
                complexity_level = 'Medium'
            else:
                complexity_level = 'High'
            
            logger.info(f"SCI computed: {avg_sci:.4f} ({complexity_level})")
            return float(avg_sci), complexity_level
        
        except Exception as e:
            logger.error(f"Error computing SCI: {e}")
            return 0.0, 'Low'
    
    # NEW CODE START - SCI Description Helper
    def _get_sci_description(self, sci: float, complexity_level: str) -> str:
        """
        Get human-readable SCI description
        
        Args:
            sci: Scene Complexity Index value
            complexity_level: Complexity level (Low/Medium/High)
        
        Returns:
            Descriptive text
        """
        descriptions = {
            'Low': f"SCI: {sci:.3f} - Low Activity Scene (minimal motion and objects)",
            'Medium': f"SCI: {sci:.3f} - Moderate Activity Scene (some motion and objects)",
            'High': f"SCI: {sci:.3f} - High Activity Scene (significant motion and objects)"
        }
        return descriptions.get(complexity_level, f"SCI: {sci:.3f}")
    
    # NEW CODE START - Frame explanation generator
    def _generate_frame_explanation(self, object_count: int, motion: float) -> str:
        """
        Generate explanation for why frame was selected
        
        Args:
            object_count: Number of detected objects
            motion: Motion intensity value (0-1 normalized)
        
        Returns:
            Explanation string
        """
        motion_threshold = 0.3
        object_threshold = 2
        
        has_high_motion = motion > motion_threshold
        has_high_objects = object_count > object_threshold
        
        if has_high_motion and has_high_objects:
            return "🔴 High object density and strong motion detected"
        elif has_high_objects:
            return "🟠 High object presence detected"
        elif has_high_motion:
            return "🟡 Significant motion activity detected"
        else:
            return "⚪ Frame captured for continuity"
    
    def save_top_frames_with_boxes(self, frames: List[np.ndarray], 
                                  top_frames_data: List[Dict],
                                  detections_map: Dict) -> bool:
        """
        Save top frames with bounding boxes as JPG images
        
        Args:
            frames: All frames from video
            top_frames_data: Top frames metadata
            detections_map: Detections per frame
        
        Returns:
            True if successful
        """
        try:
            # Create frames directory if it doesn't exist
            frames_dir = os.path.join('static', 'frames')
            os.makedirs(frames_dir, exist_ok=True)
            logger.info(f"Using frames directory: {frames_dir}")
            
            for frame_info in top_frames_data:
                frame_idx = frame_info['frame_index']
                
                if frame_idx < len(frames):
                    frame = frames[frame_idx].copy()
                    
                    # Draw bounding boxes if available
                    if frame_idx in detections_map and detections_map[frame_idx]:
                        detections = detections_map[frame_idx]
                        frame = self.yolo_detector.draw_detections(frame, detections)
                    
                    # Save frame as JPG
                    filename = f"frame_{frame_idx}.jpg"
                    filepath = os.path.join(frames_dir, filename)
                    cv2.imwrite(filepath, frame)
                    
                    logger.info(f"Saved frame image: {filepath}")
            
            logger.info(f"Successfully saved {len(top_frames_data)} frame images")
            return True
        
        except Exception as e:
            logger.error(f"Error saving frame images: {e}")
            return False
    
    # NEW CODE END - Frame explanation generator
    
    # NEW CODE END - SCI Description Helper
    
    # NEW CODE END - Enhanced Video Conversion
    # ===================================
    
    def process_video_complete(self, video_path: str, output_path: str,
                              selected_class: str = None,
                              confidence: float = None,
                              reduction_factor: float = 0.5,
                              restricted_zones: List[Dict] = None) -> Dict:
        """
        Complete video processing pipeline
        
        Args:
            video_path: Input video path
            output_path: Output video path
            selected_class: Filter to specific object class
            confidence: Detection confidence threshold
            reduction_factor: Frame reduction target (0.5 = keep 50%)
        
        Returns:
            Dictionary with processing result
        """
        try:
            logger.info(f"Starting complete video processing: {video_path}")
            
            # Extract frames
            frames, fps, duration, total_frames = self.extract_frames(video_path)
            
            # Detect objects and compute densities
            detection_result = self.process_frames_with_detection(
                frames, selected_class=selected_class, confidence=confidence
            )
            
            if not detection_result['success']:
                return {'success': False, 'error': detection_result.get('error')}
            
            # Compute scores
            scoring_result = self.compute_frame_scores(
                frames,
                detection_result['detections_per_frame'],
                detection_result['object_densities']
            )
            
            if not scoring_result['success']:
                return {'success': False, 'error': scoring_result.get('error')}
            
            motion_values = [float(value) for value in scoring_result.get('motion_intensities', [])]
            
            # Select continuous event segments for the summary video. This
            # preserves motion/context better than isolated frame picking.
            summary_segments, final_indices = self.select_summary_segments(
                scoring_result['scores'],
                fps=fps,
                reduction_factor=reduction_factor
            )
            
            # NEW CODE START - Store per-frame detections and get top frames
            # Store detections per frame as dict {frame_idx: [detections]}
            detections_map = {}
            for idx, detections in enumerate(detection_result.get('detections_per_frame', [])):
                if detections:
                    detections_map[idx] = detections

            class_counts_per_frame = detection_result.get('class_counts_per_frame', [])
            causality_engine = CausalityEngine()
            frame_causality = []

            for idx, detections in enumerate(detection_result.get('detections_per_frame', [])):
                class_counts_dict = class_counts_per_frame[idx] if idx < len(class_counts_per_frame) else {}
                motion_value = motion_values[idx] if idx < len(motion_values) else 0.0
                frame_data = {
                    "object_count": len(detections),
                    "class_counts": class_counts_dict,
                    "motion_intensity": motion_value
                }

                causality_output = causality_engine.analyze(frame_data)
                frame_causality.append({
                    'event': causality_output['event'],
                    'explanation': causality_output['explanation'],
                    'causality_metrics': causality_output['metrics']
                })

            restricted_zone_analysis = self.analyze_restricted_zones(
                frames=frames,
                detections_per_frame=detection_result.get('detections_per_frame', []),
                scores=scoring_result['scores'],
                fps=fps,
                restricted_zones=restricted_zones or []
            )

            if restricted_zone_analysis.get('violations'):
                summary_segments = self.merge_zone_segments(
                    summary_segments=summary_segments,
                    zone_violations=restricted_zone_analysis['violations'],
                    total_frames=len(frames),
                    fps=fps
                )
                final_indices = self.segments_to_indices(summary_segments, len(frames))
                logger.info(
                    "Restricted zone analysis: %s zones, %s violations, summary expanded to %s frames",
                    len(restricted_zone_analysis.get('zones', [])),
                    len(restricted_zone_analysis.get('violations', [])),
                    len(final_indices)
                )
            
            # Get top 5 most important frames (only from selected frames)
            scores = np.array(scoring_result['scores'])
            top_5_indices = np.argsort(scores)[-5:][::-1]  # Top 5, sorted descending
            
            # NEW CODE START - Get low-score frames for comparison
            low_5_indices = np.argsort(scores)[:5]  # 5 lowest scores
            lowest_frame_idx = int(low_5_indices[0]) if len(low_5_indices) > 0 else 0
            
            top_frames_data = []
            
            for top_idx in top_5_indices:
                if top_idx < len(frames):
                    frame_detections = detection_result['detections_per_frame'][top_idx] if top_idx < len(detection_result['detections_per_frame']) else []
                    obj_count = len(frame_detections)
                    motion_val = float(motion_values[top_idx]) if top_idx < len(motion_values) else 0.0
                    
                    # NEW CODE START - Generate frame explanation
                    explanation = self._generate_frame_explanation(obj_count, motion_val)
                    # NEW CODE END - Generate frame explanation
                    
                    top_frames_data.append({
                        'frame_index': int(top_idx),
                        'importance_score': float(scores[top_idx]),
                        'motion': motion_val,
                        'object_count': obj_count,
                        'is_selected': int(top_idx in final_indices),
                        'event': frame_causality[top_idx]['event'] if top_idx < len(frame_causality) else 'Normal Activity',
                        'explanation': frame_causality[top_idx]['explanation'] if top_idx < len(frame_causality) else explanation,
                        'causality_metrics': frame_causality[top_idx]['causality_metrics'] if top_idx < len(frame_causality) else None,
                        'evidence_boxes': frame_detections,
                        'image_path': f'/api/frame/{int(top_idx)}',  # NEW: Path to frame image
                        'low_score_comparison_index': lowest_frame_idx  # NEW: Low frame for all
                    })
            
            # NEW CODE END - Store per-frame detections
            
            # Create summary video WITH bounding boxes
            video_result = self.create_summary_video_with_boxes(
                video_path, output_path, frames, final_indices, 
                detections_map, selected_class=selected_class, fps=fps
            )
            
            if not video_result['success']:
                return video_result
            
            # NEW CODE START - Compute SCI and Extended Data
            # Get object densities for SCI computation
            detections_per_frame = detection_result.get('detections_per_frame', [])
            object_densities = detection_result.get('object_densities', [])
            
            # Note: motion_values already computed earlier for top frames
            
            # Compute SCI
            avg_sci, complexity_level = self.compute_sci_per_segment(object_densities, motion_values)
            
            # Create timeline data (selected vs total frames)
            timeline_data = [1 if i in final_indices else 0 for i in range(len(frames))]
            
            # Segment motion and scores for charting (sample every 5 frames for performance)
            segment_size = max(1, len(frames) // 50)  # Create ~50 segments
            motion_segments = []
            importance_segments = []
            
            for i in range(0, len(frames), segment_size):
                end_idx = min(i + segment_size, len(frames))
                motion_segments.append(float(np.mean(motion_values[i:end_idx])))
                if scoring_result.get('scores'):
                    importance_segments.append(float(np.mean(scoring_result['scores'][i:end_idx])))
            
            # NEW CODE END - Compute SCI and Extended Data
            
            # Prepare comprehensive result
            original_duration_str = format_seconds(duration)
            summary_duration_str = format_seconds(video_result['duration'])
            reduction_pct = 100 * (1 - len(final_indices) / len(frames))
            
            # NEW CODE START - Normalize chart data
            # Normalize motion and importance for better chart display
            max_motion = max(motion_segments) if motion_segments else 1.0
            max_importance = max(importance_segments) if importance_segments else 1.0
            
            if max_motion == 0:
                max_motion = 1.0
            if max_importance == 0:
                max_importance = 1.0
            
            normalized_motion = [float(m / max_motion) for m in motion_segments]
            normalized_importance = [float(i / max_importance) for i in importance_segments]
            # NEW CODE END - Normalize chart data
            
            # NEW CODE START - Compute low frame data for comparison
            lowest_frame_score = float(scores[lowest_frame_idx]) if lowest_frame_idx < len(scores) else 0.0
            lowest_frame_detections = detection_result['detections_per_frame'][lowest_frame_idx] if lowest_frame_idx < len(detection_result['detections_per_frame']) else []
            lowest_frame_motion = float(motion_values[lowest_frame_idx]) if lowest_frame_idx < len(motion_values) else 0.0
            # NEW CODE END - Compute low frame data for comparison

            selected_frames_data = []
            for frame_idx in final_indices:
                frame_detections = detection_result['detections_per_frame'][frame_idx] if frame_idx < len(detection_result['detections_per_frame']) else []
                selected_frames_data.append({
                    'frame_index': int(frame_idx),
                    'event': frame_causality[frame_idx]['event'] if frame_idx < len(frame_causality) else 'Normal Activity',
                    'explanation': frame_causality[frame_idx]['explanation'] if frame_idx < len(frame_causality) else 'No explanation available.',
                    'causality_metrics': frame_causality[frame_idx]['causality_metrics'] if frame_idx < len(frame_causality) else None,
                    'evidence_boxes': frame_detections
                })

            risk_timeline = self.generate_risk_timeline(
                summary_segments=summary_segments,
                detections_per_frame=detections_per_frame,
                motion_values=motion_values,
                scores=scoring_result['scores'],
                fps=fps,
                frame_causality=frame_causality,
                restricted_zone_violations=restricted_zone_analysis.get('violations', [])
            )
            
            result = {
                'success': True,
                'output_path': output_path,
                'original_frames': len(frames),
                'original_duration': duration,
                'original_duration_str': original_duration_str,
                'summary_frames': len(final_indices),
                'summary_duration': video_result['duration'],
                'summary_duration_str': summary_duration_str,
                'reduction_percentage': reduction_pct,
                'fps': fps,
                'output_size_mb': video_result['size_mb'],
                'statistics': scoring_result['statistics'],
                # NEW DATA FOR FRONTEND
                'sci': avg_sci,
                'complexity_level': complexity_level,
                'sci_description': self._get_sci_description(avg_sci, complexity_level),
                'selected_indices': list(final_indices),
                'summary_segments': [
                    {
                        'start_frame': int(start_idx),
                        'end_frame': int(end_idx),
                        'start_time': float(start_idx / fps) if fps else 0.0,
                        'end_time': float(end_idx / fps) if fps else 0.0,
                        'duration': float((end_idx - start_idx + 1) / fps) if fps else 0.0
                    }
                    for start_idx, end_idx in summary_segments
                ],
                'timeline_data': timeline_data,
                'motion_data': normalized_motion,
                'importance_data': normalized_importance,
                'top_frames': top_frames_data,  # NEW: Top 5 important frames
                'selected_frames_data': selected_frames_data,
                'risk_timeline': risk_timeline,
                'restricted_zone_analysis': {
                    'zones': restricted_zone_analysis.get('zones', []),
                    'violations': restricted_zone_analysis.get('violations', [])
                },
                'low_frame_index': lowest_frame_idx,  # NEW: Index of lowest scoring frame
                'low_frame_score': lowest_frame_score  # NEW: Score of lowest frame
            }
            
            # Attempt FFmpeg conversion for H264 (fallback to MP4V if fails)
            try:
                temp_output = output_path.replace('.mp4', '_temp.mp4')
                if self.convert_video_h264_ffmpeg(output_path, temp_output):
                    os.replace(temp_output, output_path)
                    logger.info("Video successfully converted to H264")
            except Exception as e:
                logger.warning(f"FFmpeg conversion skipped: {e}. Using original MP4V video.")
            
            # NEW CODE START - Save top frames as images
            try:
                evidence_frames_to_save = list(top_frames_data)
                saved_frame_indexes = {
                    int(frame_info['frame_index'])
                    for frame_info in evidence_frames_to_save
                    if 'frame_index' in frame_info
                }

                for violation in restricted_zone_analysis.get('violations', []):
                    evidence_frame = int(violation.get('evidence_frame', -1))
                    if 0 <= evidence_frame < len(frames) and evidence_frame not in saved_frame_indexes:
                        evidence_frames_to_save.append({'frame_index': evidence_frame})
                        saved_frame_indexes.add(evidence_frame)

                self.save_top_frames_with_boxes(frames, evidence_frames_to_save, detections_map)
                logger.info(f"Saved {len(evidence_frames_to_save)} evidence frames as images")
            except Exception as e:
                logger.warning(f"Failed to save frame images: {e}")
            # NEW CODE END - Save top frames as images
            
            logger.info(f"Video processing completed successfully")
            logger.info(f"Reduction: {reduction_pct:.1f}% ({len(final_indices)}/{len(frames)} frames)")
            logger.info(f"SCI: {avg_sci:.4f} ({complexity_level})")
            
            return result
        
        except Exception as e:
            logger.error(f"Error in complete video processing: {e}")
            return {'success': False, 'error': str(e)}
