#!/usr/bin/env bash
# Re-encode a welcome background clip for smooth phone playback:
# 540x960 (9:16), H.264 Main, yuv420p, ~1.3 Mbps, 24 fps, a keyframe every second,
# no audio, moov atom up front (faststart). Also writes a matching poster from frame 0.
#   usage: scripts/encode-welcome-clip.sh <input video> <name>   (e.g. ... denver-raw.mov denver)
set -euo pipefail
in="$1"; name="$2"; out="$(dirname "$0")/../assets/welcome"
ffmpeg -y -loglevel error -i "$in" \
  -vf "scale=540:960:force_original_aspect_ratio=increase:flags=lanczos,crop=540:960,fps=24" \
  -c:v libx264 -profile:v main -level 3.1 -pix_fmt yuv420p -preset slow \
  -b:v 1300k -maxrate 1600k -bufsize 2600k -g 24 -keyint_min 24 -sc_threshold 0 \
  -an -movflags +faststart "$out/$name.mp4"
ffmpeg -y -loglevel error -i "$out/$name.mp4" -frames:v 1 -q:v 3 "$out/poster-$name.jpg"
echo "wrote $out/$name.mp4 and $out/poster-$name.jpg"
