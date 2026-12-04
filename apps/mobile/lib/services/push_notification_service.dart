import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../screens/profile/staff_notifications_inbox_screen.dart';
import 'api_client.dart';
import 'app_refresh_bus.dart';
import 'location_disclosure.dart' show AppNavigator;
import 'student_lesson_reminder_service.dart';

/// Firebase Cloud Messaging orqali push bildirishnomalar.
///
/// Firebase sozlamalari build vaqtida `--dart-define` (yoki `--dart-define-from-file`)
/// orqali beriladi — `firebase.example.json` ga qarang. Berilmasa servis
/// o'chiq qoladi va ilova odatdagidek ishlaydi (faqat in-app bildirishnomalar).
class PushNotificationService {
  PushNotificationService._();

  static final instance = PushNotificationService._();

  static const _projectId = String.fromEnvironment('FIREBASE_PROJECT_ID');
  static const _senderId = String.fromEnvironment('FIREBASE_SENDER_ID');
  static const _androidApiKey = String.fromEnvironment('FIREBASE_ANDROID_API_KEY');
  static const _androidAppId = String.fromEnvironment('FIREBASE_ANDROID_APP_ID');
  static const _iosApiKey = String.fromEnvironment('FIREBASE_IOS_API_KEY');
  static const _iosAppId = String.fromEnvironment('FIREBASE_IOS_APP_ID');
  static const _iosBundleId = String.fromEnvironment('FIREBASE_IOS_BUNDLE_ID');

  /// Backend `push.service.ts` dagi `ANDROID_CHANNEL_ID` bilan bir xil bo'lishi shart.
  static const _channelId = 'schoolhub_default';
  static const _channelName = 'Bildirishnomalar';

  final _local = FlutterLocalNotificationsPlugin();
  bool _initialized = false;
  bool _available = false;
  StreamSubscription<String>? _tokenSub;
  String? _registeredToken;

  /// Ilova PIN bilan ochilgan va asosiy ekran ko'rinib turibdimi (main.dart boshqaradi).
  bool _unlocked = false;

  /// Bildirishnoma bosilgan, lekin ilova hali qulflangan — PIN'dan keyin ochiladi.
  bool _pendingOpen = false;

  static FirebaseOptions? get _options {
    if (kIsWeb || _projectId.isEmpty || _senderId.isEmpty) return null;
    if (Platform.isAndroid && _androidApiKey.isNotEmpty && _androidAppId.isNotEmpty) {
      return const FirebaseOptions(
        apiKey: _androidApiKey,
        appId: _androidAppId,
        messagingSenderId: _senderId,
        projectId: _projectId,
      );
    }
    if (Platform.isIOS && _iosApiKey.isNotEmpty && _iosAppId.isNotEmpty) {
      return const FirebaseOptions(
        apiKey: _iosApiKey,
        appId: _iosAppId,
        messagingSenderId: _senderId,
        projectId: _projectId,
        iosBundleId: _iosBundleId,
      );
    }
    return null;
  }

  bool get isConfigured => _options != null;

  Future<bool> _ensureInitialized() async {
    if (_initialized) return _available;
    _initialized = true;
    final options = _options;
    if (options == null) return false;
    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp(options: options);
      }
      // Lokal eslatmalar servisi plaginni birinchi bo'lib sozlasin, keyin biz
      // bosish callback'ini qo'shib qayta initialize qilamiz (aks holda u o'chirib yuboradi).
      await StudentLessonReminderService.instance.init();
      await _local.initialize(
        settings: const InitializationSettings(
          android: AndroidInitializationSettings('@mipmap/ic_launcher'),
          iOS: DarwinInitializationSettings(
            requestAlertPermission: false,
            requestBadgePermission: false,
            requestSoundPermission: false,
          ),
        ),
        onDidReceiveNotificationResponse: (_) => _handleOpen(),
      );
      if (Platform.isAndroid) {
        await _local
            .resolvePlatformSpecificImplementation<
                AndroidFlutterLocalNotificationsPlugin>()
            ?.createNotificationChannel(
              const AndroidNotificationChannel(
                _channelId,
                _channelName,
                description: 'Darslar, to‘lovlar va tizim xabarlari',
                importance: Importance.high,
              ),
            );
      }

