import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:geolocator/geolocator.dart';

import 'location_disclosure.dart';

class MockLocationException implements Exception {
  @override
  String toString() =>
      'Soxta joylashuv aniqlandi! Fake GPS ilovasini o\'chiring (masalan: Fake GPS, GPS Joystick) va qayta urinib ko\'ring.';
}

class LocationPermissionException implements Exception {
  final String message;
  LocationPermissionException(this.message);

  @override
  String toString() => message;
}

class LocationService {

  /// Debug/simulator: mock joylashuvni bloklamaymiz (iOS Simulator `isMocked=true` qaytaradi).
  static bool get allowMockLocation => kDebugMode;

  /// Ishlab chiqishdan tashqari soxta GPS deb hisoblanadimi.
  static bool isUntrustedMock(Position pos) =>
      !allowMockLocation && pos.isMocked;

  static bool isUntrustedMockNullable(Position? pos) =>
      pos != null && isUntrustedMock(pos);

  static LocationSettings positionSettings({
    LocationAccuracy accuracy = LocationAccuracy.high,
    Duration? timeLimit,
    int distanceFilter = 0,
  }) {
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return AndroidSettings(
        accuracy: accuracy,
        distanceFilter: distanceFilter,
        timeLimit: timeLimit,
        forceLocationManager: false,
        useMSLAltitude: false,
      );
    }
    return LocationSettings(
      accuracy: accuracy,
      distanceFilter: distanceFilter,
      timeLimit: timeLimit,
    );
  }

  static Future<void> _permissionQueue = Future<void>.value();

  /// Foydalanuvchi shu seansda oshkor qilish oynasini rad etdi — fon/avtomatik
  /// tekshiruvlar oynani qayta-qayta chiqarmasin (har ekranda bezovta qilardi).
  static bool _disclosureDeclined = false;

  /// Foreground location only. Disclosure, then the system dialog with
  /// nothing in between. Background ("always") is not requested.
  /// `interactive: true` — foydalanuvchi o‘zi so‘radi (rad etilgan bo‘lsa ham oyna chiqadi).
  static Future<void> ensurePermission({
    bool requireFine = true,
    bool interactive = false,
  }) {
    final run = _permissionQueue.then((_) => _ensurePermission(requireFine, interactive));
    _permissionQueue = run.catchError((_) {});
    return run;
  }

  static Future<void> _ensurePermission(bool requireFine, bool interactive) async {
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      if (_disclosureDeclined && !interactive) {
        throw LocationPermissionException(
          'Joylashuv ruxsati kerak. Ruxsat bering yoki Sozlamalar → Ilovalar → Avtomaktab dan yoqing.',
        );
      }
      final agreed = await LocationDisclosure.ask();
      if (!agreed) {
        _disclosureDeclined = true;
        throw LocationPermissionException(
          'Joylashuv ruxsati kerak. Ruxsat bering yoki Sozlamalar → Ilovalar → Avtomaktab dan yoqing.',
        );
      }
      _disclosureDeclined = false;
      // Disclosure route is gone. Next frame, then the system dialog.
      await WidgetsBinding.instance.endOfFrame;
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied) {
      throw LocationPermissionException(
        'Joylashuv ruxsati kerak. Ruxsat bering yoki Sozlamalar → Ilovalar → Avtomaktab dan yoqing.',
      );
    }
    if (permission == LocationPermission.deniedForever) {
      throw LocationPermissionException(
        'Joylashuv ruxsati bloklangan. Telefon sozlamalaridan Avtomaktab uchun joylashuvni yoqing.',
      );
    }

    if (requireFine &&
        !kIsWeb &&
        defaultTargetPlatform == TargetPlatform.android) {

      final accuracyStatus = await Geolocator.getLocationAccuracy();
      if (accuracyStatus == LocationAccuracyStatus.reduced) {
        throw LocationPermissionException(
          'Aniq joylashuv kerak. Sozlamalarda Avtomaktab uchun “Aniq joylashuv”ni yoqing.',
        );
      }
    }
  }

  static Future<bool> isMockLocationActive() async {
    if (allowMockLocation) return false;
    try {
      final pos = await tryGetCurrentPosition();
      return isUntrustedMockNullable(pos);
    } catch (_) {
      return false;
    }
  }


  static Future<Position?> tryGetCurrentPosition({
    bool skipPermissionCheck = false,
  }) async {
    final enabled = await Geolocator.isLocationServiceEnabled();
    if (!enabled) {
      throw Exception(
        'GPS o\'chiq. Telefon sozlamalaridan joylashuvni yoqing.',
      );
    }

    if (!skipPermissionCheck) {
      try {
        await ensurePermission();
      } catch (_) {
        rethrow;
      }
    }

    final last = await Geolocator.getLastKnownPosition();
    if (last != null && !isUntrustedMock(last)) {
      final age = DateTime.now().difference(last.timestamp);
      if (age.inSeconds < 45) {
        return last;
      }
    }

    try {
      return await Geolocator.getCurrentPosition(
        locationSettings: positionSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: const Duration(seconds: 12),
        ),
      );
    } catch (_) {
      if (last != null && !isUntrustedMock(last)) return last;
      rethrow;
    }
  }

  static Future<Position> getVerifiedPosition() async {
    final pos = await tryGetCurrentPosition();
    if (pos == null) {
      throw Exception(
        'Joylashuv aniqlanmadi. GPS yoqilganini va ochiq osmon ostida ekanligingizni tekshiring.',
      );
    }
    if (isUntrustedMock(pos)) {
      throw MockLocationException();
    }
    if (pos.accuracy > 50) {
      throw Exception(
        'GPS aniqligi yetarli emas (${pos.accuracy.round()} m). Ochiq joyda kutib qayta urinib ko\'ring',
      );
    }
    return pos;
  }

  static double distanceMeters(
    double lat1,
    double lng1,
    double lat2,
    double lng2,
  ) {
    return Geolocator.distanceBetween(lat1, lng1, lat2, lng2);
  }

  static Future<void> openAppSettings() => Geolocator.openAppSettings();
}
