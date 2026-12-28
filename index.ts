import { registerRootComponent } from 'expo';
import { I18nManager } from 'react-native';
import App from './src/App';

// التطبيق عربي بالكامل: الاتجاه من اليمين لليسار حتى لو كانت لغة الهاتف إنجليزية
if (!I18nManager.isRTL && I18nManager.forceRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}
registerRootComponent(App);