      // Ilova ochiq paytda FCM xabarni o'zi ko'rsatmaydi — lokal bildirishnoma qilib chiqaramiz.
      FirebaseMessaging.onMessage.listen(_showForeground);
      // Fon rejimidan bosib ochilganda.
      FirebaseMessaging.onMessageOpenedApp.listen((_) => _handleOpen());
      // Ilova to'liq yopiq holatdan bildirishnoma bosib ochilganda.
      final initial = await FirebaseMessaging.instance.getInitialMessage();
      if (initial != null) _handleOpen();

      if (Platform.isIOS) {
        await FirebaseMessaging.instance
            .setForegroundNotificationPresentationOptions(alert: false, badge: true, sound: false);
      }
      _available = true;
    } catch (e) {
      debugPrint('[push] Firebase init xato: $e');
      _available = false;
    }
    return _available;
  }

  /// Login + PIN'dan keyin chaqiriladi: ruxsat so'raydi va tokenni serverga yuboradi.
  Future<void> registerForCurrentUser() async {
    // Firebase sozlanmagan bo‘lsa ham lokal dars eslatmalari ishlashi uchun
    await StudentLessonReminderService.instance.requestPermissions();
    if (!await _ensureInitialized()) return;
    try {
      final settings = await FirebaseMessaging.instance.requestPermission();
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;
      final token = await FirebaseMessaging.instance.getToken();
      if (token != null) await _sendToken(token);
      _tokenSub ??= FirebaseMessaging.instance.onTokenRefresh.listen(_sendToken);
    } catch (e) {
      debugPrint('[push] token olinmadi: $e');
    }
  }

  Future<void> _sendToken(String token) async {
    try {
      final info = await PackageInfo.fromPlatform();
      final res = await ApiClient.post('/app/notifications/push-devices', {
        'token': token,
        'platform': Platform.isIOS ? 'ios' : 'android',
        'appVersion': info.version,
        'locale': WidgetsBinding.instance.platformDispatcher.locale.languageCode,
      });
      if (res.statusCode >= 200 && res.statusCode < 300) {
        _registeredToken = token;
      }
    } catch (_) {}
  }

  /// Chiqishda (token hali amal qiladigan paytda) chaqiriladi.
  Future<void> unregister() async {
    if (!_available) return;
    final token = _registeredToken;
    _registeredToken = null;
    await _tokenSub?.cancel();
    _tokenSub = null;
    if (token != null) {
      try {
        await ApiClient.post('/app/notifications/push-devices/unregister', {'token': token})
            .timeout(const Duration(seconds: 5));
      } catch (_) {}
    }
    // Sessiya allaqachon bekor bo'lsa ham: FCM token o'chiriladi, server keyingi
    // yuborishda UNREGISTERED oladi va qurilmani o'zi o'chiradi.
    try {
      await FirebaseMessaging.instance.deleteToken();
    } catch (_) {}
  }

  Future<void> _showForeground(RemoteMessage message) async {
    final n = message.notification;
    if (n == null) return;
    // Qo'ng'iroqcha (unread count) va ro'yxatlar darhol yangilansin.
    AppRefreshBus.instance.request();
    await _local.show(
      id: message.hashCode & 0x7fffffff,
      title: n.title,
      body: n.body,
      notificationDetails: const NotificationDetails(
        android: AndroidNotificationDetails(
          _channelId,
          _channelName,
          importance: Importance.high,
          priority: Priority.high,
        ),
        iOS: DarwinNotificationDetails(presentAlert: true, presentSound: true),
      ),
    );
  }

  void _handleOpen() {
    if (_unlocked) {
      _openInbox();
    } else {
      _pendingOpen = true;
    }
  }

  /// main.dart: asosiy ekran ko'rinadigan bo'lganda true, chiqish/qulflashda false.
  void setUnlocked(bool unlocked) {
    _unlocked = unlocked;
    if (unlocked && _pendingOpen) {
      _pendingOpen = false;
      WidgetsBinding.instance.addPostFrameCallback((_) => _openInbox());
    }
    if (!unlocked) _pendingOpen = false;
  }

  void _openInbox() {
    final nav = AppNavigator.key.currentState;
    if (nav == null) return;
    nav.push(
      MaterialPageRoute<void>(builder: (_) => const StaffNotificationsInboxScreen()),
    );
  }
}
