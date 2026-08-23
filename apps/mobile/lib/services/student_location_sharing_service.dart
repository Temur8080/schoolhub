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

  bool get isTracking => lessonTracking && _stream != null;

  Future<void> initialize() async {
    if (_initialized) return;
    _initialized = true;
    await _refreshLessonTracking();
    _lessonCheckTimer?.cancel();
    _lessonCheckTimer = Timer.periodic(const Duration(seconds: 45), (_) {
      unawaited(_refreshLessonTracking());
    });
  }

  /// Dars oynasida GPS yoqiladi; darsdan tashqari o‘chiq.
  Future<void> ensureMandatory() async {
    error = null;
    _notifyUi(force: true);
    await _refreshLessonTracking();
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
      enabled = required;
      lessonLabel = required
          ? (name?.isNotEmpty == true
              ? 'Dars GPS: $name'
              : 'Dars davomida GPS yoqilgan')
          : 'GPS faqat dars vaqtida';
      if (required) {
        await _startTracking(
          requireAlwaysPermission: false,
          lessonMode: true,
        );
      } else {
        await _stopTracking();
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
          if (LocationService.isUntrustedMock(pos)) return;
          unawaited(_post(pos));
        },
        onError: (_) {},
        cancelOnError: false,
      );
    } catch (_) {}

    unawaited(_pingOnce());
  }

  Future<void> _pingOnce() async {
    if (!lessonTracking || sending) return;
    try {
      final position = await LocationService.tryGetCurrentPosition(
        skipPermissionCheck: true,
      );
      if (position == null || LocationService.isUntrustedMock(position)) return;
      await _post(position);
    } catch (_) {}
  }

  Future<void> _post(Position position) async {
    if (!lessonTracking || sending) return;
    sending = true;
    try {
      final response = await ApiClient.post('/app/student/location', {
        'lat': position.latitude,
        'lng': position.longitude,
        'accuracyMeters': position.accuracy,
        'recordedAt': position.timestamp.toUtc().toIso8601String(),
        'isMocked': LocationService.isUntrustedMock(position),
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
    if (error != null && error != _lastErrorShown) {
      _lastErrorShown = error;
      _lastUiNotifyAt = DateTime.now();
      notifyListeners();
      return;
    }
    final last = _lastUiNotifyAt;
    if (last != null &&
        DateTime.now().difference(last) < const Duration(seconds: 20)) {
      return;
    }
    _lastUiNotifyAt = DateTime.now();
    notifyListeners();
  }
}
