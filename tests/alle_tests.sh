#!/usr/bin/env bash
# Alle Laufzeittests des Energie-Atlas; Exitcode != 0, sobald einer fehlschlägt (für CI).
#   ./alle_tests.sh <energie-atlas.js> [energie-atlas-kaltwasser.js]
# Braucht node und jsdom (npm install jsdom). range_test.js ist ein Ausgabeskript ohne
# Prüfungen und läuft hier nicht mit.
set -u
BUNDLE=${1:?Pfad zu energie-atlas.js fehlt}
KW=${2:-}
cd "$(dirname "$0")"
fehler=0
lauf() { echo "== $*"; node "$@" || { echo "!! fehlgeschlagen: $1 (Exitcode $?)"; fehler=1; }; }
lauf card_test.js "$BUNDLE"
lauf card_test2.js "$BUNDLE"
lauf card_test3.js "$BUNDLE"
lauf card_test4.js "$BUNDLE"
lauf card_test5.js "$BUNDLE"
lauf card_test6.js "$BUNDLE"
lauf card_test7.js "$BUNDLE"
lauf card_test8.js "$BUNDLE"
lauf card_test9.js "$BUNDLE"
lauf card_test10.js "$BUNDLE"
lauf card_test11.js "$BUNDLE"
lauf card_test12.js "$BUNDLE"
lauf card_test13.js "$BUNDLE"
lauf card_test14.js "$BUNDLE"
lauf card_test15.js "$BUNDLE"
lauf card_test16.js "$BUNDLE"
lauf card_test17.js "$BUNDLE"
lauf card_test18.js "$BUNDLE"
lauf card_test19.js "$BUNDLE"
lauf card_test20.js "$BUNDLE"
lauf card_test21.js "$BUNDLE"
lauf vertrag.cjs "$BUNDLE"
lauf smoke_test.js "$BUNDLE"
if [ -n "$KW" ]; then lauf kw_test.js "$BUNDLE" "$KW"; else echo "== kw_test.js übersprungen (kein Kaltwasser-Paket angegeben)"; fi
exit $fehler
