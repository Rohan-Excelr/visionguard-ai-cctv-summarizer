class IntentEngine:
    def analyze(self, detections):
        objects = [d['class'] for d in detections]

        intent = "Normal Scene"
        explanation = []

        if "person" in objects:
            if any(obj in objects for obj in ["bottle", "cup"]):
                intent = "Person interacting with object"
                explanation.append("Person and object detected close together")

        vehicle_count = sum(1 for obj in objects if obj in ["car", "bus", "truck"])
        if vehicle_count > 10:
            intent = "Traffic congestion"
            explanation.append("High number of vehicles")

        return {
            "intent": intent,
            "explanation": explanation,
            "detections": detections
        }
