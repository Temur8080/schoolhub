import 'dart:convert';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../utils/app_datetime.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';

Color standingBandColor(String band) {
  switch (band) {
    case 'expelled':
    case 'danger':
      return AppColors.danger;
    case 'watch':
      return AppColors.warning;
    default:
      return AppColors.success;
  }
}

String standingBandLabel(AppLocalizations l10n, String band) {
  switch (band) {
    case 'expelled':
      return l10n.standingBandExpelled;
    case 'danger':
      return l10n.standingBandDanger;
    case 'watch':
      return l10n.standingBandWatch;
    default:
      return l10n.standingBandOk;
  }
}

String standingEventLabel(AppLocalizations l10n, String type) {
  switch (type) {
    case 'ABSENCE':
      return l10n.standingEventAbsence;
    case 'LATE_BATCH':
      return l10n.standingEventLate;
    case 'LATE_PAYMENT_WARNING':
      return l10n.standingEventPayWarn;
    case 'LATE_PAYMENT':
      return l10n.standingEventPay;
    case 'MANUAL_WARNING':
      return l10n.standingEventWarn;
    case 'MANUAL_PENALTY':
      return l10n.standingEventPenalty;
    case 'EXPULSION':
      return l10n.standingEventExpel;
    default:
      return type;
  }
}

class StudentStandingScreen extends StatefulWidget {
  const StudentStandingScreen({super.key});

  @override
  State<StudentStandingScreen> createState() => _StudentStandingScreenState();
}

class _StudentStandingScreenState extends State<StudentStandingScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _data;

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
    final res = await ApiClient.get('/app/student/standing');
    if (!mounted) return;
    if (res.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = context.l10n.standingLoadFailed;
      });
      return;
    }
    setState(() {
      _data = jsonDecode(res.body) as Map<String, dynamic>;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.standingTitle,
      subtitle: l10n.standingSubtitle,
      body: _loading
          ? const LoadingView()
          : _error != null
              ? EmptyState(
                  icon: Icons.error_outline,
                  title: _error!,
                  action: TextButton(onPressed: _load, child: Text(l10n.retry)),
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  color: AppColors.primary,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
                    children: [
                      StandingBody(data: _data!),
                    ],
                  ),
                ),
    );
  }
}

class StandingBody extends StatelessWidget {
  final Map<String, dynamic> data;
  final bool staffView;

