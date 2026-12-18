# Test video criteria

One shared test set for Tallyframe: the counting benchmark and the top-down model both score against the clips in `catalog.csv`. Every candidate is checked against the rules for its footage type, and every rejection goes in `rejected.csv` with its reason. Nothing runs on the set until Tyler approves the contact sheet.

## Rules for every clip

- **License:** allows commercial use, recorded per clip with its credit line. Clips used to train any Tallyframe model never appear here, and neither does any other footage from the same camera.
- **Camera:** fixed and still for the whole clip. No pans, zooms, cuts, timelapse or speed changes. Checked on frames sampled across the full length, not only the start.
- **Real footage first:** recordings as the camera produced them. Synthetic copies (made gray, smaller and compressed) are a separate, labelled extra and never count toward coverage.
- **Traffic all the way through:** at least one crossing per minute on average, and no stretch of more than a third of the clip without one. Clips that are busy only at one end are trimmed or rejected.
- **Countable by a person:** each crossing can be seen and told apart on replay. Crowds that overlap at the line are rejected for that line.
- **Truth:** every line is counted twice, by two independent methods (frame-by-frame replay, and a slit image along the line checked against frames). Each count records class and direction. If the two counts disagree and replay can't settle it, the clip is left out and logged.
- **Size:** target objects at least 20 px tall at the source resolution.

## Footage types (ground level)

| Type | What it is | Lines count | Minimum per type |
|---|---|---|---|
| security-day | Fixed outdoor CCTV in daylight, mounted high and angled down | people and vehicles | 6 clips, 4 cameras, 120 crossings |
| security-ir | Fixed thermal or infrared CCTV, low resolution | people and vehicles | 4 clips, 3 cameras, 60 crossings |
| security-night | Fixed CCTV after dark, lit by streetlights or building lights | people and vehicles | 3 clips, 2 cameras, 30 crossings |
| indoor | Fixed indoor CCTV: lobby, hallway, doorway | people | 4 clips, 3 cameras, 80 crossings |
| entrance | Vehicles entering or leaving a lot, gate or drive | vehicles | 4 clips, 3 cameras, 60 crossings |
| street | Real street recordings at eye level or from a window (stock) | people and vehicles | 4 clips, 4 places, 60 crossings |

A type that can't reach its minimum is reported as thin, with its numbers, rather than scored as if it were complete.

## Clip length

Security, indoor and entrance clips: 3 to 10 minutes, plus one 20 to 30 minute clip per security type to check long recordings. Street clips come from stock libraries, which sell short shots, so they may be 15 to 60 seconds with at least 3 crossings each.

## Roles

- **test:** scored in every benchmark run.
- **regression:** scored to make sure a new model or setting doesn't get worse on footage it wasn't built for.
- **extra:** synthetic copies, scored and reported separately.

## How truth is counted

- Count A: a full look at the clip, from strips of frames taken every second or two with the line drawn on them.
- Count B: every motion event near the line, each checked on its own frames.
- Where A and B differ, the frames around that moment settle it. If the frames can't settle it, the clip is left out and logged in `rejected.csv`.

## Status on Dec 18

The first run uses the clips counted so far. Entrance has 4 clips from one camera (43 vehicles), security-ir has 1 clip (12 vehicles) and street has 4 short stock clips (16 crossings). Security-day people, security-night, indoor and shop are thin or empty and are reported that way.

## Files

- `catalog.csv`: one row per accepted clip. Columns: id, footage_type, role, source, page, license, credit, site, camera, date, start_s, end_s, resolution, fps, classes, line (x1 y1 x2 y2, fractions of the frame), truth (class:count;...), crossings_per_min, count1, count2, agree, notes.
- `rejected.csv`: candidate, source, footage_type, reason, checked_by.
- `contact_sheet.py`: builds the contact sheet from `catalog.csv`: six frames spread across each clip, with the line drawn and the catalog row under them.
