S=0; shot() { S=$((S+1)); adb exec-out screencap -p > smoke/$S-$1.png; }
back() { adb shell input keyevent 4; sleep "${1:-2}"; }
tap "الإعدادات"; sleep 3; shot settings; tap "عمل نسخة احتياطية"; sleep 9; shot backup; back 3
adb shell "run-as com.ibrahimadel.pdfreader ls -la cache" ; tap "صوت القراءة وسرعتها"; sleep 3; tap "English"; sleep 2; shot voices-en; back
tap "المكتبة"; sleep 2; tap "دليل القارئ"; sleep 12; tap "طريقة العرض"; sleep 2; tap "داكن"; sleep 1; tap "ليلي"; sleep 3; back 3; tap "قراءة بالصوت"; sleep 6; shot dark
