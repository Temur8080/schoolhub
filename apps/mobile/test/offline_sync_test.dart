import 'dart:async';

import 'package:avtomaktab_mobile/services/offline_sync.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('parallel syncPending sends each record once and keeps new ones', () async {
    await OfflineSyncService.queueAttendance({'n': 1});
    await OfflineSyncService.queueAttendance({'n': 2});

    final sent = <int>[];
    final gate = Completer<void>();
    Future<bool> fn(Map<String, dynamic> r) async {
      await gate.future;
      sent.add(r['n'] as int);
      return true;
    }

    final a = OfflineSyncService.syncPending(fn);
    final b = OfflineSyncService.syncPending(fn);
    // Sinxron paytida yangi yozuv qo'shiladi — u yo'qolmasligi kerak.
    await OfflineSyncService.queueAttendance({'n': 3});
    gate.complete();
    final results = await Future.wait([a, b]);

    expect(sent, [1, 2]);
    expect(results, [2, 2]);
    final rest = await OfflineSyncService.getPending();
    expect(rest.map((e) => e['n']), [3]);
  });

  test('stops on failure and keeps remaining records', () async {
    await OfflineSyncService.queueAttendance({'n': 1});
    await OfflineSyncService.queueAttendance({'n': 2});
    final n = await OfflineSyncService.syncPending((r) async => r['n'] == 1);
    expect(n, 1);
    expect((await OfflineSyncService.getPending()).map((e) => e['n']), [2]);
  });
}
