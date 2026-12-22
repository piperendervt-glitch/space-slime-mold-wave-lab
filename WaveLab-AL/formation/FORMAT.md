# Formation replay format

[results.json](results.json) contains `stages`. Every stage stores its numeric `id` (11–25), `code` (SW11–15, SW16A–J), Japanese `name`, `description`, `criterion`, `metric`, `unit` and three `cases` in order of `mode` (off, passive, active). Cases have `passed`, `reason`, `stats` and sampled `frames`. Cases from SW16A onward also have `orbitOK` and `groupOK`.

| Frame field | Meaning |
|---|---|
| t | Elapsed seconds, strictly increasing. Intervals can vary at failures. |
| p | Coordinates of 12 bodies in metres. The simulated plane is Z = 0. |
| alive | One Boolean per body. A disabled member continues to move. |
| links | Pairs of zero-based indices with a mutual link, smaller index first. |
| signals | Normalized optical commands for each body. In space this is the larger of the absolute radial and tangential fractions. |
| value, note | Metric in the stage unit and short annotation. |
| slots, target | Free-space formation targets, including a vacancy in SW12. |
| radial, along | SW16 centroid relative to the target in rotating axes, km. In these stages p is relative to the centroid of all twelve bodies. |
| phase | Target orbital angle in radians. |
| spread | Maximum distance of any member from the centroid in metres. |
| coherent | At least six operational members within 50 m of one of them. |
| guide | SW16G–I only. Zero-based index of the operating phase observer or −1. |

[build.py](build.py) embeds the data in [viewer.in](viewer.in). The global `formation` API provides `select(id, caseIndex)`, `seek(fraction)`, `play(boolean)`, `camera(yaw, tilt, zoom)`, `view('local' | 'offset' | 'orbit')` and `state()`. [qa.py](qa.py) checks each mode and [film.py](film.py) uses the same API.
