import numpy as np


class CausalityEngine:
    def __init__(self):
        self.prev_features = None

    def extract_features(self, frame_data):
        """
        frame_data contains:
        - object_count
        - class_counts (dict)
        - motion_intensity
        """
        total_objects = frame_data["object_count"]
        vehicles = sum(
            frame_data["class_counts"].get(class_name, 0)
            for class_name in ["car", "bus", "truck"]
        )
        persons = frame_data["class_counts"].get("person", 0)

        return {
            "total_objects": total_objects,
            "vehicles": vehicles,
            "persons": persons,
            "motion": float(frame_data["motion_intensity"])
        }

    def compute_changes(self, current):
        if self.prev_features is None:
            self.prev_features = current
            return None

        prev = self.prev_features

        changes = {
            "obj_change": current["total_objects"] - prev["total_objects"],
            "obj_ratio": (current["total_objects"] + 1) / (prev["total_objects"] + 1),
            "motion_change": current["motion"] - prev["motion"],
            "motion_ratio": (current["motion"] + 1e-6) / (prev["motion"] + 1e-6),
            "vehicle_count": current["vehicles"],
            "person_count": current["persons"]
        }

        self.prev_features = current
        return changes

    def classify_event(self, changes):
        if changes is None:
            return "Initializing"

        if changes["motion_ratio"] > 1.5 and changes["obj_ratio"] > 1.5:
            return "Activity Surge"

        if changes["vehicle_count"] > 10 and changes["motion_ratio"] < 1.2:
            return "Traffic Congestion"

        if changes["person_count"] > 0 and changes["obj_change"] > 0:
            return "Human-Object Interaction"

        return "Normal Activity"

    def generate_explanation(self, changes, event):
        if changes is None:
            return "Insufficient data for explanation"

        if event == "Activity Surge":
            return (
                f"Activity surge detected: object count increased by {changes['obj_change']} "
                f"({(changes['obj_ratio'] - 1) * 100:.0f}%) and motion rose by "
                f"{(changes['motion_ratio'] - 1) * 100:.0f}% compared to previous frame."
            )

        if event == "Traffic Congestion":
            return (
                f"Traffic congestion observed with {changes['vehicle_count']} vehicles "
                f"and minimal motion change ({(changes['motion_ratio'] - 1) * 100:.0f}%)."
            )

        if event == "Human-Object Interaction":
            return (
                f"Interaction detected: presence of person with object increase of "
                f"{changes['obj_change']} and motion variation of {(changes['motion_ratio'] - 1) * 100:.0f}%."
            )

        return (
            f"Scene remains stable: object change {changes['obj_change']} and motion shift "
            f"{changes['motion_change']:.4f} with no significant activity change."
        )

    def analyze(self, frame_data):
        features = self.extract_features(frame_data)
        changes = self.compute_changes(features)
        event = self.classify_event(changes)
        explanation = self.generate_explanation(changes, event)

        return {
            "event": event,
            "explanation": explanation,
            "metrics": changes
        }
