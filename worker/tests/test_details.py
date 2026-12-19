import cv2
import numpy as np

from tallyframe_worker import details


def make_video(path, frames=40, fps=10):
    out = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), fps, (320, 180))
    for i in range(frames):
        img = np.full((180, 320, 3), 60, np.uint8)
        x = 20 + i * 5
        cv2.rectangle(img, (x, 60), (x + 40, 100), (255, 255, 255), -1)
        out.write(img)
    out.release()


def track(label, n=30):
    t = [round(i / 10, 3) for i in range(n)]
    b = []
    for i in range(n):
        b += [(20 + i * 5) / 320, 60 / 180, 40 / 320, 40 / 180]
    return {"id": 1, "label": label, "t": t, "b": b}


def test_summarize_keeps_confident_answers_only():
    response = {
        "answers": {
            "kind": {"type": "choice", "choice": "suv", "confidence": 0.9},
            "color": {"type": "choice", "choice": "white", "confidence": 0.4},
            "taxi": {"type": "noul", "noul": 0.92},
            "work": {"type": "noul", "noul": 0.3},
        }
    }
    assert details.summarize(response) == {"kind": "suv", "taxi": True}


def test_summarize_marks_confident_junk():
    response = {"answers": {"kind": {"type": "choice", "choice": "junk", "confidence": 0.95}}}
    assert details.summarize(response) == {"junk": True}
    assert details.summarize({"error": "x"}) is None


def test_describe_asks_once_per_track_and_stores_details(tmp_path, monkeypatch):
    video = tmp_path / "v.mp4"
    make_video(video)
    tracks = {"labels": ["car", "person", "dog"], "tracks": [track(0), {**track(1), "id": 2}, {**track(2), "id": 3}]}
    calls = []

    def fake(key, images, questions):
        calls.append((len(images), "trailer" in questions))
        return {"answers": {"kind": {"type": "choice", "choice": "sedan", "confidence": 0.8}}, "usage": {"cost": 0.00004}}

    monkeypatch.setattr(details, "ask", fake)
    stats = details.describe(video, tracks, 0, key="k")
    assert sorted(calls) == [(3, False), (3, True)]
    assert tracks["tracks"][0]["d"] == {"kind": "sedan"}
    assert "d" not in tracks["tracks"][2]
    assert stats["answered"] == 2


def test_describe_does_nothing_without_a_key(tmp_path):
    tracks = {"labels": ["car"], "tracks": [track(0)]}
    assert details.describe(tmp_path / "missing.mp4", tracks, 0, key="")["asked"] == 0
