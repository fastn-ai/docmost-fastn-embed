"""Render docmost-fastn-demo.mp4: slides + narration, 3.5% zoom, 0.5 s crossfades."""

import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
FAST = "--fast" in sys.argv
FPS = 30
XF = 0.5
MIN = {5: 5.5, 6: 5.0, 7: 7.0, 8: 7.5}

durs = dict(json.load(open(HERE / "audio/durations.json")))
clips = []
for n in sorted(durs):
    L = round(max(3.0, MIN.get(n, 3.0), durs[n] + 0.25 + 0.8), 2)
    clip = HERE / f"clips/{n:02d}.mp4"
    clip.parent.mkdir(exist_ok=True)
    frames = int(L * FPS)
    vf = (
        f"scale=3840:2160,zoompan=z='1+0.035*on/{frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
        f":d={frames}:s=1920x1080:fps={FPS},format=yuv420p"
    )
    af = f"adelay=250|250,apad,atrim=0:{L},aformat=sample_rates=48000:channel_layouts=stereo"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-loop", "1", "-i", str(HERE / f"slides/{n:02d}.png"),
         "-i", str(HERE / f"audio/{n:02d}.aiff"), "-vf", vf, "-af", af, "-t", str(L),
         "-c:v", "libx264", "-preset", "veryfast" if FAST else "medium", "-crf", "18",
         "-c:a", "aac", "-b:a", "192k", str(clip)],
        check=True,
    )
    clips.append((clip, L))
    print("clip", n, L)

inputs, fc = [], []
for c, _ in clips:
    inputs += ["-i", str(c)]
offset, vprev, aprev = 0.0, "[0:v]", "[0:a]"
for i in range(1, len(clips)):
    offset += clips[i - 1][1] - XF
    fc.append(f"{vprev}[{i}:v]xfade=transition=fade:duration={XF}:offset={offset:.2f}[v{i}]")
    fc.append(f"{aprev}[{i}:a]acrossfade=d={XF}[a{i}]")
    vprev, aprev = f"[v{i}]", f"[a{i}]"
fc.append(f"{aprev}loudnorm=I=-16:TP=-1.5:LRA=11[aout]")
out = HERE / "docmost-fastn-demo.mp4"
subprocess.run(
    ["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", ";".join(fc), "-map", vprev, "-map", "[aout]",
     "-c:v", "libx264", "-preset", "veryfast" if FAST else "medium", "-crf", "18", "-pix_fmt", "yuv420p",
     "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)],
    check=True,
)
print(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(out)],
                     capture_output=True, text=True).stdout.strip(), "seconds")
