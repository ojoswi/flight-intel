#!/bin/sh
# Serves the ready-made Flight Intel build at http://localhost:8765/index.html (Node.js only, no Python).
cd "$(dirname "$0")"
echo "Starting Flight Intel at http://localhost:8765/index.html  (preview: add ?demo)"
npx --yes http-server dist -p 8765 -c-1 --cors
