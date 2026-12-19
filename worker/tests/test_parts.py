from tallyframe_worker.parts import merge, split


def test_split_covers_the_whole_span_evenly():
    parts = split(0, 3000, 1200)
    assert len(parts) == 3
    assert parts[0][0] == 0 and parts[-1][1] == 3000
    assert all(abs((b - a) - 1000) < 0.01 for a, b in parts)
    assert split(10, 100, 1200) == [(10, 100)]


def test_merge_offsets_times_and_keeps_ids_apart():
    def part(start, ids, labels):
        return {
            "start": start,
            "tracks": {
                "width": 1280,
                "height": 720,
                "duration": 100,
                "sampleFps": 10,
                "labels": labels,
                "footage": {"brightness": 100, "saturation": 50},
                "tracks": [{"id": i, "label": 0, "t": [0.0, 0.1], "b": [0, 0, 0.1, 0.1, 0, 0, 0.1, 0.1]} for i in ids],
            },
        }

    out = merge([part(100, [1], ["truck"]), part(0, [1], ["car"])], 0)
    assert out["labels"] == ["car", "truck"]
    assert [t["id"] for t in out["tracks"]] == [1, 10_000_001]
    assert out["tracks"][1]["t"] == [100.0, 100.1]
    assert out["tracks"][1]["label"] == 1
    assert out["duration"] == 200
    assert out["footage"]["brightness"] == 100
