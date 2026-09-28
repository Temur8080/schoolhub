import 'dart:async';

import 'package:flutter/foundation.dart';

import 'api_client.dart';

/// Web/panel o‘zgarishlari mobil UI da ko‘rinsin:
/// - ilova foreground ga qaytganda
/// - ochiq turgan paytda davriy so‘rov
/// - har safar avval `/app/me` (huquqlar) yangilanadi
class AppRefreshBus extends ChangeNotifier {
  AppRefreshBus._();
  static final AppRefreshBus instance = AppRefreshBus._();

  Timer? _poll;
  DateTime? _lastRequested;
  bool _foreground = true;
  bool _pulling = false;
  int generation = 0;

  void start({Duration interval = const Duration(seconds: 20)}) {
    _poll?.cancel();
    _poll = Timer.periodic(interval, (_) {
      if (_foreground) {
        request(minInterval: const Duration(seconds: 15));
      }
    });
  }

  void stop() {
    _poll?.cancel();
    _poll = null;
  }

  void setForeground(bool value) {
    _foreground = value;
    if (value) {
      request(minInterval: const Duration(seconds: 1));
    }
  }

  void request({Duration minInterval = const Duration(seconds: 5)}) {
    final now = DateTime.now();
    if (_lastRequested != null &&
        now.difference(_lastRequested!) < minInterval) {
      return;
    }
    _lastRequested = now;
    unawaited(_pullAndNotify());
  }

  Future<void> _pullAndNotify() async {
    if (_pulling) return;
    _pulling = true;
    try {
      await ApiClient.refreshUser();
    } catch (_) {
      // Offline / 401 — UI kesh bilan davom etadi
    } finally {
      _pulling = false;
    }
    generation++;
    notifyListeners();
  }
}
