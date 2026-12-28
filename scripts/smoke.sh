#!/bin/bash
# يثبّت التطبيق ويفتحه ويتأكد أنه لا يزال يعمل
mkdir -p smoke
adb install -r "$1"
adb logcat -c
adb shell monkey -p com.ibrahimadel.pdfreader -c android.intent.category.LAUNCHER 1
sleep 25
adb exec-out screencap -p > smoke/1.png
adb logcat -d -v time > smoke/full.txt
grep -E "AndroidRuntime|ReactNativeJS|FATAL|SoLoader|libc  |DEBUG  |unknown:" smoke/full.txt | head -200 > smoke/crash.txt
cat smoke/crash.txt | head -120
adb shell pidof com.ibrahimadel.pdfreader || { echo "APP DIED"; exit 1; }
