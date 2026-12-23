#!/bin/bash
# Start Pixelearn: runs the server (if it isn't running yet) and opens it in the browser.
cd "$(dirname "$(readlink -f "$0")")" || exit 1
if ! curl -s -o /dev/null --max-time 1 http://localhost:3000/api/info; then
    nohup python3 server.py > "${XDG_RUNTIME_DIR:-/tmp}/pixelearn-server.log" 2>&1 &
    for _ in 1 2 3 4 5 6 7 8 9 10; do
        curl -s -o /dev/null --max-time 1 http://localhost:3000/api/info && break
        sleep 0.3
    done
fi
xdg-open http://localhost:3000/ >/dev/null 2>&1 &
