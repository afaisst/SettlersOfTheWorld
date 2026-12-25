#!/bin/sh
# Double-click to start the game (Mac, Linux): on this computer, and for the others on the same WiFi.
cd "$(dirname "$0")" || exit 1
if command -v caffeinate >/dev/null 2>&1; then exec caffeinate -i perl multiplayer/host.pl "$@"; fi   # keeps the Mac awake meanwhile
exec perl multiplayer/host.pl "$@"
