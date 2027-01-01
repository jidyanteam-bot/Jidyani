#!/usr/bin/env bash
# Runs the tests inside the phone. Uses the debug build, which is removed afterwards.
set -euo pipefail
cd "$(dirname "$0")/.."; OUT=$1; PKG=com.ccsd.stock.v3; mkdir -p "$OUT"
adb shell settings put global hide_error_dialogs 1; adb install -r -t app/build/outputs/apk/debug/app-debug.apk; adb install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb logcat -c; adb logcat -G 8M
run() { adb shell am instrument -w "$@" $PKG.test/androidx.test.runner.AndroidJUnitRunner; }
run | tee "$OUT/native.txt"; adb logcat -d -s CCSD-TEST | tee -a "$OUT/native.txt"
grep -q '^OK (' "$OUT/native.txt" || { adb logcat -d > "$OUT/native.log"; exit 1; }
run -e hub 1 -e class com.ccsd.stock.OnDeviceTest#hub > "$OUT/hub-phone.txt" & H=$!
for _ in $(seq 30); do LINK=$(adb logcat -d -s CCSD-TEST | sed -n 's/.*LINK //p' | tail -1); [ -n "$LINK" ] && break; sleep 1; done
adb forward tcp:47801 "tcp:$(echo "$LINK" | sed -E 's/.*"port":([0-9]+).*/\1/')"
node test/hub-client.js "$LINK"; wait $H; cat "$OUT/hub-phone.txt"; grep -q '^OK (' "$OUT/hub-phone.txt"
# "without internet" must be true: nothing of Google's statistics sender may be in the app or have run
! adb shell dumpsys package $PKG | grep -i datatransport || { echo 'the statistics sender is still in the app'; exit 1; }
# "backend 'cct' is not registered" is the proof that it cannot send, so only other lines are a failure
! adb logcat -d | grep -E 'TransportRuntime|CctTransportBackend' | grep -v "backend 'cct' is not registered" || { echo 'the statistics sender ran'; exit 1; }
adb uninstall $PKG.test; adb uninstall $PKG
echo "✓ on the phone: speech, paper, barcode, hub, no statistics"
