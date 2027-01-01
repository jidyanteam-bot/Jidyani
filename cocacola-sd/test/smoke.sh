#!/usr/bin/env bash
# Installs the APK on a device or emulator, creates an account, types a value, restarts the app and checks it is still there.
set -euo pipefail
APK=$1; OUT=$2; PKG=com.ccsd.stock.v3; mkdir -p "$OUT"
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
ui() { adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || true; adb shell cat /sdcard/ui.xml 2>/dev/null || true; }
# centre of the Nth element whose line matches a pattern
at() { ui | tr '>' '\n' | grep -E "$1" | sed -n "${2:-1}p" | sed -E 's/.*bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]".*/\1 \2 \3 \4/' | awk 'NF==4{print int(($1+$3)/2), int(($2+$4)/2)}' || true; }
# closes the message that the emulator's own home screen hangs; the same message about this app stays and fails the test
calm() { ui | grep -q 'text="[^"]*Launcher isn' || return 0; local c; c=$(at 'text="Close app"'); [ -z "$c" ] || adb shell input tap $c; }
tap() { local p=""; for _ in $(seq 20); do p=$(at "$1" "${2:-1}"); [ -n "$p" ] && break; calm; sleep 1; done; [ -n "$p" ] || { shot fail; ui > "$OUT/fail.xml"; echo "not found: $1"; exit 1; }; adb shell input tap $p; sleep 1; }
say() { adb shell input text "$1"; sleep 0.5; }

adb shell settings put global hide_error_dialogs 1   # the emulator's own launcher sometimes hangs and covers the screen
adb install -r "$APK"
adb logcat -c
adb shell am start -W -n $PKG/com.ccsd.stock.MainActivity
tap 'class="android.widget.EditText"' 1; shot 1-start; say samer
for n in $(seq 2 "$(ui | tr '>' '\n' | grep -c 'class="android.widget.EditText"')"); do
  if ui | tr '>' '\n' | grep 'class="android.widget.EditText"' | sed -n "${n}p" | grep -q 'password="true"'; then tap 'class="android.widget.EditText"' "$n"; say pass1234; fi
done
shot 2-form
adb shell input keyevent 66; sleep 4; shot 3-home
tap '(text|content-desc)="(إدخال|Enter|الإدخال|Entry)[^"]*"[^<]*class="android.widget.Button"|class="android.widget.Button"[^<]*(text|content-desc)="(إدخال|الإدخال)'
sleep 2; tap 'class="android.widget.EditText"' 2; say 4321; shot 4-entry
adb shell input keyevent 3; sleep 2                      # Home: the app must save on its own
adb shell am force-stop $PKG; adb shell am start -W -n $PKG/com.ccsd.stock.MainActivity; sleep 5
ok=; for _ in $(seq 20); do ui > "$OUT/restart.xml"; if grep -q '4,\?321' "$OUT/restart.xml"; then ok=1; break; fi; sleep 1; done
shot 5-restart
[ -n "$ok" ] || { echo 'the typed value was lost'; exit 1; }
echo "✓ offline: account, typing, restart"

# direct link: join a PC on the network, receive its value, send one back
node "$(dirname "$0")/hub.js" > "$OUT/hub.log" 2>&1 & HUB=$!; trap 'kill $HUB 2>/dev/null || true' EXIT
for _ in $(seq 20); do grep -q '^CODE ' "$OUT/hub.log" && break; sleep 0.5; done
CODE=$(sed -n 's/^CODE //p' "$OUT/hub.log")
adb shell pm clear $PKG; adb shell am start -W -n $PKG/com.ccsd.stock.MainActivity
tap 'text="(ربط بجهاز آخر أو بالسيرفر|Link to another device or the server)"'
tap 'class="android.widget.EditText"' 1; for ((i = 0; i < ${#CODE}; i += 30)); do say "'${CODE:i:30}'"; sleep 1; done   # a long text typed at once loses its end
ok=; for _ in $(seq 15); do ui | grep -qF "$CODE" && { ok=1; break; }; sleep 1; done
[ -n "$ok" ] || { shot fail; echo "the code was not typed completely"; exit 1; }
adb shell input keyevent 4; sleep 1; shot 6-link
tap 'text="(ربط الجهاز|Connect device)"'; sleep 2
tap 'class="android.widget.EditText"' 1; say boss; tap 'class="android.widget.EditText"' 2; say pass1234; adb shell input keyevent 66
ok=; for _ in $(seq 25); do ui > "$OUT/link.xml"; if grep -q '5,\?005' "$OUT/link.xml"; then ok=1; break; fi; sleep 1; done; shot 7-linked
[ -n "$ok" ] || { echo "the PC's value did not arrive"; exit 1; }
tap 'text="(إدخال|الإدخال|Enter|Entry)"'
sleep 2; tap 'class="android.widget.EditText"' 3; say 4444
for _ in $(seq 15); do grep -q 'GOT 4444' "$OUT/hub.log" && break; sleep 1; done; shot 8-sent
grep -q 'GOT 4444' "$OUT/hub.log" || { echo "the phone's value did not reach the PC"; exit 1; }
echo "✓ direct link: both directions"
! adb logcat -d | grep -E "FATAL EXCEPTION|Uncaught|ANR in com\.ccsd" || { echo 'errors in the log'; exit 1; }
echo "android smoke test passed"
