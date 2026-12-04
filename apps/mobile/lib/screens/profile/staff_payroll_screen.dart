import 'dart:convert';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/api_client.dart';
import '../../theme/app_colors.dart';
import '../../widgets/dashboard_widgets.dart';
import '../../widgets/empty_state.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/premium_scaffold.dart';


class StaffPayrollScreen extends StatefulWidget {
  const StaffPayrollScreen({super.key});

  @override
  State<StaffPayrollScreen> createState() => _StaffPayrollScreenState();
}

class _StaffPayrollScreenState extends State<StaffPayrollScreen> {
  late int _year;
  late int _month;
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _report;
  List<Map<String, dynamic>> _history = [];
  int _tab = 0;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _year = now.year;
    _month = now.month;
    _load();
  }

  String _timeOf(dynamic iso) {
    if (iso == null) return '—';
    final s = iso.toString();
    if (s.length >= 16) return s.substring(11, 16);
    return s;
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await Future.wait([
        ApiClient.get('/app/payroll/me?year=$_year&month=$_month'),
        ApiClient.get('/app/payroll/me/history?months=12'),
      ]);
      if (!mounted) return;
      final l10n = context.l10n;
      if (res[0].statusCode == 200) {
        _report = jsonDecode(res[0].body) as Map<String, dynamic>;
      } else {
        _error = l10n.reportLoadFailed('${res[0].statusCode}');
      }
      if (res[1].statusCode == 200) {
        final body = jsonDecode(res[1].body) as Map<String, dynamic>;
        _history = List<Map<String, dynamic>>.from(
          (body['items'] as List<dynamic>? ?? []).map(
            (e) => Map<String, dynamic>.from(e as Map),
          ),
        );
      }
    } catch (e) {
      _error = '$e';
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _pickPeriod() async {
    final l10n = context.l10n;
    final now = DateTime.now();
    int y = _year;
    int m = _month;
    final ok = await showModalBottomSheet<bool>(
      context: context,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setLocal) {
            return Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    l10n.pickMonth,
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<int>(
                          initialValue: m,
                          decoration: InputDecoration(labelText: l10n.monthLabel),
                          items: [
                            for (var i = 1; i <= 12; i++)
                              DropdownMenuItem(
                                value: i,
                                child: Text(l10n.monthFull(i)),
                              ),
                          ],
                          onChanged: (v) => setLocal(() => m = v ?? m),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: DropdownButtonFormField<int>(
                          initialValue: y,
                          decoration: InputDecoration(labelText: l10n.yearLabel),
                          items: [
                            for (final yy in [
                              now.year - 1,
                              now.year,
                              now.year + 1,
                            ])
                              DropdownMenuItem(value: yy, child: Text('$yy')),
                          ],
                          onChanged: (v) => setLocal(() => y = v ?? y),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: () => Navigator.pop(ctx, true),
                      child: Text(l10n.show),
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
    if (ok == true && mounted) {
      setState(() {
        _year = y;
        _month = m;
        _tab = 0;
      });
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final calc = _report?['calculation'] as Map<String, dynamic>?;
    final att = _report?['attendance'] as Map<String, dynamic>?;
    final settings = _report?['settings'] as Map<String, dynamic>?;
    final payout = _report?['payout'] as Map<String, dynamic>?;
    final adjustments =
        (_report?['adjustments'] as List<dynamic>? ?? []);
    final daily = (_report?['daily'] as List<dynamic>? ?? []);

    return PremiumScaffold(
      title: l10n.payroll,
      actions: [
        IconButton(
          onPressed: _pickPeriod,
          icon: const Icon(Icons.calendar_month_rounded),
          tooltip: l10n.monthLabel,
        ),
      ],
      body: RefreshIndicator(
        onRefresh: _load,
        color: AppColors.accent,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    '${l10n.monthFull(_month)} $_year',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                ),
                SegmentedButton<int>(
                  segments: [
                    ButtonSegment(value: 0, label: Text(l10n.report)),
                    ButtonSegment(value: 1, label: Text(l10n.history)),
                  ],
                  selected: {_tab},
                  onSelectionChanged: (s) => setState(() => _tab = s.first),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (_loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 48),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_error != null)
              PremiumCard(
                child: EmptyState(
                  icon: Icons.error_outline_rounded,
                  title: l10n.error,
                  subtitle: _error,
                ),
              )
            else if (_tab == 1)
              ..._buildHistory(l10n)
            else ...[
              PremiumCard(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.netSalary,
                      style: TextStyle(
                        color: AppColors.textMuted,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      l10n.formatMoney(calc?['netPay']),
                      style: TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.w800,
                        color: AppColors.accent,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      '${l10n.baseSalaryPrefix}: ${l10n.formatMoney(settings?['baseSalary'])}',
                      style: TextStyle(
                        fontSize: 13,
                        color: AppColors.textMuted,
                      ),
                    ),
                    if (payout != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: (() {
                            final s = '${payout['status']}';
                            if (s == 'PAID') return AppColors.success.withValues(alpha: 0.12);
                            if (s == 'PARTIAL') return const Color(0xFFFFF7ED);
                            return AppColors.danger.withValues(alpha: 0.1);
                          })(),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              l10n.salaryPayoutStatusLabel('${payout['status']}'),
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                color: (() {
                                  final s = '${payout['status']}';
                                  if (s == 'PAID') return AppColors.success;
                                  if (s == 'PARTIAL') return const Color(0xFFB45309);
                                  return AppColors.danger;
                                })(),
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${l10n.salaryPaid}: ${l10n.formatMoney(payout['paidAmount'])} · ${l10n.salaryRemaining}: ${l10n.formatMoney(payout['remainingAmount'])}',
                              style: TextStyle(
                                fontSize: 13,
                                color: AppColors.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 12),
              DashboardDonutChart(
                title: l10n.attendance,
                centerValue: '${att?['attendedDays'] ?? 0}',
                centerLabel: l10n.attendedLabel,
                slices: [
                  DonutSlice(
                    label: l10n.attendedDays,
                    value: ((att?['attendedDays'] as num?)?.toDouble() ?? 0)
                        .clamp(0, double.infinity),
                    color: AppColors.success,
                  ),
                  DonutSlice(
                    label: l10n.absentDays,
                    value: ((att?['absentDays'] as num?)?.toDouble() ?? 0)
                        .clamp(0, double.infinity),
                    color: AppColors.danger,
                  ),
                  if (((att?['expectedDays'] as num?)?.toInt() ?? 0) == 0)
                    DonutSlice(
                      label: l10n.empty,
                      value: 1,
                      color: AppColors.border,
                    ),
                ],
              ),
              const SizedBox(height: 12),
              DashboardKpiGrid(
                items: [
                  DashboardKpi(
                    label: l10n.earned,
                    value: formatSomCompact(
                      (calc?['earnedBase'] as num?)?.toDouble() ?? 0,
                    ),
                    icon: Icons.payments_rounded,
                    color: AppColors.accent,
                    hint: l10n.som,
                  ),
                  DashboardKpi(
                    label: l10n.bonus,
                    value: formatSomCompact(
                      (calc?['bonuses'] as num?)?.toDouble() ?? 0,
                    ),
                    icon: Icons.card_giftcard_rounded,
                    color: AppColors.success,
                    hint: l10n.som,
                  ),
                  DashboardKpi(
                    label: l10n.fine,
                    value: formatSomCompact(
                      (calc?['fines'] as num?)?.toDouble() ?? 0,
                    ),
                    icon: Icons.gavel_rounded,
                    color: AppColors.danger,
                    hint: l10n.som,
                  ),
                  DashboardKpi(
                    label: l10n.latePenalty,
                    value: formatSomCompact(
                      (calc?['latePenalty'] as num?)?.toDouble() ?? 0,
                    ),
                    icon: Icons.schedule_rounded,
                    color: AppColors.warning,
                    hint: l10n.som,
                  ),
                ],
              ),
              const SizedBox(height: 16),
              DashboardSectionHeader(title: l10n.bonusesAndFines),
              if (adjustments.isEmpty)
                PremiumCard(
                  child: EmptyState(
                    icon: Icons.inbox_outlined,
                    title: l10n.noAdjustments,
                    subtitle: l10n.noAdjustmentsHint,
                  ),
                )
              else
                PremiumCard(
                  padding: const EdgeInsets.fromLTRB(14, 8, 14, 8),
                  child: Column(
                    children: [
                      for (final raw in adjustments)
                        Builder(
                          builder: (context) {
                            final a = raw as Map<String, dynamic>;
                            final isBonus = a['type'] == 'BONUS';
                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: Icon(
                                isBonus
                                    ? Icons.add_circle_rounded
                                    : Icons.remove_circle_rounded,
                                color: isBonus
                                    ? AppColors.success
                                    : AppColors.danger,
                              ),
                              title: Text(
                                l10n.formatMoney(a['amount']),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              subtitle: Text(
                                '${isBonus ? l10n.bonus : l10n.fine} · ${a['reason'] ?? ''}',
                              ),
                            );
                          },
                        ),
                    ],
                  ),
                ),
              const SizedBox(height: 16),
              DashboardSectionHeader(title: l10n.dailyCheckInOut),
              if (daily.isEmpty)
                PremiumCard(
                  child: EmptyState(
                    icon: Icons.event_busy_rounded,
                    title: l10n.noAttendanceRecords,
                    subtitle: l10n.noAttendanceHint,
                  ),
                )
              else
                PremiumCard(
                  padding: const EdgeInsets.fromLTRB(14, 8, 14, 8),
                  child: Column(
                    children: [
                      for (final raw in daily)
                        Builder(
                          builder: (context) {
                            final d = raw as Map<String, dynamic>;
                            final lateMin =
                                (d['lateMinutes'] as num?)?.toInt() ?? 0;
                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              dense: true,
                              title: Text(
                                '${d['date']}',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              subtitle: Text(
                                [
                                  '${l10n.cameAt} ${_timeOf(d['checkInAt'])}',
                                  '${l10n.leftAt} ${_timeOf(d['checkOutAt'])}',
                                  if (lateMin > 0) '$lateMin ${l10n.minLate}',
                                  if (d['locationName'] != null)
                                    d['locationName'].toString(),
                                ].join(' · '),
                              ),
                            );
                          },
                        ),
                    ],
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }

  List<Widget> _buildHistory(AppLocalizations l10n) {
    if (_history.isEmpty) {
      return [
        PremiumCard(
          child: EmptyState(
            icon: Icons.history_rounded,
            title: l10n.noHistory,
            subtitle: l10n.noHistoryHint,
          ),
        ),
      ];
    }
    return [
      PremiumCard(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
        child: Column(
          children: [
            for (final h in _history)
              ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                title: Text(
                  '${l10n.monthFull(((h['month'] as num?)?.toInt() ?? 1))} ${h['year']}',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                subtitle: Text(
                  l10n.historyLine(
                    '${h['attendedDays']}',
                    '${h['expectedDays']}',
                    l10n.formatMoney(h['bonuses']),
                  ),
                ),
                trailing: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      l10n.formatMoney(h['netPay']),
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        color: AppColors.accent,
                      ),
                    ),
                    Text(
                      l10n.salaryPayoutStatusLabel('${h['payoutStatus']}'),
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
                onTap: () {
                  setState(() {
                    _year = (h['year'] as num).toInt();
                    _month = (h['month'] as num).toInt();
                    _tab = 0;
                  });
                  _load();
                },
              ),
          ],
        ),
      ),
    ];
  }
}
