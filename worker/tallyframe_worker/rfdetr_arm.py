from __future__ import annotations

from pathlib import Path

import cv2

from .pipeline import TrackBuilder, open_video

_models: dict[str, object] = {}


def load_rfdetr(name: str):
    if name not in _models:
        from rfdetr import RFDETRLarge, RFDETRMedium, RFDETRSmall

        loader = {"rfdetr-medium": RFDETRMedium, "rfdetr-small": RFDETRSmall, "rfdetr-large": RFDETRLarge}[name]
        model = loader()
        try:
            model.optimize_for_inference()
        except Exception:
            pass
        _models[name] = model
    return _models[name]


def detect_rfdetr(path: Path, model_name: str, classes: list[str], conf: float, sample_fps: float) -> dict:
    import numpy as np
    from rfdetr.assets.coco_classes import COCO_CLASSES
    from trackers import ByteTrackTracker

    model = load_rfdetr(model_name)
    wanted = [c for c in classes if c in COCO_CLASSES.values()]
    label_index = {name: i for i, name in enumerate(wanted)}
    ids = {cid: name for cid, name in COCO_CLASSES.items() if name in label_index}
    cap, fps, _ = open_video(path)
    stride = max(1, round(fps / sample_fps))
    tracker = ByteTrackTracker(
        lost_track_buffer=90,
        frame_rate=fps / stride,
        track_activation_threshold=conf,
        minimum_consecutive_frames=1,
        minimum_iou_threshold=0.2,
        high_conf_det_threshold=conf,
    )
    tracks: dict[int, TrackBuilder] = {}
    width = height = 0
    i = 0
    while True:
        if i % stride != 0:
            if not cap.grab():
                break
            i += 1
            continue
        ok, frame = cap.read()
        if not ok:
            break
        t = i / fps
        height, width = frame.shape[:2]
        detections = model.predict(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB), threshold=conf, include_source_image=False)
        if detections.class_id is not None and len(detections) > 0:
            keep = np.array([int(c) in ids for c in detections.class_id], dtype=bool)
            detections = detections[keep]
        tracked = tracker.update(detections)
        if tracked.tracker_id is not None:
            for tid, cid, (x1, y1, x2, y2) in zip(tracked.tracker_id, tracked.class_id, tracked.xyxy):
                if tid is None or int(tid) < 0:
                    continue
                name = ids.get(int(cid))
                if name is None:
                    continue
                tb = tracks.get(int(tid))
                if tb is None:
                    tb = tracks[int(tid)] = TrackBuilder(label=label_index[name])
                tb.t.append(round(t, 3))
                tb.b.extend(
                    [
                        round(float(x1) / width, 4),
                        round(float(y1) / height, 4),
                        round(float(x2 - x1) / width, 4),
                        round(float(y2 - y1) / height, 4),
                    ]
                )
        i += 1
    cap.release()
    return {
        "version": 1,
        "width": width,
        "height": height,
        "duration": round(i / fps, 3),
        "sampleFps": round(fps / stride, 3),
        "labels": wanted,
        "footage": {"brightness": None, "saturation": None},
        "tracks": [{"id": tid, "label": tb.label, "t": tb.t, "b": tb.b} for tid, tb in tracks.items()],
    }

