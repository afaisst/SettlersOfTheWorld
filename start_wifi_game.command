#!/bin/sh
# Double-click to host a game for the other computers on the same WiFi (Mac, Linux).
cd "$(dirname "$0")" || exit 1
if command -v caffeinate >/dev/null 2>&1; then exec caffeinate -i perl multiplayer/host.pl "$@"; fi   # keeps the Mac awake meanwhile
exec perl multiplayer/host.pl "$@"
