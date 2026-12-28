#!/bin/bash
# يثبّت التطبيق على أندرويد افتراضي، يفتحه، يفتح الدليل، ويتأكد أنه لا يزال يعمل
P=com.ibrahimadel.pdfreader
mkdir -p smoke
adb install -r "$1"
adb logcat -c
adb shell settings put global hide_error_dialogs 1
adb shell settings put secure show_ime_with_hard_keyboard 0
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1
sleep 25
adb exec-out screencap -p > smoke/1.png
tap() { # يضغط على أول عنصر وصفه أو نصه يطابق $1
  adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull -q /sdcard/u.xml smoke/ui.xml >/dev/null
  xy=$(python3 - "$1" <<'PY'
import re,sys,xml.etree.ElementTree as E
want=sys.argv[1]
for exact in (True,False):
  for n in E.parse('smoke/ui.xml').iter('node'):
    t=(n.get('content-desc') or '',n.get('text') or '')
    if any((x==want) if exact else (want in x) for x in t):
      a=list(map(int,re.findall(r'\d+',n.get('bounds'))));print((a[0]+a[2])//2,(a[1]+a[3])//2);sys.exit()
PY
)
  echo "tap $1 -> ${xy:-MISS}" | tee -a smoke/taps.txt; [ -n "$xy" ] && adb shell input tap $xy
}
[ -f scripts/smoke-steps.sh ] && . scripts/smoke-steps.sh
adb logcat -d -v time > smoke/full.txt
grep -E "Could not instantiate|FATAL EXCEPTION|Fatal signal|ReactNativeJS|AndroidRuntime.*(Exception|at )|F/DEBUG" smoke/full.txt | head -150 > smoke/crash.txt
cat smoke/crash.txt | head -100
if grep -qE "FATAL EXCEPTION|Fatal signal" smoke/crash.txt && grep -q "$P" smoke/crash.txt; then echo "CRASHED"; exit 1; fi
adb shell pidof $P || { echo "APP DIED"; exit 1; }
