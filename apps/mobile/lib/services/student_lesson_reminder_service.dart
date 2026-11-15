import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/data/latest.dart' as tz_data;
import 'package:timezone/timezone.dart' as tz;

/// O‘quvchi darslari uchun lokal eslatmalar (darsdan 30 daqiqa oldin).
class StudentLessonReminderService {
  StudentLessonReminderService._();

  static final instance = StudentLessonReminderService._();

  static const _channelId = 'avtomaktab_lesson_reminders';
  static const _channelName = 'Dars eslatmalari';
  static const remindBefore = Duration(minutes: 30);

  final _plugin = FlutterLocalNotificationsPlugin();
  bool _ready = false;

  Future<void> init() async {
    if (kIsWeb || _ready) return;
    tz_data.initializeTimeZones();
    try {
      tz.setLocalLocation(tz.getLocation('Asia/Tashkent'));
    } catch (_) {
      tz.setLocalLocation(tz.UTC);
    }

    const android = AndroidInitializationSettings('@mipmap/ic_launcher');
    // Ruxsat bu yerda so‘ralmaydi — ilova ochilganda (login'dan oldin) dialog
    // chiqib qolardi. Ruxsat login + PIN'dan keyin `requestPermissions()` orqali.
    const ios = DarwinInitializationSettings(
      requestAlertPermission: false,
      requestBadgePermission: false,
      requestSoundPermission: false,
    );
    await _plugin.initialize(
      settings: const InitializationSettings(android: android, iOS: ios),
    );

    if (!kIsWeb && Platform.isAndroid) {
      final androidPlugin = _plugin.resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin>();
      await androidPlugin?.createNotificationChannel(
        const AndroidNotificationChannel(
          _channelId,
          _channelName,
          description: 'Amaliy va nazariy dars oldidan eslatmalar',
          importance: Importance.high,
        ),
      );
    }

    _ready = true;
  }

  /// Bildirishnoma ruxsatini so‘raydi (login'dan keyin chaqiriladi).
  Future<void> requestPermissions() async {
    await init();
    if (kIsWeb || !_ready) return;
    if (Platform.isAndroid) {
      await _plugin
          .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
          ?.requestNotificationsPermission();
    } else if (Platform.isIOS) {
      await _plugin
          .resolvePlatformSpecificImplementation<IOSFlutterLocalNotificationsPlugin>()
          ?.requestPermissions(alert: true, badge: true, sound: true);
    }
  }

  Future<void> syncFromLessons(List<Map<String, dynamic>> lessons) async {
    await init();
    if (!_ready) return;

    await _plugin.cancelAll();

    final now = DateTime.now();
    var id = 1000;
    for (final lesson in lessons) {
      final start = DateTime.tryParse('${lesson['startAt']}');
      if (start == null) continue;
      final localStart = start.toLocal();
      final when = localStart.subtract(remindBefore);
      if (!when.isAfter(now)) continue;

      final isPractical = lesson['type'] == 'PRACTICAL';
      final kind = isPractical ? 'Amaliy' : 'Nazariy';
      final title = lesson['title']?.toString().trim();
      final hh = localStart.hour.toString().padLeft(2, '0');
      final mm = localStart.minute.toString().padLeft(2, '0');
      final body =
          '$kind darsingiz $hh:$mm da boshlanadi. ${remindBefore.inMinutes} daqiqadan so‘ng keling.';

      await _plugin.zonedSchedule(
        id: id++,
        title: title?.isNotEmpty == true ? title! : '$kind dars eslatmasi',
        body: body,
        scheduledDate: tz.TZDateTime.from(when, tz.local),
        notificationDetails: NotificationDetails(
          android: AndroidNotificationDetails(
            _channelId,
            _channelName,
            channelDescription: 'Amaliy va nazariy dars oldidan eslatmalar',
            importance: Importance.high,
            priority: Priority.high,
            icon: '@mipmap/ic_launcher',
          ),
          iOS: const DarwinNotificationDetails(
            presentAlert: true,
            presentBadge: true,
            presentSound: true,
          ),
        ),
        androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
        payload: '${lesson['type']}:${lesson['id']}',
      );
    }
  }

  Future<void> clear() async {
    if (!_ready) return;
    await _plugin.cancelAll();
  }
}
