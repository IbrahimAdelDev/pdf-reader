# يمر على أهم المميزات ويصوّر كل شاشة
S=0; shot() { S=$((S+1)); adb exec-out screencap -p > smoke/$S-$1.png; }
back() { adb shell input keyevent 4; sleep "${1:-2}"; }
tap "دليل القارئ"; sleep 9; shot open
tap "الصفحات والفهرس"; sleep 4; tap "صفحة 3"; sleep 4; shot page3
tap "قراءة بالصوت"; sleep 6; shot speak
tap "اختيار الصوت"; sleep 4; shot voices; back
tap "إنهاء القراءة"; sleep 2
tap "ترجمة"; sleep 45; shot translate
adb shell input tap 700 1010; sleep 3; shot translate-tap
tap "إغلاق الترجمة"; sleep 3
tap "كتابة وتوقيع"; sleep 2; adb shell input swipe 250 1100 800 1180 600; sleep 2; shot draw
tap "توقيع"; sleep 3; adb shell input swipe 250 1650 800 1600 500; sleep 1; shot sign
tap "حفظ ووضعه في الصفحة"; sleep 3; shot place; tap "تثبيت"; sleep 2; tap "تم"; sleep 2
tap "خيارات الملف"; sleep 3; shot menu; tap "مشاركة"; sleep 3; tap "مع التظليل والملاحظات والكتابة"; sleep 9; shot share; back 3
tap "رجوع للمكتبة"; sleep 4
tap "خيارات دليل القارئ"; sleep 3; tap "تقسيم وحذف صفحات"; sleep 6; tap "صفحة 2"; sleep 1; shot split; tap "استخراج صفحة واحدة"; sleep 7; shot library
tap "إضافة ملف"; sleep 3; tap "تحويل صور إلى PDF"; sleep 5; shot photos; back 3; back 2
tap "الإعدادات"; sleep 3; tap "عمل نسخة احتياطية"; sleep 9; shot backup; back 3; shot settings
tap "المكتبة"; sleep 2; tap "إضافة ملف"; sleep 3; tap "مسح مستند بالكاميرا"; sleep 5; shot scan; sleep 20; shot scan2