  const StandingBody({super.key, required this.data, this.staffView = false});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final score = (data['score'] as num?)?.toInt() ?? 0;
    final maxScore = (data['maxScore'] as num?)?.toInt() ?? 10;
    final remaining = (data['remaining'] as num?)?.toInt() ?? 0;
    final band = '${data['band'] ?? 'ok'}';
    final expelled = data['expelled'] == true;
    final color = standingBandColor(band);
    final att = data['attendance'] as Map<String, dynamic>? ?? {};
    final pay = data['payments'] as Map<String, dynamic>? ?? {};
    final planned = (att['planned'] as num?)?.toInt() ?? 0;
    final attended = (att['attended'] as num?)?.toInt() ?? 0;
    final events = (data['events'] as List<dynamic>? ?? [])
        .cast<Map<String, dynamic>>();
    final overdue = (pay['overdue'] as List<dynamic>? ?? [])
        .cast<Map<String, dynamic>>();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        PremiumCard(
          padding: const EdgeInsets.all(16),
          child: Column(
            children: [
              Text(
                l10n.standingScoreTitle,
                style: TextStyle(
                  color: AppColors.textMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                '$score / $maxScore',
                style: TextStyle(
                  fontSize: 36,
                  fontWeight: FontWeight.w900,
                  color: color,
                ),
              ),
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  standingBandLabel(l10n, band),
                  style: TextStyle(
                    color: color,
                    fontWeight: FontWeight.w800,
                    fontSize: 13,
                  ),
                ),
              ),
              const SizedBox(height: 10),
              ClipRRect(
                borderRadius: BorderRadius.circular(6),
                child: LinearProgressIndicator(
                  value: (score / maxScore).clamp(0, 1),
                  minHeight: 8,
                  color: color,
                  backgroundColor: AppColors.border,
                ),
              ),
              const SizedBox(height: 10),
              Text(
                expelled
                    ? (data['expelReason']?.toString() ?? l10n.standingExpelledHint)
                    : remaining == 0
                        ? l10n.standingExpelledHint
                        : l10n.standingRemaining(remaining),
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: expelled ? AppColors.danger : AppColors.textMuted,
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        PremiumCard(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                l10n.standingAttendance,
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
              ),
              const SizedBox(height: 8),
              Text(
                l10n.standingAttendanceHint(attended, planned),
                style: TextStyle(color: AppColors.textMuted, fontSize: 13),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  _stat(l10n.standingPresent, '${att['present'] ?? 0}', AppColors.success),
                  _stat(l10n.standingLate, '${att['late'] ?? 0}', AppColors.warning),
                  _stat(l10n.standingAbsent, '${att['absent'] ?? 0}', AppColors.danger),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        PremiumCard(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                l10n.standingPayments,
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
              ),
              const SizedBox(height: 8),
              Text(
                l10n.standingDebt(l10n.formatMoney(pay['debt'])),
                style: TextStyle(
                  color: ((pay['debt'] as num?) ?? 0) > 0
                      ? AppColors.danger
                      : AppColors.textMuted,
                  fontWeight: FontWeight.w700,
                  fontSize: 13,
                ),
              ),
              if (overdue.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  l10n.standingOverdue(overdue.length),
                  style: TextStyle(
                    color: AppColors.warning,
                    fontWeight: FontWeight.w700,
                    fontSize: 13,
                  ),
                ),
                const SizedBox(height: 6),
                ...overdue.take(5).map((row) {
                  final due = AppDateTime.tryParseLocal('${row['dueDate']}');
                  return Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      '${l10n.formatMoney(row['amount'])} • ${due == null ? '—' : AppDateTime.date(due)} (${l10n.standingDaysOverdue((row['daysOverdue'] as num?)?.toInt() ?? 0)})',
                      style: TextStyle(color: AppColors.textMuted, fontSize: 12),
                    ),
                  );
                }),
              ],
            ],
          ),
        ),
        const SizedBox(height: 12),
        Text(
          l10n.standingHistory,
          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
        ),
        const SizedBox(height: 8),
        if (events.isEmpty)
          PremiumCard(
            child: EmptyState(
              icon: Icons.check_circle_outline,
              title: l10n.standingHistoryEmpty,
            ),
          )
        else
          ...events.map((e) {
            final revoked = e['revokedAt'] != null;
            final pts = (e['points'] as num?)?.toInt() ?? 0;
            final at = AppDateTime.tryParseLocal('${e['createdAt']}');
            final issuer = e['issuedBy'] as Map<String, dynamic>?;
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: PremiumCard(
                padding: const EdgeInsets.all(14),
                child: Opacity(
                  opacity: revoked ? 0.55 : 1,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              standingEventLabel(l10n, '${e['type']}'),
                              style: const TextStyle(fontWeight: FontWeight.w800),
                            ),
                          ),
                          Text(
                            pts > 0 ? '+$pts' : l10n.standingZeroPoints,
                            style: TextStyle(
                              fontWeight: FontWeight.w800,
                              color: pts > 0 ? AppColors.danger : AppColors.textMuted,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${e['reason'] ?? ''}',
                        style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        [
                          if (at != null) AppDateTime.dateTime(at),
                          if (issuer != null)
                            '${issuer['firstName'] ?? ''} ${issuer['lastName'] ?? ''}'.trim(),
                          if (revoked) l10n.standingRevoked,
                        ].where((s) => s.isNotEmpty).join(' • '),
                        style: TextStyle(
                          color: AppColors.textMuted,
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          }),
        if (!staffView) ...[
          const SizedBox(height: 8),
          Text(
            l10n.standingRulesHint,
            style: TextStyle(color: AppColors.textMuted, fontSize: 12, height: 1.4),
          ),
        ],
      ],
    );
  }

  Widget _stat(String label, String value, Color color) {
    return Expanded(
      child: Column(
        children: [
          Text(
            value,
            style: TextStyle(fontWeight: FontWeight.w900, fontSize: 18, color: color),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 11, color: AppColors.textMuted, fontWeight: FontWeight.w600),
          ),
        ],
      ),
    );
  }
}
