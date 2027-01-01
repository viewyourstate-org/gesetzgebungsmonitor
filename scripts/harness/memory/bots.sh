#!/bin/bash
# The heap while bots read the site through and the sources are slow or silent (27.12.2026), under production's limit.
# The live site had stopped at its heap limit once more that night, hours after the fix visitors.sh had proven; this
# stops the same revision with the same message. Every page then waits, the bots ask on, and what counts is how much a
# waiting page holds. visitors.sh asks for lists alone, twenty at a time, and never shows it.
# No request leaves the machine: what the cache dir lacks is answered as a 404 („NOT IN THE CACHE").
# Compare two revisions on the same machine; the figures of one run alone say little.
# `back` (01.01.2027): the sources are silent for 22 s and then answer, as before the crash of 31.12.2026, 21:50. All pages
# that waited go on in one moment, and a copy each of what they read next fills the heap in a second: ask at 5 and at 10
# per second, and with the server's own Node (NODE=<its binary>).
# usage: bots.sh <worktree with a build> <outdir> <harness cache dir> [<per second>, default 10] [slow|silent|back, default slow]
WT="$1"; T="$2"; CACHE="$3"; RATE="${4:-10}"; SOURCES="${5:-slow}"; PORT="${PORT:-3131}"; NODE="${NODE:-node}"
HERE="$(cd "$(dirname "$0")" && pwd)"
case "$SOURCES" in slow) SET='lag=6000' ;; silent|back) SET='down=1' ;; *) SET='' ;; esac
[ -n "$SET" ] && [ -d "$CACHE" ] || { echo "usage: bots.sh <worktree> <outdir> <cache> [per second] [slow|silent|back]"; exit 2; }
mkdir -p "$T/state"; cd "$WT" || exit 2
BM_STATE_DIR="$T/state" OFFLINE=1 HARNESS_CACHE="$CACHE" PORT=$PORT "$NODE" --max-old-space-size=384 --trace-gc "$HERE/serve-plain.mjs" > "$T/server.log" 2>&1 &
SP=$!
trap 'kill $SP 2>/dev/null' EXIT
alive() { kill -0 $SP 2>/dev/null; }
until curl -s -o /dev/null "http://127.0.0.1:$PORT/ueber"; do alive || { echo "the server did not start"; exit 1; }; sleep 0.5; done

python3 "$HERE/bots.py" addresses $PORT > "$T/addresses.txt" || { echo "the cache dir does not hold the lists"; exit 1; }
echo "sources answer, 8 per second:"
python3 "$HERE/bots.py" flow $PORT 8 30 0 < "$T/addresses.txt"
# Seven hours on, every list has expired, the station maps among them (six hours).
curl -s "http://127.0.0.1:$((PORT + 1000))/?age=7&$SET" > /dev/null
echo "7 h later, sources $SOURCES, $RATE per second:"
[ "$SOURCES" = back ] && (sleep 22; curl -s "http://127.0.0.1:$((PORT + 1000))/?down=0&lag=300" > /dev/null) &
python3 "$HERE/bots.py" flow $PORT "$RATE" 30 240 < "$T/addresses.txt"
python3 "$HERE/gc.py" "$T/server.log"
# Of the hosts alone: the log has the addresses. Many of one host, and the run did not show what its pages hold.
grep '^NOT IN THE CACHE' "$T/server.log" | cut -d' ' -f1-5 | sort | uniq -c
if alive; then echo "server alive at the end"; else echo "SERVER DIED"; exit 1; fi
