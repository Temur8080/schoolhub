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

  static Future<int> syncPending(
    Future<void> Function(Map<String, dynamic>) syncFn,
  ) async {
    final pending = await getPending();
    var synced = 0;
    for (final record in pending) {
      try {
        await syncFn(record);
        synced++;
      } catch (_) {
        break;
      }
    }
    if (synced == pending.length) {
      await clearPending();
    }
    return synced;
  }
}
