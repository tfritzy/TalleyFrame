GPU cost assumes $0.80 per GPU hour. Synthetic cctv copies are shown but left out of the totals.

| Setting | Group | Miscounted | Error | security-ir | street | synthetic cctv copy | GPU s per video min | $ per video hour |
|---|---|---|---|---|---|---|---|---|
| everyday | current | 17/17 | 100.0% | 17/17 | – | – | 10.0 | 0.13 |
| yolo11x-640 | detector | 17/17 | 100.0% | 17/17 | – | – | 14.8 | 0.20 |
| yolo11x-640-all | helpers | 21/33 | 63.6% | 15/17 | 6/16 | 6/16 | 363.0 | 4.84 |

| Clip | Type | Truth | everyday | yolo11x-640 | yolo11x-640-all |
|---|---|---|---|---|---|
| suburban-bus | street | 1 | – | – | 1 (off 0) |
| suburban-bus--cctv | synthetic cctv copy | 1 | – | – | 0 (off 1) |
| mk-4272-traffic-light | street | 5 | – | – | 6 (off 1) |
| mk-4272-traffic-light--cctv | synthetic cctv copy | 5 | – | – | 3 (off 2) |
| mk-4169-building-walkers | street | 9 | – | – | 14 (off 5) |
| mk-4169-building-walkers--cctv | synthetic cctv copy | 9 | – | – | 6 (off 3) |
| px-36149368-chongqing-street | street | 1 | – | – | 1 (off 0) |
| px-36149368-chongqing-street--cctv | synthetic cctv copy | 1 | – | – | 1 (off 0) |
| meva-g474-ir-walkers-20min | security-ir | 17 | 0 (off 17) | 0 (off 17) | 2 (off 15) |
