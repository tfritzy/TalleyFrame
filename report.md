GPU cost assumes $0.80 per GPU hour. Synthetic cctv copies are shown but left out of the totals.

| Setting | Group | Miscounted | Error | distant | entrance | security-ir | street | synthetic cctv copy | GPU s per video min | $ per video hour |
|---|---|---|---|---|---|---|---|---|---|---|
| yolo11x-640 | detector | 23/71 | 32.4% | 4/40 | 2/14 | 17/17 | – | – | 16.8 | 0.22 |
| everyday | current | 26/89 | 29.2% | 4/40 | 5/32 | 17/17 | – | – | 12.5 | 0.17 |
| yolo11x-640-all | helpers | 27/87 | 31.0% | 5/40 | 1/14 | 15/17 | 6/16 | 6/16 | 230.1 | 3.07 |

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
| meva-g436-cars-20min | entrance | 18 | 23 (off 5) | – | – |
| meva-g474-ir-walkers-20min | security-ir | 17 | 0 (off 17) | 0 (off 17) | 2 (off 15) |
| meva-g340-lot-7min | distant | 2 | 2 (off 0) | 2 (off 0) | 2 (off 0) |
| meva-g424-lot-20min | entrance | 14 | 14 (off 0) | 14 (off 2) | 15 (off 1) |
| meva-g341-transit-10min | distant | 38 | 34 (off 4) | 34 (off 4) | 33 (off 5) |
