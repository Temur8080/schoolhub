import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';

import 'api_client.dart';
import 'location_service.dart';

class StudentLocationSharingService extends ChangeNotifier {
  StudentLocationSharingService._();

  static final instance = StudentLocationSharingService._();

  StreamSubscription<Position>? _stream;
  Timer? _lessonCheckTimer;
  bool _initialized = false;
  bool enabled = false;
  bool lessonTracking = false;
  bool sending = false;
  DateTime? lastSentAt;
  DateTime? _lastUiNotifyAt;
  String? error;
  String? lessonLabel;
  String? _lastErrorShown;

  bool get isTracking => enabled || lessonTracking;

  Future<void> initialize() async {
    if (_initialized) return;
    _initialized = true;
    try {
      final response = await ApiClient.get('/app/student/location-sharing');
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        enabled = data['sharingEnabled'] == true;
        _notifyUi(force: true);
        if (enabled) await _startTracking(requireAlwaysPermission: false);
      }
    } catch (exception) {
      error = exception.toString();
      _notifyUi(force: true);
    }
    await _refreshLessonTracking();
    _lessonCheckTimer?.cancel();
    // Lesson check faqat tracking kerak bo‘lishi mumkin bo‘lganda.
    _lessonCheckTimer = Timer.periodic(const Duration(seconds: 90), (_) {
      unawaited(_refreshLessonTracking());
    });
  }

  Future<void> stopForLogout() async {
    await _stopTracking();
    _lessonCheckTimer?.cancel();
    _lessonCheckTimer = null;
    _initialized = false;
    enabled = false;
    lessonTracking = false;
    sending = false;
    lastSentAt = null;
    error = null;
    lessonLabel = null;
    _lastErrorShown = null;
    notifyListeners();
  }

  Future<void> setEnabled(bool value) async {
    error = null;
    _notifyUi(force: true);
    if (value) {
      await _ensureAlwaysPermission();
      final response = await ApiClient.post('/app/student/location-sharing', {
        'enabled': true,
      });
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception('Joylashuv ulashishni yoqib bo‘lmadi');
      }
      enabled = true;
      await _startTracking(requireAlwaysPermission: true);
    } else {
      final response = await ApiClient.post('/app/student/location-sharing', {
        'enabled': false,
      });
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception('Joylashuv ulashishni o‘chirib bo‘lmadi');
      }
      enabled = false;
      if (!lessonTracking) {
        await _stopTracking();
        sending = false;
        lastSentAt = null;
      } else {
        await _startTracking(requireAlwaysPermission: false, lessonMode: true);
      }
    }
    _notifyUi(force: true);
  }

  Future<void> _refreshLessonTracking() async {
    try {
      final response = await ApiClient.get('/app/student/lesson-tracking');
      if (response.statusCode != 200) return;
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      final required = data['trackingRequired'] == true;
      final booking = data['booking'] as Map<String, dynamic>?;
      final instructor = booking?['instructor'] as Map<String, dynamic>?;
      final name = instructor == null
          ? null
          : '${instructor['firstName'] ?? ''} ${instructor['lastName'] ?? ''}'
              .trim();
      final was = lessonTracking;
      lessonTracking = required;
      lessonLabel = required
          ? (name?.isNotEmpty == true
              ? 'Dars GPS: $name'
              : 'Dars davomida GPS yoqilgan')
          : null;
      if (required && !was) {
        await _startTracking(
          requireAlwaysPermission: enabled,
          lessonMode: true,
        );
      } else if (!required && was && !enabled) {
        await _stopTracking();
      } else if (required && _stream == null) {
        await _startTracking(
          requireAlwaysPermission: enabled,
          lessonMode: true,
        );
      }
      _notifyUi(force: was != required);
    } catch (_) {}
  }

  Future<void> _ensureAlwaysPermission() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw Exception('GPS o‘chiq. Telefon sozlamalaridan GPS’ni yoqing.');
    }
    await LocationService.ensurePermission(requireFine: true);
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.whileInUse) {
      permission = await Geolocator.requestPermission();
    }
    if (permission != LocationPermission.always) {
      throw Exception(
        'Doimiy kuzatuv uchun Joylashuv ruxsatini “Har doim” qilib belgilang.',
      );
    }
  }

  Future<void> _ensureLessonPermission() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw Exception('GPS o‘chiq. Telefon sozlamalaridan GPS’ni yoqing.');
    }
    await LocationService.ensurePermission(requireFine: true);
  }

  Future<void> _stopTracking() async {
    await _stream?.cancel();
    _stream = null;
  }

  Future<void> _startTracking({
    required bool requireAlwaysPermission,
    bool lessonMode = false,
  }) async {
    await _stopTracking();
    try {
      if (requireAlwaysPermission) {
        await _ensureAlwaysPermission();
      } else if (lessonMode) {
        await _ensureLessonPermission();
      } else {
        final permission = await Geolocator.checkPermission();
        if (permission != LocationPermission.always) {
          error =
              'Joylashuv ulashish yoqilgan, ammo “Har doim” ruxsati berilmagan.';
          _notifyUi(force: true);
          return;
        }
        await LocationService.ensurePermission(requireFine: true);
      }
    } catch (exception) {
      error = exception.toString().replaceFirst('Exception: ', '');
      _notifyUi(force: true);
      return;
    }

    final distanceFilter = lessonTracking ? 20 : 35;
    final interval = lessonTracking
        ? const Duration(seconds: 20)
        : const Duration(seconds: 40);

    final LocationSettings settings;
    if (!kIsWeb && Platform.isAndroid) {
      settings = AndroidSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: distanceFilter,
        intervalDuration: interval,
        forceLocationManager: false,
      );
    } else if (!kIsWeb && Platform.isIOS) {
      settings = AppleSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: distanceFilter,
        activityType: ActivityType.automotiveNavigation,
        pauseLocationUpdatesAutomatically: false,
        allowBackgroundLocationUpdates: enabled,
        showBackgroundLocationIndicator: enabled,
      );
    } else {
      settings = LocationSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: distanceFilter,
      );
    }

    try {
      _stream = Geolocator.getPositionStream(locationSettings: settings).listen(
        (pos) {
          if (pos.isMocked) return;
          unawaited(_post(pos));
        },
        onError: (_) {},
        cancelOnError: false,
      );
    } catch (_) {}

    // Birinchi nuqta tezroq chiqishi uchun.
    unawaited(_pingOnce());
  }

  Future<void> _pingOnce() async {
    if ((!enabled && !lessonTracking) || sending) return;
    try {
      final position = await LocationService.tryGetCurrentPosition(
        skipPermissionCheck: true,
      );
      if (position == null || position.isMocked) return;
      await _post(position);
    } catch (_) {}
  }

  Future<void> _post(Position position) async {
    if ((!enabled && !lessonTracking) || sending) return;
    sending = true;
    try {
      final response = await ApiClient.post('/app/student/location', {
        'lat': position.latitude,
        'lng': position.longitude,
        'accuracyMeters': position.accuracy,
        'recordedAt': position.timestamp.toUtc().toIso8601String(),
        'isMocked': position.isMocked,
      });
      if (response.statusCode >= 200 && response.statusCode < 300) {
        lastSentAt = DateTime.now();
        error = null;
        try {
          final body = jsonDecode(response.body) as Map<String, dynamic>;
          if (body['lessonTracking'] == true) {
            lessonTracking = true;
          }
        } catch (_) {}
        _notifyUi();
      } else {
        error = 'Joylashuv serverga yuborilmadi (${response.statusCode})';
        _notifyUi(force: true);
      }
    } catch (exception) {
      error = exception.toString().replaceFirst('Exception: ', '');
      _notifyUi(force: true);
    } finally {
      sending = false;
    }
  }

  void _notifyUi({bool force = false}) {
    if (force) {
      _lastUiNotifyAt = DateTime.now();
      _lastErrorShown = error;
      notifyListeners();
      return;
    }
    // Muvaffaqiyatli pinglarda UI ni kam yangilaymiz.
    if (error != null && error != _lastErrorShown) {
      _lastErrorShown = error;
      _lastUiNotifyAt = DateTime.now();
      notifyListeners();
      return;
    }
    final last = _lastUiNotifyAt;
    if (last != null && DateTime.now().difference(last) < const Duration(seconds: 20)) {
      return;
    }
    _lastUiNotifyAt = DateTime.now();
    notifyListeners();
  }
}
