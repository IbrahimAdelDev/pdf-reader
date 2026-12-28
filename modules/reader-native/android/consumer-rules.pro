# ML Kit ينشئ مكوناته بالاسم وقت التشغيل، فلا يجوز حذف منشئاتها
-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); }
-keep class com.google.mlkit.nl.translate.** { *; }
-keep class com.google.mlkit.common.** { *; }
-keep class com.google.mlkit.vision.documentscanner.** { *; }
-keep class com.google.android.gms.internal.mlkit_translate.** { *; }
