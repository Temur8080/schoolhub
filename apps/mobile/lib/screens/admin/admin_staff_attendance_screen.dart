import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import '../../utils/app_datetime.dart';
import 'admin_widgets.dart';

class AdminStaffAttendanceScreen extends StatefulWidget {
  const AdminStaffAttendanceScreen({super.key});

  @override
  State<AdminStaffAttendanceScreen> createState() =>
      _AdminStaffAttendanceScreenState();
}

class _AdminStaffAttendanceScreenState extends State<AdminStaffAttendanceScreen> {
  Map<String, dynamic>? _dashboard;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final orgId = await AdminOrg.orgId();
    if (!mounted) return;
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    final res = await AdminOrg.getJson(
      '/organizations/$orgId/staff-attendance/dashboard${AdminOrg.branchQuery()}',
    );
    if (!mounted) return;
    if (!res.ok) {
      setState(() {
        _loading = false;
        _error = res.error;
      });
      return;
    }
    setState(() {
      _dashboard = res.data is Map ? Map<String, dynamic>.from(res.data as Map) : null;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final summary = _dashboard?['summary'] as Map?;
    final rows = AdminOrg.asList(_dashboard?['staff'] ?? _dashboard?['items'] ?? _dashboard?['records'])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();

    return AdminPageScaffold(
      title: l10n.adminStaffAttendanceTitle,
      subtitle: l10n.adminStaffAttendanceSubtitle,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null) AdminErrorBanner(message: _error!),
                  if (summary != null)
                    PremiumCard(
                      padding: const EdgeInsets.all(14),
                      child: Wrap(
                        spacing: 16,
                        runSpacing: 8,
                        children: [
                          _kpi(l10n.standingPresent, '${summary['present'] ?? summary['checkedIn'] ?? '—'}'),
                          _kpi(l10n.standingLate, '${summary['late'] ?? '—'}'),
                          _kpi(l10n.adminKpiAbsent, '${summary['absent'] ?? '—'}'),
                          _kpi(l10n.adminKpiTotal, '${summary['total'] ?? rows.length}'),
                        ],
                      ),
                    ),
                  const SizedBox(height: 12),
                  if (rows.isEmpty)
                    AdminEmpty(message: l10n.adminTodayNoData, onRetry: _load)
                  else
                    for (final r in rows)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: PremiumCard(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                () {
                                  final full = r['fullName']?.toString();
                                  if (full != null && full.isNotEmpty) return full;
                                  final direct =
                                      '${r['firstName'] ?? ''} ${r['lastName'] ?? ''}'.trim();
                                  if (direct.isNotEmpty) return direct;
                                  final user = r['user'];
                                  if (user is Map) {
                                    return '${user['firstName'] ?? ''} ${user['lastName'] ?? ''}'.trim();
                                  }
                                  return l10n.staff;
                                }(),
                                style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                () {
                                  final at = AppDateTime.tryParseLocal(
                                    '${r['checkedAt'] ?? r['checkInTime'] ?? r['checkInAt'] ?? ''}',
                                  );
                                  final time = at != null
                                      ? AppDateTime.dateTime(at)
                                      : '${r['checkInTime'] ?? r['checkedAt'] ?? '—'}';
                                  return '${r['status'] ?? r['checkType'] ?? '—'} · $time';
                                }(),
                                style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                              ),
                            ],
                          ),
                        ),
                      ),
                ],
              ),
            ),
    );
  }

  Widget _kpi(String label, String value) {
    return SizedBox(
      width: 70,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(value, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.text)),
          Text(label, style: TextStyle(fontSize: 11, color: AppColors.textMuted)),
        ],
      ),
    );
  }
}
