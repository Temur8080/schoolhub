import 'api_client.dart';
import 'biometric_service.dart';
import 'pin_service.dart';
import 'push_notification_service.dart';
import 'student_lesson_reminder_service.dart';
import 'student_location_sharing_service.dart';
import 'staff_location_service.dart';

typedef LogoutCallback = Future<void> Function();
typedef SessionExpiredCallback = void Function(String? serverMessage);

class AuthActions {
  static LogoutCallback? onLogout;

  /// UI: login sahifasiga qaytarish va sababni ko'rsatish (main.dart o'rnatadi).
  static SessionExpiredCallback? onSessionExpired;

  static bool _expiring = false;

  /// Server 401 qaytardi — sessiya bekor. Lokal holatni tozalab, login'ga qaytaradi.
  static Future<void> sessionExpired(String? serverMessage) async {
    if (_expiring) return;
    _expiring = true;
    try {
      onSessionExpired?.call(serverMessage);
      await logout();
    } finally {
      _expiring = false;
    }
  }

  static Future<void> logout() async {
    await StudentLocationSharingService.instance.stopForLogout();
    await StaffLocationService.stopForLogout();
    await StudentLessonReminderService.instance.clear();
    // Auth token hali bor paytda — serverdagi qurilma yozuvini o'chirish uchun.
    await PushNotificationService.instance.unregister();
    await ApiClient.clearAuth();
    await BiometricService.clearSession();
    await PinService.clearPin();
    if (onLogout != null) {
      await onLogout!();
    }
  }
}
