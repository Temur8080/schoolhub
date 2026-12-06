import 'dart:io' show Platform;

import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';

enum BiometricReadiness { ready, notEnrolled, notSupported }

class BiometricService {
  static const _storage = FlutterSecureStorage();
  static final _auth = LocalAuthentication();

  static Future<bool> canCheckBiometrics() async {
    try {
      return await _auth.canCheckBiometrics;
    } catch (_) {
      return false;
    }
  }

  static Future<BiometricReadiness> checkReadiness() async {
    try {
      final supported = await _auth.isDeviceSupported();
      if (!supported) return BiometricReadiness.notSupported;
      final canCheck = await _auth.canCheckBiometrics;
      final types = await _auth.getAvailableBiometrics();
      if (!canCheck || types.isEmpty) {
        return BiometricReadiness.notEnrolled;
      }
      return BiometricReadiness.ready;
    } catch (_) {
      return BiometricReadiness.notSupported;
    }
  }

  static String friendlyError(Object error) {
    if (error is PlatformException) {
      switch (error.code) {
        case 'NotAvailable':
        case 'NotEnrolled':
          return 'Telefoningizda biometrik qulf yoqilmagan.\n'
              'Sozlamalar → Xavfsizlik → Barmoq izi yoki yuz bilan qulf qo\'ying, keyin qayta urinib ko\'ring.';
        case 'LockedOut':
          return 'Juda ko\'p urinish. 30 soniyadan keyin qayta urinib ko\'ring.';
        case 'PermanentlyLockedOut':
          return 'Biometrika vaqtincha bloklandi. Telefon parolini ishlating.';
        case 'PasscodeNotSet':
          return 'Avval telefon ekran qulfini (PIN/pattern) yoqing: Sozlamalar → Xavfsizlik.';
        default:
          break;
      }
    }
    final msg = error.toString();
    if (msg.contains('Security credentials not available') ||
        msg.contains('NotAvailable')) {
      return 'Telefoningizda biometrik qulf yoqilmagan.\n'
          'Sozlamalar → Xavfsizlik dan barmoq izi yoki yuz qulfini yoqing.';
    }
    if (msg.contains('User canceled') || msg.contains('canceled')) {
      return 'Tasdiqlash bekor qilindi';
    }
    return msg
        .replaceFirst('Exception: ', '')
        .replaceFirst('PlatformException(', '');
  }

  static Future<bool> hasFingerprintHardware() async {
    try {
      final types = await _auth.getAvailableBiometrics();
      if (types.contains(BiometricType.fingerprint)) return true;
      if (Platform.isAndroid &&
          !types.contains(BiometricType.face) &&
          (types.contains(BiometricType.strong) ||
              types.contains(BiometricType.weak))) {
        return true;
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  static Future<bool> authenticateFingerprint({required String reason}) async {
    final readiness = await checkReadiness();
    if (readiness == BiometricReadiness.notSupported) {
      throw PlatformException(
        code: 'NotAvailable',
        message: 'Qurilma biometrikani qo\'llab-quvvatlamaydi',
      );
    }
    if (readiness == BiometricReadiness.notEnrolled) {
      throw PlatformException(
        code: 'NotEnrolled',
        message: 'Biometrik ma\'lumotlar yo\'q',
      );
    }
    try {
      return await _auth.authenticate(
        localizedReason: reason,
        options: const AuthenticationOptions(
          biometricOnly: true,
          stickyAuth: true,
          useErrorDialogs: true,
        ),
      );
    } on PlatformException {
      rethrow;
    }
  }

  static Future<bool> authenticate({required String reason}) async {
    return authenticateFingerprint(reason: reason);
  }

  static Future<void> saveSession(String token, String userJson) async {
    await _storage.write(key: 'token', value: token);
    await _storage.write(key: 'user', value: userJson);
    await _storage.write(key: 'biometric_enabled', value: 'true');
  }

  static Future<bool> hasStoredSession() async {
    final v = await _storage.read(key: 'biometric_enabled');
    final token = await _storage.read(key: 'token');
    return v == 'true' && token != null;
  }

  static Future<Map<String, String>?> loadSession() async {
    final token = await _storage.read(key: 'token');
    final user = await _storage.read(key: 'user');
    if (token == null || user == null) return null;
    return {'token': token, 'user': user};
  }

  static Future<void> clearSession() async {
    await _storage.delete(key: 'token');
    await _storage.delete(key: 'user');
    await _storage.delete(key: 'biometric_enabled');
  }
}
