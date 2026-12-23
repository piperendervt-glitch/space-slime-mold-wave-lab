# Space Slime Mold | The Feedback Test

This English film presents a **planar simulation of a photothermal solar sail** in a circular lunar reference orbit at 100 km altitude. It asks whether new light measurements are useful after a change in velocity. The system is a research concept for physical artificial life. A real optical controller, a self-sustaining organism and a three-axis flight system remain future work.

The H.264 master runs 5 min 34.57 s at 1920 × 1080 and 30 fps. It has an English stereo AAC track, 14 chapters and a separate English SRT. The earlier short is unchanged.

## Where to look

| Time | What to watch |
| --- | --- |
| 00:24 | Two starts on the same orbit, 2 km ahead of or behind a moving point |
| 00:49 | What the controller can observe |
| 01:33 | How the light split affects hinge heating and mirror tilt |
| 02:07 | Two scoring rules, then the original tuning cases |
| 02:42 | Freeze, replay and live control from a shared state |
| 03:26 | The unannounced velocity change |
| 03:47 | Timing accuracy at the first shadow exit |
| 04:00 | The view moving with the target |
| 04:13 | Largest gap across orbits 71–80 |
| 04:41 | Rewinding the speed plot from the finish |
| 04:54 | Twelve signed disturbance cases |
| 05:07 | An undisturbed 160-orbit extension |

## What the model uses

The existing Phase 097 dynamics couple heating, bilayer hinge bending, reflected light and planar lunar motion. The ten-gram model has a 51.2 mm square body with 64 mirrors and an absorbing web fraction of 0.5%. It assumes a Sun-facing attitude, a constant Sun direction, a cylindrical eclipse, a point-mass Moon, ideal light sensors and a synchronized internal clock. No real-time tracking data, target distance, starting offset, impulse magnitude or impulse time reach the controller.

Shadow entrance and exit timestamps provide a midpoint. When available, a solar alignment timestamp supplies another observation. The onboard estimator combines them to estimate a mean along-track offset e in metres. At each shadow exit, a single nonlinear unit uses e and the change Δe since the last update. The manually chosen rule is A = 52 − 40 tanh((0.026 e + 0.36 Δe) / 5) percent. B receives the remainder of the routed hinge power. The launch value is 52% for A. The first updates in the two runs are approximately 12% and 92%. These settings were tuned on the two undisturbed starting offsets. No new fitting occurred during the disturbance study.

## Comparison

The injected disturbance is scheduled by the experimenter after exactly 40 orbits. The sail receives no notification. Positive Δv is a boost along the instantaneous local prograde tangent. Negative Δv is a brake. This is an instantaneous velocity change with no jump in position or hinge temperature.

| CSV mode | Behavior |
| --- | --- |
| live | Update from the newly observed times at every shadow exit. |
| replay | Apply the next A percentage recorded in the undisturbed trial for the same start at each actual shadow exit. The update trigger is still sensed. |
| held | Follow live control for 40 orbits, then freeze the current split. This is “Frozen” in the three-copy scene. |
| fixed | Use 52/48 from launch, as in the original baseline. |
| swapped | Apply the undisturbed command log for the opposite initial offset. |

The CSV has 48 rows. Each initial offset has seven signed velocities including zero for live, replay and fixed, two held runs (zero and +1 mm/s), and one swapped run (zero). The three-copy demonstration uses live, replay and held. Those three share the initial trajectory, state immediately after the impulse and observations up to the first new decision. With zero impulse, the live and replay records match exactly.

For the +2 km start and +1 mm/s impulse, the first exit from shadow occurs 82.13 minutes after the impulse and 6.35 milliseconds later than in the original flight. The latter is a comparison performed during analysis. The controller never receives the difference from the original flight. A changes from 86.47% to 87.75% under live control. Replay selects 84.53%. The model interpolates the crossing within the integration step. This resolution is a property of the numerical model. Real timing accuracy is unknown.

## Scoring the +1 mm/s impulse

Both limits apply throughout the last ten orbits, from 70 completed orbits through 80. The position error is Euclidean distance to the moving reference point. Relative speed is the magnitude of the difference between the two inertial velocity vectors. Each maximum is calculated separately on the full integration grid.

| Start | Mode | Peak gap (m) | Peak relative speed (mm/s) | At finish (mm/s) |
| --- | --- | ---: | ---: | ---: |
| Ahead | Frozen | 1,383.30 | 1,190.83 | 1,150.25 |
| Ahead | Replay | 919.81 | 788.60 | 788.60 |
| Ahead | Live | 105.41 | 64.72 | 49.55 |
| Behind | Frozen | 2,299.07 | 2,015.23 | 2,015.23 |
| Behind | Replay | 922.36 | 792.23 | 792.23 |
| Behind | Live | 89.31 | 52.91 | 43.10 |

All six cases fail at least one rule. The live controller keeps the position error within 1 km in both scoring windows. Both peak speeds exceed 50 mm/s even though the final values are below 50 mm/s. A smaller error than replay supports a contribution from updated observations within this model. Recovery from arbitrary disturbances, long-term stability and performance with hardware are open questions.

Among the 12 nonzero live cases, the two offsets and both signs give four cases per magnitude. The numbers passing both checks are 4/4 at 0.1 mm/s, 2/4 at 1 mm/s (both braking cases), and 0/4 at 10 mm/s. These are deterministic scenario counts at one injection phase. No statistical success probability is implied. The undisturbed 160-orbit extension is drawn from the earlier study in the parent film directory and is separate from the 48 new trials.

## Reading the images

The 3D camera, body construction, distribution of light, thermal glow, size of the sail and orbital spacing are illustrative. All three clones occupy separate display lanes. The moving-target view uses the signed along-track component at each integer orbit with interpolation for playback. The next chart shows full position error using roughly 48 samples per orbit. A final snapshot, a signed component and the maximum of a distance over ten orbits can have different values. The simulation excludes attitude dynamics, out-of-plane disturbances, Earth tides, terrain, real sensor errors and power requirements for the clock and controller.

## Reproduction on the project PC

Run these commands in this directory. The first two require Node.js and the project sources only. The test suite includes 20 comparisons using a step of at most one second versus the original two seconds. All 20 pass/fail decisions agree. The live +1 mm/s peak gaps differ by less than 2 mm. This check addresses time-step sensitivity in the given equations.

```powershell
node disturbance.cjs
node --test disturbance.test.cjs
```

The optional film rebuild uses the existing parent renderer and texture, the parent trace, local English voice recordings with word times, and the original instrumental score. These production inputs are in the project's verify-sun097/orbit-film-en directory and its v2 subdirectory. They are excluded from Git. Python uses NumPy, SciPy, SoundFile, Pillow, OpenCV, PyOpenGL and GLFW. FFmpeg uses NVENC for the two temporary reels, then libx264 for the chaptered master.

```powershell
python cut.py
python master.py
python soundtrack.py
python publish_local.py
python audit.py
```

The output stays on the project PC. The render uses the Moon texture from the Three.js examples already in the project. The narration is synthetic. No video or audio is uploaded by these commands.
