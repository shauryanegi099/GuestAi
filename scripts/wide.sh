#!/bin/zsh
# The long random test, in four parts side by side: scripts/wide.sh <first seed> <seconds> [test name]. Shows the first fault of each part.
cd "$(dirname "$0")/.."
for p in 0 1 2 3; do (PART=$p/4/${1:-1000}/${2:-60} npx vitest run --project rules test/core/wide.test.ts -t "${3:-many small}" 2>&1 | grep -vE "^\s*$" | cut -c1-1100 | grep -E "Error|seed|played|Tests|^\[|after|does not|^[+-] " | head -8) & done; wait
