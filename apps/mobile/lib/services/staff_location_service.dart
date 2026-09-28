import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:flutter_foreground_task/flutter_foreground_task.dart';
import 'package:geolocator/geolocator.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_client.dart';
import 'app_preferences.dart';
import 'location_service.dart';

enum StaffGpsReadyStatus {
  ready,
  idle,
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
        StaffGpsReadyStatus.idle => 'GPS hozir kerak emas (ish/dars vaqtidan tashqari)',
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

  bool get isReady =>
      this == StaffGpsReadyStatus.ready || this == StaffGpsReadyStatus.idle;
  bool get isTracking => this == StaffGpsReadyStatus.ready;
}

/// Stream asosiy manba; foreground faqat tirik ushlab turadi (stale ping).
const _liveIntervalMs = 15000;
const _fgKeepAliveMs = 45000;
const _liveDistanceM = 25;
const _minPostGap = Duration(seconds: 10);
const _fallbackInterval = Duration(seconds: 30);
const _streamStaleAfter = Duration(seconds: 50);
const _maxAccuracyM = 85.0;
const _pendingGpsKey = 'pending_staff_gps';
const _maxPendingGps = 40;

@pragma('vm:entry-point')
void staffGpsForegroundCallback() {
  FlutterForegroundTask.setTaskHandler(_StaffGpsTaskHandler());
}

class _StaffGpsTaskHandler extends TaskHandler {
  @override
  Future<void> onStart(DateTime timestamp, TaskStarter starter) async {}

  @override
  void onRepeatEvent(DateTime timestamp) {
    // Stream o‘lik bo‘lsa yoki uzoq yangilanmasa — bitta yengil ping.
    unawaited(StaffLocationService.pingIfStale());
  }

  @override
  Future<void> onDestroy(DateTime timestamp, bool isTimeout) async {}
}

class StaffLocationService {
  StaffLocationService._();

  static StreamSubscription<Position>? _positionStream;
  static Timer? _fallbackTimer;
  static Timer? _windowTimer;
  static bool _starting = false;
  static bool _serviceInited = false;
  static DateTime? _lastPostedAt;
  static DateTime? _lastStreamAt;
  static double? _lastPostedLat;
  static double? _lastPostedLng;
  static bool _posting = false;
  static bool _permissionOk = false;
  static bool _trackingRequired = true;

  static ForegroundTaskOptions get _taskOptions => ForegroundTaskOptions(
        eventAction: ForegroundTaskEventAction.repeat(_fgKeepAliveMs),
        autoRunOnBoot: false,
        autoRunOnMyPackageReplaced: false,
        allowWakeLock: true,
        allowWifiLock: false,
        allowAutoRestart: true,
        stopWithTask: false,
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
    await tryStartOptional();
  }

  /// Best-effort start: never prompts if Location Services are off / denied.
  /// App remains fully usable without GPS (App Store Guideline 5.1.5).
  static Future<StaffGpsReadyStatus> tryStartOptional() async {
    if (kIsWeb) return StaffGpsReadyStatus.ready;

    final token = await ApiClient.getToken();
    if (token == null) return StaffGpsReadyStatus.failed;

    final preferred = await AppPreferences.staffBgGpsEnabled();
    if (!preferred) {
      await stop();
      return StaffGpsReadyStatus.idle;
    }

    await initPlugin();
    _ensureWindowTimer();
    final required = await _refreshTrackingWindow();
    if (!required) {
      await stop();
      return StaffGpsReadyStatus.idle;
    }

    if (!await Geolocator.isLocationServiceEnabled()) {
      return StaffGpsReadyStatus.locationServiceDisabled;
    }

    final permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied ||
        permission == LocationPermission.deniedForever) {
      return permission == LocationPermission.deniedForever
          ? StaffGpsReadyStatus.permissionForever
          : StaffGpsReadyStatus.permissionDenied;
    }

