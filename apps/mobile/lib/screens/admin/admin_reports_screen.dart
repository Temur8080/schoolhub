import 'package:flutter/material.dart';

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
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = 'Tashkilot topilmadi';
      });
      return;
    }
    final results = await Future.wait([
      AdminOrg.getJson('/organizations/$orgId/reports/dashboard'),
      AdminOrg.getJson('/organizations/$orgId/reports/enrollment-trend?months=6'),
      AdminOrg.getJson('/organizations/$orgId/reports/workload'),
      AdminOrg.getJson('/organizations/$orgId/reports/gps-summary'),
    ]);
    if (!mounted) return;
    setState(() {
      if (!results[0].ok) _error = results[0].error;
      _dashboard = results[0].data is Map ? Map<String, dynamic>.from(results[0].data as Map) : null;
      _enrollment = AdminOrg.asList(results[1].data);
      final wl = results[2].data;
      if (wl is Map) {
        _workload = AdminOrg.asList(wl['instructors'] ?? wl['items'] ?? wl['data']);
      } else {
        _workload = AdminOrg.asList(wl);
      }
      _gps = results[3].data is Map ? Map<String, dynamic>.from(results[3].data as Map) : null;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    return AdminPageScaffold(
      title: 'Hisobotlar',
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null) AdminErrorBanner(message: _error!),
                  Text('Dashboard', style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                  const SizedBox(height: 8),
                  PremiumCard(
                    padding: const EdgeInsets.all(14),
                    child: Wrap(
                      spacing: 16,
                      runSpacing: 12,
                      children: [
                        for (final e in [
                          ('O\'quvchilar', _dashboard?['students'] ?? _dashboard?['totalStudents']),
                          ('Faol', _dashboard?['activeStudents']),
                          ('Guruhlar', _dashboard?['groups'] ?? _dashboard?['totalGroups']),
                          ('Daromad', _dashboard?['revenue'] ?? _dashboard?['monthRevenue']),
                        ])
                          SizedBox(
                            width: 140,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('${e.$2 ?? '—'}', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.text)),
                                Text(e.$1, style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
                              ],
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text('Qabul tendensiyasi', style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                  const SizedBox(height: 8),
                  if (_enrollment.isEmpty)
                    Text('Ma\'lumot yo\'q', style: TextStyle(color: AppColors.textMuted))
                  else
                    for (final row in _enrollment.take(6))
                      if (row is Map)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: PremiumCard(
                            padding: const EdgeInsets.all(12),
                            child: Text(
                              '${row['month'] ?? row['label'] ?? ''} — ${row['count'] ?? row['value'] ?? 0}',
                              style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                            ),
                          ),
                        ),
                  const SizedBox(height: 16),
                  Text('Yuklama', style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                  const SizedBox(height: 8),
                  if (_workload.isEmpty)
                    Text('Ma\'lumot yo\'q', style: TextStyle(color: AppColors.textMuted))
                  else
                    for (final row in _workload.take(10))
                      if (row is Map)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: PremiumCard(
                            padding: const EdgeInsets.all(12),
                            child: Text(
                              '${row['name'] ?? row['instructorName'] ?? '${row['firstName'] ?? ''} ${row['lastName'] ?? ''}'} · ${row['lessons'] ?? row['load'] ?? row['count'] ?? '—'}',
                              style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                            ),
                          ),
                        ),
                  const SizedBox(height: 16),
                  Text('GPS kunlik', style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text)),
                  const SizedBox(height: 8),
                  PremiumCard(
                    padding: const EdgeInsets.all(14),
                    child: Text(
                      _gps == null
                          ? 'GPS hisobot yo\'q'
                          : 'Masofa: ${_gps!['totalDistanceKm'] ?? _gps!['distanceKm'] ?? '—'} km · '
                              'Hodisalar: ${_gps!['events'] ?? _gps!['alertCount'] ?? '—'}',
                      style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}
