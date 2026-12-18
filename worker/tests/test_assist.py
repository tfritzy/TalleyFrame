from pathlib import Path

import numpy as np

from tallyframe_worker.assist import Assist, MotionGate, detect_assisted, stitch

CLIP = Path(__file__).parent / "fixtures" / "clip.mp4"


def moving_track(tid, t0, t1, x0, speed, label=0):
    times = [round(t0 + k * 0.1, 2) for k in range(int(round((t1 - t0) / 0.1)) + 1)]
    boxes = []
    for t in times:
        boxes += [x0 + speed * (t - t0), 0.5, 0.05, 0.1]
    return {"id": tid, "label": label, "t": times, "b": boxes}


def test_stitch_joins_a_track_broken_by_a_short_gap():
    a = moving_track(1, 0.0, 2.0, 0.1, 0.1)
    b = moving_track(2, 3.0, 5.0, 0.4, 0.1)
    out, merged = stitch([a, b], ["car"])
    assert merged == 1
    assert len(out) == 1
    assert out[0]["t"][0] == 0.0 and out[0]["t"][-1] == 5.0


def test_stitch_leaves_ambiguous_and_distant_tracks_apart():
    a = moving_track(1, 0.0, 2.0, 0.1, 0.1)
    b = moving_track(2, 3.0, 5.0, 0.4, 0.1)
    c = moving_track(3, 3.0, 5.0, 0.41, 0.1)
    far = moving_track(4, 3.0, 5.0, 0.9, 0.1)
    out, merged = stitch([a, b, c], ["car"])
    assert merged == 0 and len(out) == 3
    out, merged = stitch([a, far], ["car"])
    assert merged == 0
    out, merged = stitch([a, moving_track(5, 3.0, 5.0, 0.4, 0.1, label=1)], ["car", "person"])
    assert merged == 0


def test_motion_gate_skips_still_frames_and_wakes_on_movement():
    gate = MotionGate(warmup=5, keyframe=1000, hold=3)
    still = np.full((360, 640, 3), 90, np.uint8)
    states = [gate.step(still)[0] for _ in range(40)]
    assert not any(states[10:])
    woke = []
    for k in range(10):
        frame = still.copy()
        frame[150:200, 40 * k + 20 : 40 * k + 60] = 250
        woke.append(gate.step(frame)[0])
    assert any(woke)


def test_assisted_detection_returns_tracks():
    arm = {"name": "t", "model": "everyday", "imgsz": 640, "fps": 10, "conf": 0.25, "tracker": "default"}
    assist = Assist(gate=True, rescue=True, tile=640, stitch=True, verify="everyday", verify_below=0.6)
    tracks = detect_assisted(CLIP, arm, ["person", "car", "bicycle"], assist)
    assert tracks["labels"] == ["person", "car", "bicycle"]
    assert len(tracks["tracks"]) > 0
    for track in tracks["tracks"]:
        assert len(track["b"]) == 4 * len(track["t"])
        assert track["t"] == sorted(track["t"])
    assert tracks["assist"]["detected"] <= tracks["assist"]["sampled"]
