#!/usr/bin/env bash
# Common verification gate (tasks/todo.md). Fails on the first failing step.
set -euo pipefail
npm test
npm run typecheck
npm run lint
npm run build
