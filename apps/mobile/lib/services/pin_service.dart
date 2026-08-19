import 'dart:convert';
import 'dart:math';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class PinService {
  static const pinLength = 4;
  static const _storage = FlutterSecureStorage();
  static const _keyHash = 'app_pin_hash';
  static const _keySalt = 'app_pin_salt';

  static Future<bool> hasPin() async {
    final hash = await _storage.read(key: _keyHash);
    final salt = await _storage.read(key: _keySalt);
    return hash != null && salt != null && hash.isNotEmpty && salt.isNotEmpty;
  }

  static Future<void> setPin(String pin) async {
    if (!_isValidPin(pin)) {
      throw ArgumentError('PIN $pinLength raqamdan iborat bo\'lishi kerak');
    }
    final salt = _randomSalt();
    await _storage.write(key: _keySalt, value: salt);
    await _storage.write(key: _keyHash, value: _hash(pin, salt));
  }

  static Future<bool> verifyPin(String pin) async {
    if (!_isValidPin(pin)) return false;
    final salt = await _storage.read(key: _keySalt);
    final hash = await _storage.read(key: _keyHash);
    if (salt == null || hash == null) return false;
    return hash == _hash(pin, salt);
  }

  static Future<void> clearPin() async {
    await _storage.delete(key: _keyHash);
    await _storage.delete(key: _keySalt);
  }

  static bool _isValidPin(String pin) =>
      pin.length == pinLength && RegExp(r'^\d+$').hasMatch(pin);

  static String _randomSalt() {
    final rng = Random.secure();
    final bytes = List<int>.generate(16, (_) => rng.nextInt(256));
    return base64UrlEncode(bytes);
  }

  static String _hash(String pin, String salt) {
    final payload = utf8.encode('$salt::$pin');
    // Keep the hash 32-bit so it works consistently on Flutter web/JS too.
    var h = 0x811c9dc5;
    for (final b in payload) {
      h ^= b;
      h = (h * 0x01000193) & 0xffffffff;
    }
    return h.toRadixString(16).padLeft(8, '0');
  }
}
