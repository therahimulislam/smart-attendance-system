"""
FaceAttend — Liveness Detection Engine (Phase 11)

Implements multi-frame passive liveness analysis using frame variance:

  Frame variance check (photo/replay attack prevention)
  -------------------------------------------------------
  A static printed photo or screen replay has near-zero pixel variance
  across frames. A live face has natural micro-movements → measurable
  variance. A blink also creates a significant spike in variance.

  Face presence is confirmed on the FRONTEND by MediaPipe FaceLandmarker
  in real-time before frames are even submitted. The backend does NOT need
  to re-run InsightFace on every liveness frame — that would be slow,
  unreliable on small (320×240) images, and redundant.

Attack resistance:
  - Photo attack: fails frame variance check (identical frames)
  - Pre-recorded video: mitigated by server-side challenge nonce
    (time-limited, single-use) and per-session binding
  - Screen replay: same variance pattern + nonce binding

Usage:
    from apps.face.liveness import liveness_engine, LivenessResult

    result = liveness_engine.analyze(list_of_frame_bytes)
    if result.is_live:
        # grant attendance
"""
import logging
from dataclasses import dataclass

import numpy as np

logger = logging.getLogger(__name__)


@dataclass
class LivenessResult:
    """Result from a liveness analysis pass."""
    is_live: bool
    reason: str
    confidence: float      # 0.0 – 1.0
    variance: float        # mean pixel std-dev across frames (grayscale 0–255)
    faces_detected: int    # always 0 now (frontend handles face detection)
    frames_analyzed: int


class LivenessEngine:
    """
    Passive multi-frame liveness analyzer using frame variance only.

    The face presence check has been moved to the frontend (MediaPipe
    FaceLandmarker detects the face in real-time and only triggers
    frame capture once a face is confirmed). This makes the backend
    check fast, reliable, and free of model-loading dependencies.

    Parameters (class-level, can be overridden for testing):
        MIN_FRAMES    — minimum frames that must be submitted
        MIN_VARIANCE  — minimum mean pixel std-dev (photo attack threshold)
    """

    MIN_FRAMES   = 3
    MAX_FRAMES   = 15
    # Lowered threshold: a blink creates ~1.5-4.0 variance even at small size.
    # Static photo replays are typically < 0.5.
    MIN_VARIANCE = 0.8

    def analyze(self, frames_bytes: list[bytes]) -> LivenessResult:
        """
        Analyze a list of image frames for liveness using frame variance.

        Args:
            frames_bytes: list of raw JPEG/PNG bytes (webcam captures).

        Returns:
            LivenessResult with is_live, reason, confidence, variance.
        """
        import cv2

        if not frames_bytes or len(frames_bytes) < self.MIN_FRAMES:
            return LivenessResult(
                is_live=False,
                reason=f"Too few frames submitted (got {len(frames_bytes)}, need {self.MIN_FRAMES}). Please blink and try again.",
                confidence=0.0, variance=0.0,
                faces_detected=0, frames_analyzed=0,
            )

        gray_frames = []
        decode_errors = 0
        frames_to_process = frames_bytes[:self.MAX_FRAMES]

        for raw in frames_to_process:
            try:
                arr = np.frombuffer(raw, dtype=np.uint8)
                img = cv2.imdecode(arr, cv2.IMREAD_GRAYSCALE)
                if img is None:
                    decode_errors += 1
                    continue
                gray_frames.append(img)
            except Exception:
                decode_errors += 1
                continue

        frames_analyzed = len(gray_frames)
        if frames_analyzed < self.MIN_FRAMES:
            return LivenessResult(
                is_live=False,
                reason=f"Could not decode enough frames ({frames_analyzed} valid, {decode_errors} failed). Please try again.",
                confidence=0.0, variance=0.0,
                faces_detected=0, frames_analyzed=frames_analyzed,
            )

        # ---- Frame variance check ----
        # Resize all frames to small size for fair, fast comparison
        target_h, target_w = 120, 160
        resized = []
        for g in gray_frames:
            try:
                r = cv2.resize(g, (target_w, target_h))
                resized.append(r.astype(np.float32))
            except Exception:
                pass

        if len(resized) < self.MIN_FRAMES:
            return LivenessResult(
                is_live=False,
                reason="Frame processing failed. Please try again.",
                confidence=0.0, variance=0.0,
                faces_detected=0, frames_analyzed=frames_analyzed,
            )

        stack = np.stack(resized, axis=0)      # shape: (N, H, W)
        pixel_std = np.std(stack, axis=0)      # per-pixel std across frames
        mean_variance = float(np.mean(pixel_std))

        # Confidence: 0 at variance=0, saturates to 1 at variance=8
        confidence = min(mean_variance / 8.0, 1.0)

        if mean_variance < self.MIN_VARIANCE:
            return LivenessResult(
                is_live=False,
                reason=(
                    f"Insufficient motion detected (variance={mean_variance:.2f}, "
                    f"required≥{self.MIN_VARIANCE}). "
                    "Please ensure your face is visible and blink clearly."
                ),
                confidence=confidence,
                variance=round(mean_variance, 3),
                faces_detected=0,
                frames_analyzed=frames_analyzed,
            )

        logger.info(
            "Liveness PASS: variance=%.2f frames=%d",
            mean_variance, frames_analyzed,
        )
        return LivenessResult(
            is_live=True,
            reason="Liveness verified.",
            confidence=round(confidence, 3),
            variance=round(mean_variance, 3),
            faces_detected=0,
            frames_analyzed=frames_analyzed,
        )


# Module-level singleton
liveness_engine = LivenessEngine()