    return requireAndStart();
  }

  static Future<StaffGpsReadyStatus> requireAndStart() async {
    if (kIsWeb) return StaffGpsReadyStatus.ready;

    final token = await ApiClient.getToken();
    if (token == null) return StaffGpsReadyStatus.failed;

    await AppPreferences.setStaffBgGpsEnabled(true);
    await initPlugin();
    _ensureWindowTimer();
    final required = await _refreshTrackingWindow();
    if (!required) {
      await stop();
      return StaffGpsReadyStatus.idle;
    }

    if (!await Geolocator.isLocationServiceEnabled()) {
      return StaffGpsReadyStatus.locationServiceDisabled;
    }

    try {
      await LocationService.ensurePermission(requireFine: true);
      _permissionOk = true;
    } on LocationPermissionException catch (e) {
      _permissionOk = false;
      if (e.message.contains('bloklangan')) {
        return StaffGpsReadyStatus.permissionForever;
      }
      return StaffGpsReadyStatus.permissionDenied;
    } catch (_) {
      _permissionOk = false;
      return StaffGpsReadyStatus.permissionDenied;
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.whileInUse) {
      final upgraded = await Geolocator.requestPermission();
      if (upgraded == LocationPermission.always ||
          upgraded == LocationPermission.whileInUse) {
        permission = upgraded;
      }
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
    }

    try {
      await _startStrict();
    } catch (_) {
      try {
        await _startFallbackTracking();
      } catch (_) {
        return StaffGpsReadyStatus.failed;
      }
    }

    final running = await isRunning();
    if (running || _positionStream != null || _fallbackTimer != null) {
      return StaffGpsReadyStatus.ready;
    }
    return StaffGpsReadyStatus.failed;
  }

  static Future<StaffGpsReadyStatus> ensureHealthy() async {
    if (kIsWeb) return StaffGpsReadyStatus.ready;

    final preferred = await AppPreferences.staffBgGpsEnabled();
    if (!preferred) {
      await stop();
      return StaffGpsReadyStatus.idle;
    }

    _ensureWindowTimer();
    final required = await _refreshTrackingWindow();
    if (!required) {
      await stop();
      return StaffGpsReadyStatus.idle;
    }

    if (!await Geolocator.isLocationServiceEnabled()) {
      return StaffGpsReadyStatus.locationServiceDisabled;
    }

    final permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      return StaffGpsReadyStatus.permissionDenied;
    }
    if (permission == LocationPermission.deniedForever) {
      return StaffGpsReadyStatus.permissionForever;
    }
    _permissionOk = true;

    final running = await isRunning();
    if (running) {
      if (_positionStream == null) {
        await _startPositionStream();
      }
      unawaited(pingIfStale());
      return StaffGpsReadyStatus.ready;
    }

    if (_positionStream != null || _fallbackTimer != null) {
      unawaited(pingIfStale());
      return StaffGpsReadyStatus.ready;
    }

    return tryStartOptional();
  }

  /// Faqat stream ishlamasa — fallback timer. Stream bilan birga ishlatilmaydi.
  static Future<void> _startFallbackTracking() async {
    await _ensureLocationPermission();
    await _startPositionStream();
    // Stream ochilgan bo‘lsa — timer kerak emas.
    if (_positionStream != null) {
      _fallbackTimer?.cancel();
      _fallbackTimer = null;
      await pingOnce();
      return;
    }
    _fallbackTimer?.cancel();
    _fallbackTimer = Timer.periodic(
      _fallbackInterval,
      (_) => unawaited(pingIfStale()),
    );
    await pingOnce();
  }

  static Future<void> _startStrict() async {
    if (kIsWeb) return;
    if (_starting) {
      for (var i = 0; i < 40; i++) {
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
      // Stream ishlayotganda alohida Timer yo‘q — faqat stale ping foreground dan.
      _fallbackTimer?.cancel();
      _fallbackTimer = null;
      unawaited(pingOnce());
    } finally {
      _starting = false;
    }
  }

  static Future<void> start() async {
    if (kIsWeb) return;
    _ensureWindowTimer();
    final required = await _refreshTrackingWindow();
    if (!required) {
      await stop();
      return;
    }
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

  static Future<void> disablePreferred() async {
    await AppPreferences.setStaffBgGpsEnabled(false);
    await stop();
  }

  static Future<void> stopForLogout() async {
    _windowTimer?.cancel();
    _windowTimer = null;
    await stop();
  }

  static void _ensureWindowTimer() {
    _windowTimer ??= Timer.periodic(const Duration(seconds: 60), (_) {
      unawaited(_applyTrackingWindow());
    });
  }

  static Future<void> _applyTrackingWindow() async {
    final required = await _refreshTrackingWindow();
    if (!required) {
      await stop();
      return;
    }
    if (_positionStream == null) {
      await start();
    }
  }

  static Future<bool> _refreshTrackingWindow() async {
    try {
      final res = await ApiClient.get('/app/staff/gps-tracking');
      if (res.statusCode != 200) {
        _trackingRequired = true;
        return true;
      }
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      _trackingRequired = data['trackingRequired'] == true;
      return _trackingRequired;
    } catch (_) {
      return _trackingRequired;
    }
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
    _permissionOk = true;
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
        forceLocationManager: false,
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
          if (LocationService.isUntrustedMock(pos)) return;
          _lastStreamAt = DateTime.now();
          unawaited(_postPosition(pos, force: false));
        },
        onError: (_) {},
        cancelOnError: false,
      );
    } catch (_) {}
  }

  /// Stream yaqinda ishlagan bo‘lsa — hech narsa qilmaydi.
  static Future<void> pingIfStale() async {
    final last = _lastStreamAt ?? _lastPostedAt;
    if (last != null && DateTime.now().difference(last) < _streamStaleAfter) {
      return;
    }
    await pingOnce();
  }

  static Future<void> pingOnce() async {
    try {
      final token = await ApiClient.getToken();
      if (token == null) return;
      final pos = await LocationService.tryGetCurrentPosition(
        skipPermissionCheck: _permissionOk,
      );
      if (pos == null || LocationService.isUntrustedMock(pos)) return;
      await _postPosition(pos, force: false);
    } catch (_) {}
  }

  static Future<void> _postPosition(Position pos, {required bool force}) async {
    if (_posting) return;
    if (!_trackingRequired && !force) return;
    if (LocationService.isUntrustedMock(pos)) return;
    if (pos.accuracy > _maxAccuracyM) return;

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

    final payload = <String, dynamic>{
      'lat': pos.latitude,
      'lng': pos.longitude,
      'accuracyMeters': pos.accuracy,
      'isMocked': false,
      if (pos.speed >= 0) 'speed': pos.speed,
      if (pos.heading >= 0) 'heading': pos.heading,
    };

    _posting = true;
    try {
      await _flushPendingGps();
      final res = await ApiClient.post('/app/staff/location', payload);
      if (res.statusCode >= 200 && res.statusCode < 300) {
        _lastPostedAt = now;
        _lastPostedLat = pos.latitude;
        _lastPostedLng = pos.longitude;
      } else {
        await _queueGpsPoint(payload);
      }
    } catch (_) {
      await _queueGpsPoint(payload);
    } finally {
      _posting = false;
    }
  }

  static Future<void> _queueGpsPoint(Map<String, dynamic> payload) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final existing = prefs.getStringList(_pendingGpsKey) ?? <String>[];
      existing.add(jsonEncode({
        ...payload,
        'queuedAt': DateTime.now().toIso8601String(),
      }));
      while (existing.length > _maxPendingGps) {
        existing.removeAt(0);
      }
      await prefs.setStringList(_pendingGpsKey, existing);
    } catch (_) {}
  }

  static Future<void> _flushPendingGps() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final existing = prefs.getStringList(_pendingGpsKey) ?? <String>[];
      if (existing.isEmpty) return;
      final remaining = <String>[];
      for (final raw in existing) {
        try {
          final map = jsonDecode(raw) as Map<String, dynamic>;
          map.remove('queuedAt');
          final res = await ApiClient.post('/app/staff/location', map);
          if (res.statusCode < 200 || res.statusCode >= 300) {
            remaining.add(raw);
            break;
          }
        } catch (_) {
          remaining.add(raw);
          break;
        }
      }
      if (remaining.isEmpty) {
        await prefs.remove(_pendingGpsKey);
      } else {
        await prefs.setStringList(_pendingGpsKey, remaining);
      }
    } catch (_) {}
  }
}
