# Space Slime Mold | Steering with Sunlight

The 123-second film is an English introduction to the Phase 097 lunar-orbit simulation. The English SRT is a separate caption track. The master uses H.264 video at 1920 × 1080, 30 fps, and stereo AAC at 48 kHz.

## What is measured in the simulation

In separate tests, a ten-gram sail starts 2 km ahead of or behind a reference point moving along a circular orbit 100 km above the Moon. The spacecraft and the reference point start on the same geometric orbit. The test concerns **timing along the orbit**. It does not establish recovery from an arbitrary three-dimensional displacement.

The controller receives three kinds of timestamps. They mark entrance into shadow, exit from shadow and passage of the Moon's center across the anti-solar axis. A synchronized onboard clock and a hand-set nonlinear function with one stored previous estimate determine how to split light between two banks of thermal hinges. The initial split in the tuned run and the fixed comparison is 52% and 48%. A 92% and 8% example is taken from the initially trailing run in orbit four. The controller updates on exit from shadow.

Both tuned trials stay within 1 km of the moving reference point by orbit 24 and through orbit 80. The worst position errors in orbits 71–80 are 72.137 m and 77.534 m. The maximum speed difference across the same two windows is 43.335 mm/s. When extended to 160 orbits, the final ten orbits give 55.947 and 54.606 mm/s against a 50 mm/s limit. Parameters were adjusted using the two test offsets. The study does not validate a manufactured optical neuron, clock, sail material or attitude-control system.

## Interpretation of the visuals

The three-dimensional camera, body construction, mirror finishes, rays, enlarged sail and orbital spacing are illustrative. The integration is planar and assumes a Sun-facing sail, an ideal onboard clock, a point-mass Moon, a cylindrical eclipse and a constant Sun direction. It omits surface relief, out-of-plane motion, attitude dynamics, Earth tides and the cost of sensing and optical routing. Time is compressed at a variable rate. The graph plots data from the thermal and orbital model. Full-resolution extrema use every integration step, independent of the graph sampling.

## Reproduction on the project PC

Run these commands from the film directory in PowerShell. The renderer uses PyOpenGL, GLFW, Pillow, NumPy, OpenCV, FFmpeg and an NVIDIA encoder. The sound mix uses SciPy and SoundFile. The local production directory under verify-sun097/orbit-film-en contains the generated instrumental WAV, the individual English WAVs, and word timings. These inputs are required to repeat the original edit.

```powershell
node trace.cjs
python movie.py
python mix.py
python finish.py
python verify.py
```

The generator verifies the results against Phase097-results.csv. The lunar map comes from the project's WaveLab-Flight/assets/moon.jpg, credited to the Three.js examples in the root project. See WaveLab-Flight/LICENSE-Three.txt. English speech uses the local Kokoro af_heart voice. The instrumental underscore was generated for this short.
