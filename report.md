GPU cost assumes $0.80 per GPU hour. Synthetic cctv copies are shown but left out of the totals.

| Setting | Group | Miscounted | Error | entrance | security-ir | street | synthetic cctv copy | GPU s per video min | $ per video hour |
|---|---|---|---|---|---|---|---|---|---|
| yolo11x-640 | detector | 2/64 | 3.1% | 0/36 | 0/12 | 2/16 | 8/16 | 17.2 | 0.23 |
| yolo26x-640 | detector | 3/64 | 4.7% | 0/36 | 0/12 | 3/16 | 7/16 | 17.1 | 0.23 |
| everyday-fps5 | tracking | 4/64 | 6.3% | 0/36 | 0/12 | 4/16 | 10/16 | 6.6 | 0.09 |
| everyday-conf15 | tracking | 4/64 | 6.3% | 1/36 | 0/12 | 3/16 | 4/16 | 12.7 | 0.17 |
| everyday-buffer60 | tracking | 4/64 | 6.3% | 1/36 | 0/12 | 3/16 | 5/16 | 12.8 | 0.17 |
| everyday | current | 4/64 | 6.3% | 1/36 | 0/12 | 3/16 | 4/16 | 13.0 | 0.17 |
| yolo26l-640 | detector | 4/64 | 6.3% | 1/36 | 0/12 | 3/16 | 4/16 | 17.0 | 0.23 |
| yolo11l-640 | detector | 4/64 | 6.3% | 2/36 | 0/12 | 2/16 | 5/16 | 17.7 | 0.24 |
| everyday-fps15 | tracking | 4/64 | 6.3% | 1/36 | 0/12 | 3/16 | 4/16 | 19.0 | 0.25 |
| everyday-fps30 | tracking | 4/64 | 6.3% | 0/36 | 0/12 | 4/16 | 4/16 | 37.2 | 0.50 |
| yolo26m-640 | detector | 5/64 | 7.8% | 1/36 | 0/12 | 4/16 | 4/16 | 12.8 | 0.17 |
| yolo26x-960-fps15 | tracking | 5/64 | 7.8% | 1/36 | 0/12 | 4/16 | 5/16 | 28.5 | 0.38 |
| yolo11x-1280 | input size | 5/64 | 7.8% | 1/36 | 0/12 | 4/16 | 5/16 | 28.7 | 0.38 |
| everyday-botsort | tracking | 6/64 | 9.4% | 1/36 | 0/12 | 5/16 | 5/16 | 18.7 | 0.25 |
| yolo26x-960-conf15 | tracking | 6/64 | 9.4% | 2/36 | 0/12 | 4/16 | 5/16 | 19.0 | 0.25 |
| yolo26x-960 | input size | 6/64 | 9.4% | 2/36 | 0/12 | 4/16 | 5/16 | 19.0 | 0.25 |
| yolo26x-960-buffer60 | tracking | 6/64 | 9.4% | 2/36 | 0/12 | 4/16 | 6/16 | 19.3 | 0.26 |
| yolo11x-960 | input size | 6/64 | 9.4% | 1/36 | 0/12 | 5/16 | 6/16 | 19.6 | 0.26 |
| yolo26x-960-botsort | tracking | 6/64 | 9.4% | 2/36 | 0/12 | 4/16 | 4/16 | 24.9 | 0.33 |
| yolo26x-1280 | input size | 6/64 | 9.4% | 1/36 | 2/12 | 3/16 | 7/16 | 28.8 | 0.38 |
| yolo26x-960-fps5 | tracking | 8/64 | 12.5% | 4/36 | 0/12 | 4/16 | 12/16 | 9.7 | 0.13 |
| open | current | 8/64 | 12.5% | 1/36 | 0/12 | 7/16 | 6/16 | 20.4 | 0.27 |
| yolo26x-960-fps30 | tracking | 8/64 | 12.5% | 1/36 | 0/12 | 7/16 | 5/16 | 56.8 | 0.76 |
| everyday-high | current | 9/64 | 14.1% | 0/36 | 3/12 | 6/16 | 6/16 | 42.9 | 0.57 |
| rtdetr-x-960 | input size | 13/64 | 20.3% | 8/36 | 0/12 | 5/16 | 4/16 | 33.5 | 0.45 |
| rtdetr-x-640 | detector | 16/64 | 25.0% | 9/36 | 0/12 | 7/16 | 5/16 | 24.8 | 0.33 |
| rtdetr-l-640 | detector | 18/64 | 28.1% | 11/36 | 0/12 | 7/16 | 2/16 | 21.6 | 0.29 |

| Clip | Type | Truth | everyday | yolo11x-640 | yolo26x-640 | everyday-fps5 | everyday-conf15 | everyday-buffer60 |
|---|---|---|---|---|---|---|---|---|
| suburban-bus | street | 1 | 1 (off 0) | 1 (off 0) | 1 (off 0) | 1 (off 0) | 1 (off 0) | 1 (off 0) |
| suburban-bus--cctv | synthetic cctv copy | 1 | 0 (off 1) | 0 (off 1) | 0 (off 1) | 0 (off 1) | 0 (off 1) | 0 (off 1) |
| mk-4272-traffic-light | street | 5 | 5 (off 0) | 5 (off 0) | 5 (off 0) | 3 (off 2) | 5 (off 0) | 5 (off 0) |
| mk-4272-traffic-light--cctv | synthetic cctv copy | 5 | 2 (off 3) | 1 (off 4) | 2 (off 3) | 1 (off 4) | 2 (off 3) | 2 (off 3) |
| mk-4169-building-walkers | street | 9 | 12 (off 3) | 11 (off 2) | 12 (off 3) | 7 (off 2) | 12 (off 3) | 12 (off 3) |
| mk-4169-building-walkers--cctv | synthetic cctv copy | 9 | 9 (off 0) | 6 (off 3) | 6 (off 3) | 4 (off 5) | 9 (off 0) | 10 (off 1) |
| px-36149368-chongqing-street | street | 1 | 1 (off 0) | 1 (off 0) | 1 (off 0) | 1 (off 0) | 1 (off 0) | 1 (off 0) |
| px-36149368-chongqing-street--cctv | synthetic cctv copy | 1 | 1 (off 0) | 1 (off 0) | 1 (off 0) | 1 (off 0) | 1 (off 0) | 1 (off 0) |
| meva-g436-cars-20min | entrance | 18 | 18 (off 0) | 18 (off 0) | 18 (off 0) | 18 (off 0) | 18 (off 0) | 18 (off 0) |
| meva-g436-may18-1035 | entrance | 12 | 12 (off 0) | 12 (off 0) | 12 (off 0) | 12 (off 0) | 12 (off 0) | 12 (off 0) |
| meva-g436-may18-1110 | entrance | 6 | 7 (off 1) | 6 (off 0) | 6 (off 0) | 6 (off 0) | 7 (off 1) | 7 (off 1) |
| meva-g475-ir-10min | security-ir | 12 | 12 (off 0) | 12 (off 0) | 12 (off 0) | 12 (off 0) | 12 (off 0) | 12 (off 0) |
