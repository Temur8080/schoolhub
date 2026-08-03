import 'dart:async';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:flutter_foreground_task/flutter_foreground_task.dart';
import 'package:geolocator/geolocator.dart';

import 'api_client.dart';
import 'app_preferences.dart';
import 'location_service.dart';

enum StaffGpsReadyStatus {
  ready,
  locationServiceDisabled,
  permissionDenied,
  permissionForever,
  notificationDenied,
  mockLocation,
  failed,
}

extension StaffGpsReadyStatusX on StaffGpsReadyStatus {
  String get message => switch (this) {
        StaffGpsReadyStatus.ready => 'Fon GPS faol',
        StaffGpsReadyStatus.locationServiceDisabled =>
          'Telefon GPS o‘chiq. Sozlamalardan joylashuvni yoqing.',
        StaffGpsReadyStatus.permissionDenied =>
          'Joylashuv ruxsati kerak. “Ruxsat berish”ni bosing.',
        StaffGpsReadyStatus.permissionForever =>
          'Joylashuv ruxsati bloklangan. Ilova sozlamalaridan “Har doim” ruxsatini yoqing.',
        StaffGpsReadyStatus.notificationDenied =>
          'Fon xizmati uchun bildirishnoma ruxsati kerak.',
        StaffGpsReadyStatus.mockLocation =>
          'Soxta GPS aniqlandi. Fake GPS ilovasini o‘chiring.',
        StaffGpsReadyStatus.failed =>
          'Fon GPS ishga tushmadi. Qayta urinib ko‘ring.',
      };

  bool get isReady => this == StaffGpsReadyStatus.ready;
}

const _liveIntervalMs = 3000;
const _liveDistanceM = 8;
const _minPostGap = Duration(milliseconds: 1500);

@pragma('vm:entry-point')
void staffGpsForegroundCallback() {
  FlutterForegroundTask.setTaskHandler(_StaffGpsTaskHandler());
}

class _StaffGpsTaskHandler extends TaskHandler {
  @override
  Future<void> onStart(DateTime timestamp, TaskStarter starter) async {
    await StaffLocationService.pingOnce();
  }

  @override
  void onRepeatEvent(DateTime timestamp) {
    unawaited(StaffLocationService.pingOnce());
  }

  @override
  Future<void> onDestroy(DateTime timestamp, bool isTimeout) async {}
}

class StaffLocationService {
  StaffLocationService._();

  static StreamSubscription<Position>? _positionStream;
  static Timer? _fallbackTimer;
  static bool _starting = false;
  static bool _serviceInited = false;
  static DateTime? _lastPostedAt;
  static double? _lastPostedLat;
  static double? _lastPostedLng;
  static bool _posting = false;

  static ForegroundTaskOptions get _taskOptions => ForegroundTaskOptions(
        eventAction: ForegroundTaskEventAction.repeat(_liveIntervalMs),
        autoRunOnBoot: false,
        autoRunOnMyPackageReplaced: false,
        allowWakeLock: true,
        allowWifiLock: true,
        allowAutoRestart: false,
        stopWithTask: true,
      );

  static Future<void> initPlugin() async {
    if (kIsWeb) return;
    if (!_serviceInited) {
      FlutterForegroundTask.initCommunicationPort();
    }
    FlutterForegroundTask.init(
      androidNotificationOptions: AndroidNotificationOptions(
        channelId: 'avtomaktab_staff_gps',
        channelName: 'Jonli GPS kuzatuv',
        channelDescription: 'Mashina/hodim joylashuvi real-time yuboriladi',
        onlyAlertOnce: true,
      ),
      iosNotificationOptions: const IOSNotificationOptions(
        showNotification: true,
        playSound: false,
      ),
      foregroundTaskOptions: _taskOptions,
    );
    _serviceInited = true;
  }

  static Future<void> ensureRunning() async {
    if (kIsWeb) return;
    final token = await ApiClient.getToken();
    if (token == null) return;
    await AppPreferences.setStaffBgGpsEnabled(true);
    await start();
  }

  static Future<StaffGpsReadyStatus> requireAndStart() async {
    if (kIsWeb) return StaffGpsReadyStatus.ready;

    final token = await ApiClient.getToken();
    if (token == null) return StaffGpsReadyStatus.failed;

    await AppPreferences.setStaffBgGpsEnabled(true);
    await initPlugin();

    if (!await Geolocator.isLocationServiceEnabled()) {
      return StaffGpsReadyStatus.locationServiceDisabled;
    }

    try {
      await LocationService.ensurePermission(requireFine: true);
    } on LocationPermissionException catch (e) {
      if (e.message.contains('bloklangan')) {
        return StaffGpsReadyStatus.permissionForever;
      }
      return StaffGpsReadyStatus.permissionDenied;
    } catch (_) {
      return StaffGpsReadyStatus.permissionDenied;
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.whileInUse) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied) {
      return StaffGpsReadyStatus.permissionDenied;
    }
    if (permission == LocationPermission.deniedForever) {
      return StaffGpsReadyStatus.permissionForever;
    }

    try {
      final mocked = await LocationService.isMockLocationActive();
      if (mocked) return StaffGpsReadyStatus.mockLocation;
    } catch (_) {}

    final notif = await FlutterForegroundTask.checkNotificationPermission();
    if (notif != NotificationPermission.granted) {
      await FlutterForegroundTask.requestNotificationPermission();
      final again = await FlutterForegroundTask.checkNotificationPermission();
      if (again != NotificationPermission.granted) {
        return StaffGpsReadyStatus.notificationDenied;
      }
    }

