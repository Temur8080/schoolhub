import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'api_client.dart';
import 'location_service.dart';

class StudentLocationSharingService extends ChangeNotifier {
  StudentLocationSharingService._();

  static final instance = StudentLocationSharingService._();

  Timer? _timer;
  Timer? _lessonCheckTimer;
  bool _initialized = false;
  bool enabled = false;
  bool lessonTracking = false;
  bool sending = false;
  DateTime? lastSentAt;
  String? error;
  String? lessonLabel;

  bool get isTracking => enabled || lessonTracking;

  Future<void> initialize() async {
    if (_initialized) return;
    _initialized = true;
    try {
      final response = await ApiClient.get('/app/student/location-sharing');
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        enabled = data['sharingEnabled'] == true;
        notifyListeners();
        if (enabled) await _startPolling(requireAlwaysPermission: false);
      }
    } catch (exception) {
      error = exception.toString();
      notifyListeners();
    }
    await _refreshLessonTracking();
    _lessonCheckTimer?.cancel();
    _lessonCheckTimer = Timer.periodic(const Duration(seconds: 45), (_) {
      unawaited(_refreshLessonTracking());
    });
  }

  Future<void> stopForLogout() async {
    _timer?.cancel();
    _timer = null;
    _lessonCheckTimer?.cancel();
    _lessonCheckTimer = null;
    _initialized = false;
    enabled = false;
    lessonTracking = false;
    sending = false;
    lastSentAt = null;
    error = null;
    lessonLabel = null;
    notifyListeners();
  }

  Future<void> setEnabled(bool value) async {
    error = null;
    notifyListeners();
    if (value) {
      await _ensureAlwaysPermission();
      final response = await ApiClient.post('/app/student/location-sharing', {
        'enabled': true,
      });
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception('Joylashuv ulashishni yoqib bo‘lmadi');
      }
      enabled = true;
      await _startPolling(requireAlwaysPermission: true);
    } else {
      final response = await ApiClient.post('/app/student/location-sharing', {
        'enabled': false,
      });
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception('Joylashuv ulashishni o‘chirib bo‘lmadi');
      }
      enabled = false;
      if (!lessonTracking) {
        _timer?.cancel();
        _timer = null;
        sending = false;
        lastSentAt = null;
      } else {
        await _startPolling(requireAlwaysPermission: false, lessonMode: true);
      }
    }
    notifyListeners();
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
        await _startPolling(
          requireAlwaysPermission: enabled,
          lessonMode: true,
        );
      } else if (!required && was && !enabled) {
        _timer?.cancel();
        _timer = null;
      } else if (required && _timer == null) {
        await _startPolling(
          requireAlwaysPermission: enabled,
          lessonMode: true,
        );
      }
      notifyListeners();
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

  Future<void> _startPolling({
    required bool requireAlwaysPermission,
    bool lessonMode = false,
  }) async {
    _timer?.cancel();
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
          notifyListeners();
          return;
        }
        await LocationService.ensurePermission(requireFine: true);
      }
    } catch (exception) {
      error = exception.toString().replaceFirst('Exception: ', '');
      notifyListeners();
      return;
    }

    await _ping();
    final interval = lessonTracking ? 10 : 20;
    _timer = Timer.periodic(Duration(seconds: interval), (_) {
      unawaited(_ping());
    });
  }

  Future<void> _ping() async {
    if ((!enabled && !lessonTracking) || sending) return;
    sending = true;
    notifyListeners();
    try {
      final position = await Geolocator.getCurrentPosition(
        locationSettings: LocationService.positionSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: const Duration(seconds: 15),
        ),
      );
      if (position.isMocked) {
        error = 'Soxta GPS aniqlandi. Joylashuv yuborilmadi.';
        return;
      }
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
      } else {
        error = 'Joylashuv serverga yuborilmadi (${response.statusCode})';
      }
    } catch (exception) {
      error = exception.toString().replaceFirst('Exception: ', '');
    } finally {
      sending = false;
      notifyListeners();
    }
  }
}
