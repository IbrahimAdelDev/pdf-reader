# قارئ PDF

تطبيق React Native (Expo SDK 58) لقراءة ملفات PDF على الأندرويد والآيفون، عربي بالكامل ويعمل بدون إنترنت.

## البناء على GitHub

كل `push` على `main` يشغّل `.github/workflows/build.yml`، وينزل الناتج في صفحة **Releases**:

- `PDF-Reader.apk` يثبَّت مباشرة على أي هاتف أندرويد 7 أو أحدث.
- `PDF-Reader-unsigned.ipa` للآيفون (iOS 16.4 أو أحدث) **غير موقّع**: لا يثبَّت إلا بعد توقيعه بحساب Apple، مثلًا عبر Sideloadly أو AltStore.

نسخة الـ APK موقّعة بمفتاح تجريبي. النشر على Google Play يحتاج مفتاح توقيع خاصًا وملف AAB.

## الملفات

| الملف | وظيفته |
| --- | --- |
| `src/App.tsx` | الشاشة الرئيسية، الاستيراد، الحفظ |
| `src/Library.tsx` | المكتبة والمفضلة والإعدادات |
| `src/Reader.tsx` | أدوات القارئ |
| `src/ui.tsx` | الألوان والزجاج والأيقونات |
| `engine/reader.html` | عرض الصفحات والبحث والتظليل (pdf.js داخل WebView محلي) |

بعد أي تعديل في مجلد `engine` شغّل `npm run engine`.

## التشغيل للتطوير

```bash
npm ci
npm run android   # يحتاج Android SDK
```

---

Project initiated & engineered by [Ibrahim Adel Elkerdawy](https://www.linkedin.com/in/ibrahimadeldev), Project Lead · Backend Developer · Web Developer

محرك العرض: [PDF.js](https://github.com/mozilla/pdf.js) من Mozilla برخصة Apache 2.0.
