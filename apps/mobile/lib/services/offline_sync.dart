import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';

class OfflineSyncService {
  static const _pendingKey = 'pending_attendance';

  static Future<void> queueAttendance(Map<String, dynamic> record) async {
    final prefs = await SharedPreferences.getInstance();
    final existing = prefs.getStringList(_pendingKey) ?? [];
    existing.add(jsonEncode(record));
    await prefs.setStringList(_pendingKey, existing);
  }

  static Future<List<Map<String, dynamic>>> getPending() async {
    final prefs = await SharedPreferences.getInstance();
    final items = prefs.getStringList(_pendingKey) ?? [];
    return items.map((e) => jsonDecode(e) as Map<String, dynamic>).toList();
  }

  static Future<void> clearPending() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_pendingKey);
  }

  /// Navbatdagi yozuvlarni tartib bilan yuboradi.
  ///
  /// [syncFn] natijasi:
  /// - `true`  — server qabul qildi (yoki yozuv yaroqsiz, qayta yuborish foydasiz) → navbatdan o'chadi;
  /// - `false` / xato — vaqtinchalik muammo (tarmoq, 5xx) → to'xtaymiz, qolganlari navbatda qoladi.
  ///
  /// Sinxron paytida yangi qo'shilgan yozuvlar yo'qolmaydi: faqat qayta ishlangan
  /// boshlang'ich qism olib tashlanadi.
  static Future<int>? _inFlight;

  /// Bir vaqtda faqat bitta sinxron ishlaydi: parallel chaqiruvlar o‘sha natijani kutadi.
  /// (Aks holda bir xil yozuvlar ikki marta yuboriladi va navbatdan ikki barobar ko‘p o‘chiriladi.)
  static Future<int> syncPending(
    Future<bool> Function(Map<String, dynamic>) syncFn,
  ) {
    final running = _inFlight;
    if (running != null) return running;
    final f = _syncPending(syncFn);
    _inFlight = f;
    return f.whenComplete(() => _inFlight = null);
  }

  static Future<int> _syncPending(
    Future<bool> Function(Map<String, dynamic>) syncFn,
  ) async {
    final pending = await getPending();
    var processed = 0;
    for (final record in pending) {
      bool ok;
      try {
        ok = await syncFn(record);
      } catch (_) {
        ok = false;
      }
      if (!ok) break;
      processed++;
    }
    if (processed > 0) {
      final prefs = await SharedPreferences.getInstance();
      final current = prefs.getStringList(_pendingKey) ?? [];
      final rest = current.length > processed
          ? current.sublist(processed)
          : <String>[];
      if (rest.isEmpty) {
        await prefs.remove(_pendingKey);
      } else {
        await prefs.setStringList(_pendingKey, rest);
      }
    }
    return processed;
  }

  static Future<int> pendingCount() async {
    final prefs = await SharedPreferences.getInstance();
    return (prefs.getStringList(_pendingKey) ?? const []).length;
  }
}