    try {
      await _startStrict();
    } catch (_) {
      return StaffGpsReadyStatus.failed;
    }

    final running = await isRunning();
    if (!running && _positionStream == null) {
      return StaffGpsReadyStatus.failed;
    }
    return StaffGpsReadyStatus.ready;
  }

  static Future<void> _startStrict() async {
    if (kIsWeb) return;
    if (_starting) {
      for (var i = 0; i < 30; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 100));
        if (!_starting) break;
      }
      if (_starting) return;
    }
    _starting = true;
    try {
      await initPlugin();
      await AppPreferences.setStaffBgGpsEnabled(true);
      await _ensureLocationPermission();
      await pingOnce();

      final already = await FlutterForegroundTask.isRunningService;
      if (already) {
        await FlutterForegroundTask.updateService(
          foregroundTaskOptions: _taskOptions,
          notificationTitle: 'Avtomaktab · Jonli GPS',
          notificationText: 'Joylashuv real-time yuborilmoqda',
        );
      } else {
        final result = await FlutterForegroundTask.startService(
          serviceTypes: [ForegroundServiceTypes.location],
          notificationTitle: 'Avtomaktab · Jonli GPS',
          notificationText: 'Joylashuv real-time yuborilmoqda',
          callback: staffGpsForegroundCallback,
        );
        if (result is ServiceRequestFailure) {
          throw Exception(result.error.toString());
        }
      }

      await _startPositionStream();

      _fallbackTimer?.cancel();
      _fallbackTimer = Timer.periodic(
        const Duration(milliseconds: _liveIntervalMs),
        (_) => unawaited(pingOnce()),
      );
    } finally {
      _starting = false;
    }
  }

  static Future<void> start() async {
    if (kIsWeb) return;
    try {
      await _startStrict();
    } catch (_) {}
  }

  static Future<void> stop() async {
    _fallbackTimer?.cancel();
    _fallbackTimer = null;
    await _positionStream?.cancel();
    _positionStream = null;
    try {
      if (await FlutterForegroundTask.isRunningService) {
        await FlutterForegroundTask.stopService();
      }
    } catch (_) {}
  }

  static Future<void> stopForLogout() async {
    await stop();
  }

  static Future<void> setEnabled(bool value) async {
    await AppPreferences.setStaffBgGpsEnabled(true);
    if (value) await start();
  }

  static Future<bool> isEnabled() async => true;

  static Future<bool> isRunning() async {
    try {
      return await FlutterForegroundTask.isRunningService;
    } catch (_) {
      return false;
    }
  }

  static Future<void> openSystemLocationSettings() =>
      Geolocator.openLocationSettings();

  static Future<void> openAppSettings() => Geolocator.openAppSettings();

  static Future<void> _ensureLocationPermission() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw Exception('GPS o‘chiq. Telefon sozlamalaridan joylashuvni yoqing.');
    }
    await LocationService.ensurePermission(requireFine: true);
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.whileInUse) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied ||
        permission == LocationPermission.deniedForever) {
      throw Exception(
        'Joylashuv ruxsati kerak. Sozlamalardan Avtomaktab uchun GPS ni yoqing.',
      );
    }
  }

  static Future<void> _startPositionStream() async {
    await _positionStream?.cancel();
    _positionStream = null;

    final LocationSettings settings;
    if (!kIsWeb && Platform.isAndroid) {
      settings = AndroidSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: _liveDistanceM,
        intervalDuration: const Duration(milliseconds: _liveIntervalMs),
        forceLocationManager: true,
        useMSLAltitude: false,
      );
    } else if (!kIsWeb && Platform.isIOS) {
      settings = AppleSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: _liveDistanceM,
        activityType: ActivityType.automotiveNavigation,
        pauseLocationUpdatesAutomatically: false,
        showBackgroundLocationIndicator: true,
        allowBackgroundLocationUpdates: true,
      );
    } else {
      settings = const LocationSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: _liveDistanceM,
      );
    }

    try {
      _positionStream = Geolocator.getPositionStream(locationSettings: settings)
          .listen(
        (pos) {
          if (pos.isMocked) return;
          unawaited(_postPosition(pos, force: false));
        },
        onError: (_) {},
        cancelOnError: false,
      );
    } catch (_) {}
  }

  static Future<void> pingOnce() async {
    try {
      final token = await ApiClient.getToken();
      if (token == null) return;
      final pos = await LocationService.tryGetCurrentPosition();
      if (pos == null || pos.isMocked) return;
      await _postPosition(pos, force: false);
    } catch (_) {}
  }

  static Future<void> _postPosition(Position pos, {required bool force}) async {
    if (_posting) return;

    final now = DateTime.now();
    if (!force && _lastPostedAt != null) {
      final gap = now.difference(_lastPostedAt!);
      if (gap < _minPostGap) {
        if (_lastPostedLat != null && _lastPostedLng != null) {
          final moved = Geolocator.distanceBetween(
            _lastPostedLat!,
            _lastPostedLng!,
            pos.latitude,
            pos.longitude,
          );
          if (moved < _liveDistanceM) return;
        } else {
          return;
        }
      }
    }

    _posting = true;
    try {
      await ApiClient.post('/app/staff/location', {
        'lat': pos.latitude,
        'lng': pos.longitude,
        'accuracyMeters': pos.accuracy,
        if (pos.speed >= 0) 'speed': pos.speed,
        if (pos.heading >= 0) 'heading': pos.heading,
      });
      _lastPostedAt = now;
      _lastPostedLat = pos.latitude;
      _lastPostedLng = pos.longitude;
    } catch (_) {
    } finally {
      _posting = false;
    }
  }
}
