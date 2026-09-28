import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/admin_org.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import 'admin_widgets.dart';

class AdminReportsScreen extends StatefulWidget {
  const AdminReportsScreen({super.key});

  @override
  State<AdminReportsScreen> createState() => _AdminReportsScreenState();
}

class _AdminReportsScreenState extends State<AdminReportsScreen> {
  Map<String, dynamic>? _dashboard;
  List<dynamic> _enrollment = [];
  List<dynamic> _workload = [];
  Map<String, dynamic>? _gps;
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
    final now = DateTime.now();
    final from =
        '${now.year}-${now.month.toString().padLeft(2, '0')}-01';
    final to =
        '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    final results = await Future.wait([
      AdminOrg.getJson('/organizations/$orgId/reports/dashboard'),
      AdminOrg.getJson('/organizations/$orgId/reports/enrollment-trend?months=6'),
      AdminOrg.getJson('/organizations/$orgId/reports/workload'),
      AdminOrg.getJson(
        '/organizations/$orgId/reports/gps-summary?from=$from&to=$to',
      ),
    ]);
    if (!mounted) return;
    setState(() {
      if (!results[0].ok) _error = results[0].error;
      _dashboard = results[0].data is Map
          ? Map<String, dynamic>.from(results[0].data as Map)
          : null;
      _enrollment = AdminOrg.asList(results[1].data);
      final wl = results[2].data;
      if (wl is Map) {
        _workload =
            AdminOrg.asList(wl['instructors'] ?? wl['items'] ?? wl['data']);
      } else {
        _workload = AdminOrg.asList(wl);
      }
      _gps = results[3].data is Map
          ? Map<String, dynamic>.from(results[3].data as Map)
          : null;
      _loading = false;
    });
  }

  Map<String, dynamic>? get _gpsSummary {
    final s = _gps?['summary'];
    if (s is Map) return Map<String, dynamic>.from(s);
    return null;
  }

  List<Map<String, dynamic>> get _gpsStaff {
    final list = _gps?['staff'];
    if (list is! List) return const [];
    return list
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final summary = _gpsSummary;
    final period = _gps?['period'] is Map
        ? Map<String, dynamic>.from(_gps!['period'] as Map)
        : null;
    final periodLabel = period != null
        ? '${period['from'] ?? ''} — ${period['to'] ?? ''}'
        : '${_gps?['date'] ?? ''}';

    return AdminPageScaffold(
      title: l10n.adminReportsTitle,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null) AdminErrorBanner(message: _error!),
                  Text(
                    l10n.adminDashboard,
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 8),
                  PremiumCard(
                    padding: const EdgeInsets.all(14),
                    child: Wrap(
                      spacing: 16,
                      runSpacing: 12,
                      children: [
                        for (final e in [
                          (
                            l10n.students,
                            _dashboard?['students'] ??
                                _dashboard?['totalStudents']
                          ),
                          (l10n.statusActive, _dashboard?['activeStudents']),
                          (
                            l10n.groups,
                            _dashboard?['groups'] ??
                                _dashboard?['totalGroups']
                          ),
                          (
                            l10n.adminRevenue,
                            _dashboard?['revenue'] ??
                                _dashboard?['monthRevenue']
                          ),
                        ])
                          SizedBox(
                            width: 140,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${e.$2 ?? '—'}',
                                  style: TextStyle(
                                    fontSize: 18,
                                    fontWeight: FontWeight.w800,
                                    color: AppColors.text,
                                  ),
                                ),
                                Text(
                                  e.$1,
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: AppColors.textMuted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    l10n.adminEnrollmentTrend,
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (_enrollment.isEmpty)
                    Text(
                      l10n.adminNoData,
                      style: TextStyle(color: AppColors.textMuted),
                    )
                  else
                    for (final row in _enrollment.take(6))
                      if (row is Map)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: PremiumCard(
                            padding: const EdgeInsets.all(12),
                            child: Text(
                              '${row['month'] ?? row['label'] ?? ''} — ${row['count'] ?? row['value'] ?? 0}',
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: AppColors.text,
                              ),
                            ),
                          ),
                        ),
                  const SizedBox(height: 16),
                  Text(
                    l10n.adminWorkload,
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (_workload.isEmpty)
                    Text(
                      l10n.adminNoData,
                      style: TextStyle(color: AppColors.textMuted),
                    )
                  else
                    for (final row in _workload.take(10))
                      if (row is Map)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: PremiumCard(
                            padding: const EdgeInsets.all(12),
                            child: Text(
                              '${row['name'] ?? row['instructorName'] ?? '${row['firstName'] ?? ''} ${row['lastName'] ?? ''}'} · ${row['lessons'] ?? row['load'] ?? row['count'] ?? '—'}',
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: AppColors.text,
                              ),
                            ),
                          ),
                        ),
                  const SizedBox(height: 16),
                  Text(
                    l10n.adminGpsReport,
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  if (periodLabel.trim().isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 4, bottom: 8),
                      child: Text(
                        periodLabel,
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.textMuted,
                        ),
                      ),
                    )
                  else
                    const SizedBox(height: 8),
                  PremiumCard(
                    padding: const EdgeInsets.all(14),
                    child: summary == null
                        ? Text(
                            l10n.adminGpsReportEmpty,
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              color: AppColors.text,
                            ),
                          )
                        : Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                l10n.adminGpsDistance(
                                  '${summary['totalDistanceKm'] ?? '—'}',
                                  '${summary['inVehicleDistanceKm'] ?? '—'}',
                                ),
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.text,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                l10n.adminGpsSummaryLine(
                                  '${summary['activeStaff'] ?? 0}',
                                  '${summary['alertsOpen'] ?? 0}',
                                  '${summary['alertsTotal'] ?? 0}',
                                  '${summary['speedingEvents'] ?? 0}',
                                  '${summary['offRouteEvents'] ?? 0}',
                                  '${summary['fuelVisits'] ?? 0}',
                                ),
                                style: TextStyle(
                                  fontSize: 13,
                                  color: AppColors.textMuted,
                                ),
                              ),
                            ],
                          ),
                  ),
                  if (_gpsStaff.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    for (final s in _gpsStaff.take(8))
                      Padding(
                        padding: const EdgeInsets.only(bottom: 6),
                        child: PremiumCard(
                          padding: const EdgeInsets.all(12),
                          child: Text(
                            '${s['firstName'] ?? ''} ${s['lastName'] ?? ''} · '
                            '${s['distanceKm'] ?? 0} km · '
                            'T${s['speedingCount'] ?? 0}/M${s['offRouteCount'] ?? 0}/Y${s['fuelVisitCount'] ?? 0}',
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              color: AppColors.text,
                            ),
                          ),
                        ),
                      ),
                  ],
                ],
              ),
            ),
    );
  }
}
