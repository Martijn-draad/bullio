#!/bin/sh
# All situations of detect.mjs, four processes side by side. Usage: detect-all.sh [boards] [seed] [detector file]
cd "$(dirname "$0")/.." || exit 1
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
n=0
for p in "normal,angle 35-50,angle 50-62,from below,tilted phone" "warm light,cold light,faded rings,dark,side light" "glare,red surround,green surround,far away,close by" "darts in board,clutter,thick wires,all at once"; do
  n=$((n+1)); ONLY="$p" node test/detect.mjs "${1:-8}" "${2:-1}" $3 > "$T/$n" 2>&1 &
done
wait; cat "$T"/* | grep -v TOTAL; cat "$T"/* | awk '/TOTAL/{split($2,a,"/");x+=a[1];y+=a[2]}END{print "TOTAL " x "/" y}'
