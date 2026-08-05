import 'api_client.dart';
import 'biometric_service.dart';
import 'pin_service.dart';
import 'student_lesson_reminder_service.dart';
import 'student_location_sharing_service.dart';
import 'staff_location_service.dart';

typedef LogoutCallback = Future<void> Function();

class AuthActions {
  static LogoutCallback? onLogout;

  static Future<void> logout() async {
    await StudentLocationSharingService.instance.stopForLogout();
    await StaffLocationService.stopForLogout();
    await StudentLessonReminderService.instance.clear();
    await ApiClient.clearAuth();
    await BiometricService.clearSession();
    await PinService.clearPin();
    if (onLogout != null) {
      await onLogout!();
    }
  }
}
