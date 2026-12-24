#!/bin/sh
# Accuracy over many rendered darts, eight processes side by side. Usage: accuracy-all.sh [easy|real] [visits per process] [first seed] [vision file]
cd "$(dirname "$0")/.." || exit 1
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
for n in 0 1 2 3 4 5 6 7; do node test/accuracy.mjs "${2:-12}" $((${3:-1}+n)) "${1:-real}" $4 > "$T/$n" & done; wait
node -e 'const r=process.argv.slice(1).map(f=>JSON.parse(require("fs").readFileSync(f)));const s=k=>r.reduce((t,x)=>t+x[k],0),p=(a,b)=>`${a}/${b} (${(100*a/b).toFixed(1)}%)`;
console.log(r.flatMap(x=>x.miss).join("\n"));console.log(`right ${p(s("right"),s("total"))}  sure ones right ${p(s("highRight"),s("high"))}  not seen ${s("none")}  extra ${s("extra")}  off >5 mm ${s("far")}  board not found ${s("lost")}  median ${(s("median")/r.length).toFixed(2)} mm  ${(s("ms")/r.length).toFixed(1)} ms`)' "$T"/*
