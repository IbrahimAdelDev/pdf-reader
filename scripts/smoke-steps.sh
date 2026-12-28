tap "دليل القارئ"; sleep 8; adb exec-out screencap -p > smoke/2.png
tap "بحث"; sleep 3; adb exec-out screencap -p > smoke/3.png
adb shell input keyevent 4; sleep 1; adb shell input keyevent 4; sleep 2
tap "الصفحات والفهرس"; sleep 4; adb exec-out screencap -p > smoke/4.png
adb shell input keyevent 4; sleep 2
adb shell input keyevent 4; sleep 3; tap "الإعدادات"; sleep 2; adb exec-out screencap -p > smoke/5.png
