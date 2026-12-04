#!/usr/bin/env bash
# All target lifecycle scripts run in an offline, non-privileged container.
set -euo pipefail
target="$(realpath "$1")"; shift
image="${EVA_NODE_IMAGE:-node:24-bookworm}"
docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges --pids-limit 512 --memory 5g \
  --user "$(id -u):$(id -g)" -e HOME=/tmp -e CI=true -e npm_config_offline=true \
  -v "$target:/work:rw" -w /work "$image" "$@"
