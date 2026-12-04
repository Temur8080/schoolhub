import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/admin_org.dart';
import '../theme/app_colors.dart';
import '../utils/app_datetime.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import 'admin/admin_widgets.dart';
import '../utils/format_text.dart';

class MechanicDepartureScreen extends StatefulWidget {
  final bool embedded;
  final EdgeInsets contentPadding;

  const MechanicDepartureScreen({
    super.key,
    this.embedded = false,
    this.contentPadding = EdgeInsets.zero,
  });

  @override
  State<MechanicDepartureScreen> createState() =>
      _MechanicDepartureScreenState();
}

class _MechanicDepartureScreenState extends State<MechanicDepartureScreen> {
  List<Map<String, dynamic>> _sessions = [];
  List<Map<String, dynamic>> _candidates = [];
  bool _loading = true;
  bool _busy = false;
  String? _error;
  String _date = '';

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
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    final bq = AdminOrg.branchQuery(leadingAmp: true);
    final res = await AdminOrg.getJson(
      '/organizations/$orgId/bookings/mechanic/departures?date=${Uri.encodeComponent(_today())}$bq',
    );
    if (!mounted) return;
    if (!res.ok) {
      setState(() {
        _loading = false;
        _error = res.error;
      });
      return;
    }
    final data = res.data is Map
        ? Map<String, dynamic>.from(res.data as Map)
        : <String, dynamic>{};
    setState(() {
      _date = data['date']?.toString() ?? _today();
      _sessions = AdminOrg.asList(data['sessions'])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _candidates = AdminOrg.asList(data['swapCandidates'])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _loading = false;
    });
  }

  String _today() {
    final n = DateTime.now();
    return '${n.year.toString().padLeft(4, '0')}-'
        '${n.month.toString().padLeft(2, '0')}-'
        '${n.day.toString().padLeft(2, '0')}';
  }

  String _person(Map? p) {
    if (p == null) return '—';
    final name = '${p['firstName'] ?? ''} ${p['lastName'] ?? ''}'.trim();
    return name.isEmpty ? '—' : name;
  }

  String _timeRange(Map<String, dynamic> s) {
    String fmt(String? iso) {
      final d = AppDateTime.tryParseLocal(iso);
      if (d == null) return '—';
      return AppDateTime.time(d);
    }
    return '${fmt(s['startAt']?.toString())} – ${fmt(s['endAt']?.toString())}';
  }

  void _snack(String msg, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: error ? AppColors.danger : null,
      ),
    );
  }

  Future<void> _swapStudent({
    required Map<String, dynamic> session,
    required Map<String, dynamic> student,
  }) async {
    final l10n = context.l10n;
    final sessionStudentIds = AdminOrg.asList(session['students'])
        .whereType<Map>()
        .map((e) => e['id']?.toString())
        .whereType<String>()
        .toSet();
    final options = _candidates
        .where((c) => !sessionStudentIds.contains(c['id']?.toString()))
        .toList();
    if (options.isEmpty) {
      _snack(l10n.mechanicNoSwapCandidates, error: true);
      return;
    }

    String? selected = options.first['id']?.toString();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setLocal) {
            final bottom = MediaQuery.of(ctx).viewInsets.bottom;
            return Padding(
              padding: EdgeInsets.fromLTRB(20, 16, 20, bottom + 20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    l10n.mechanicSwapTitle,
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    l10n.mechanicSwapSubtitle(_person(student)),
                    style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                  ),
                  const SizedBox(height: 14),
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxHeight: MediaQuery.of(ctx).size.height * 0.45,
                    ),
                    child: ListView.separated(
                      shrinkWrap: true,
                      itemCount: options.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 6),
                      itemBuilder: (_, i) {
                        final c = options[i];
                        final id = c['id']?.toString();
                        final selectedNow = selected == id;
                        return Material(
                          color: selectedNow
                              ? AppColors.accentSoft
                              : AppColors.bg,
                          borderRadius: BorderRadius.circular(12),
                          child: ListTile(
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                            title: Text(
                              _person(c),
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: AppColors.text,
                              ),
                            ),
                            subtitle: Text(
                              [
                                c['phone']?.toString(),
                                (c['group'] as Map?)?['name']?.toString(),
                              ].where((e) => (e ?? '').isNotEmpty).join(' · '),
                              style: TextStyle(
                                fontSize: 12.5,
                                color: AppColors.textMuted,
                              ),
                            ),
                            trailing: selectedNow
                                ? Icon(Icons.check_circle,
                                    color: AppColors.accent)
                                : null,
                            onTap: () => setLocal(() => selected = id),
                          ),
                        );
                      },
                    ),
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: selected == null
                        ? null
                        : () => Navigator.pop(ctx, true),
                    child: Text(l10n.mechanicSwapConfirm),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
    if (ok != true || selected == null) return;

    setState(() => _busy = true);
    final orgId = await AdminOrg.orgId();
    if (!mounted) return;
    if (orgId == null) {
      setState(() => _busy = false);
      return;
    }
    final res = await AdminOrg.postJson(
      '/organizations/$orgId/bookings/mechanic/swap-student',
      {
        'bookingId': student['bookingId'],
        'newStudentId': selected,
      },
    );
    if (!mounted) return;
    setState(() => _busy = false);
    if (!res.ok) {
      _snack(res.error ?? l10n.mechanicSaveFailed, error: true);
      return;
    }
    _snack(l10n.mechanicSwapDone);
    await _load();
  }

  Future<void> _clearDeparture(Map<String, dynamic> session) async {
    final l10n = context.l10n;
    final bookingIds = AdminOrg.asList(session['bookingIds'])
        .map((e) => e.toString())
        .toList();
    if (bookingIds.isEmpty) return;

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.mechanicClearDepartureTitle),
        content: Text(l10n.mechanicClearDepartureBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.mechanicClearDepartureConfirm),
          ),
        ],
      ),
    );
    if (ok != true) return;

    setState(() => _busy = true);
    final orgId = await AdminOrg.orgId();
    if (!mounted) return;
    if (orgId == null) {
      setState(() => _busy = false);
      return;
    }
    final res = await AdminOrg.postJson(
      '/organizations/$orgId/bookings/mechanic/clear-departure',
      {'bookingIds': bookingIds},
    );
    if (!mounted) return;
    setState(() => _busy = false);
    if (!res.ok) {
      _snack(res.error ?? l10n.mechanicSaveFailed, error: true);
      return;
    }
    final data = res.data is Map<String, dynamic>
        ? res.data as Map<String, dynamic>
        : (res.data is Map ? Map<String, dynamic>.from(res.data as Map) : null);
    final assignedInOffice =
        AdminOrg.asList(data?['assignedInOffice']).whereType<Map>().length;
    final extraOfficeStudents =
        AdminOrg.asList(data?['extraOfficeStudents']).whereType<Map>().length;
    if (assignedInOffice > 0 || extraOfficeStudents > 0) {
      _snack(
        l10n.mechanicDepartureAlertSummary(
          assignedInOffice,
          extraOfficeStudents,
        ),
        error: true,
      );
    } else {
      _snack(l10n.mechanicDepartureCleared);
    }
    await _load();
  }

  Widget _sessionCard(AppLocalizations l10n, Map<String, dynamic> session) {
    final cleared = session['departureCleared'] == true;
    final vehicle = session['vehicle'] as Map?;
    final instructor = session['instructor'] as Map?;
    final route = session['route'] as Map?;
    final area = session['practiceArea'] as Map?;
    final alerts = AdminOrg.asList(session['alerts'])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    final history = AdminOrg.asList(session['vehicleHistory'])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    final students = AdminOrg.asList(session['students'])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    final plate = formatPlate(vehicle?['plateNumber']).ifEmpty('—');

    return PremiumCard(
      padding: const EdgeInsets.all(14),
      border: Border.all(
        color: cleared
            ? AppColors.success.withValues(alpha: 0.45)
            : AppColors.border.withValues(alpha: 0.9),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      plate,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 16,
                        color: AppColors.text,
                      ),
                    ),
                    Text(
                      _timeRange(session),
                      style: TextStyle(
                        fontSize: 13,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: (cleared ? AppColors.success : AppColors.warning)
                      .withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  cleared
                      ? l10n.mechanicDepartureAllowed
                      : l10n.mechanicDeparturePending,
                  style: TextStyle(
                    color: cleared ? AppColors.success : AppColors.warning,
                    fontWeight: FontWeight.w700,
                    fontSize: 11.5,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            [
              '${l10n.mechanicAssignInstructor}: ${_person(instructor)}',
              if ((route?['name'] ?? '').toString().isNotEmpty)
                '${l10n.mechanicAssignRoute}: ${route?['name']}',
              if ((area?['name'] ?? '').toString().isNotEmpty)
                '${area?['name']}',
              '${session['occupancy'] ?? students.length}/${session['capacity'] ?? '—'}',
            ].join(' · '),
            style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
          ),
          if (alerts.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(
              l10n.mechanicAlertsTitle,
              style: TextStyle(
                fontWeight: FontWeight.w800,
                color: AppColors.text,
              ),
            ),
            const SizedBox(height: 8),
            ...alerts.map((alert) {
              final severity = alert['severity']?.toString();
              final color = severity == 'warning'
                  ? AppColors.warning
                  : AppColors.accent;
              return Container(
                width: double.infinity,
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  alert['message']?.toString() ?? '',
                  style: TextStyle(
                    color: color,
                    fontWeight: FontWeight.w700,
                    fontSize: 12.5,
                  ),
                ),
              );
            }),
          ],
          const SizedBox(height: 12),
          Text(
            l10n.mechanicAssignedStudents,
            style: TextStyle(
              fontWeight: FontWeight.w800,
              color: AppColors.text,
            ),
          ),
          const SizedBox(height: 8),
          ...students.map((st) {
            final boarded = st['boarded'] == true;
            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppColors.bg,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: AppColors.border.withValues(alpha: 0.8),
                ),
              ),
              child: Row(
                children: [
                  Icon(
                    boarded
                        ? Icons.check_circle_rounded
                        : Icons.person_outline_rounded,
                    size: 20,
                    color: boarded ? AppColors.success : AppColors.textLight,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _person(st),
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: AppColors.text,
                          ),
                        ),
                        Text(
                          [
                            st['phone']?.toString(),
                            (st['group'] as Map?)?['name']?.toString(),
                            boarded
                                ? l10n.mechanicStudentBoarded
                                : l10n.mechanicStudentNotBoarded,
                          ].where((e) => (e ?? '').isNotEmpty).join(' · '),
                          style: TextStyle(
                            fontSize: 12,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (!cleared)
                    TextButton(
                      onPressed: _busy
                          ? null
                          : () => _swapStudent(session: session, student: st),
                      child: Text(l10n.mechanicSwapShort),
                    ),
                ],
              ),
            );
          }),
          if (history.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              l10n.mechanicVehicleHistoryTitle,
              style: TextStyle(
                fontWeight: FontWeight.w800,
                color: AppColors.text,
              ),
            ),
            const SizedBox(height: 8),
            ...history.map((item) {
              final when =
                  AppDateTime.tryParseLocal(item['createdAt']?.toString());
              return Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Text(
                  '${when == null ? '—' : AppDateTime.dateTime(when)} · ${item['message'] ?? ''}',
                  style: TextStyle(
                    fontSize: 12.5,
                    color: AppColors.textMuted,
                  ),
                ),
              );
            }),
          ],
          if (!cleared) ...[
            const SizedBox(height: 4),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: _busy ? null : () => _clearDeparture(session),
                icon: const Icon(Icons.verified_rounded),
                label: Text(l10n.mechanicAllowPractical),
              ),
            ),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final body = _loading
        ? LoadingView(message: l10n.loading)
        : Column(
            children: [
              if (_error != null) AdminErrorBanner(message: _error!),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        l10n.mechanicDeparturesForDate(_date),
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ),
                    IconButton(
                      onPressed: _busy ? null : _load,
                      icon: const Icon(Icons.refresh_rounded),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: _sessions.isEmpty
                    ? AdminEmpty(
                        message: l10n.mechanicNoDepartures,
                        onRetry: _load,
                      )
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: ListView.separated(
                          padding: EdgeInsets.fromLTRB(
                            16,
                            8,
                            16,
                            widget.embedded
                                ? widget.contentPadding.bottom + 24
                                : 24,
                          ),
                          itemCount: _sessions.length,
                          separatorBuilder: (_, _) =>
                              const SizedBox(height: 10),
                          itemBuilder: (_, i) =>
                              _sessionCard(l10n, _sessions[i]),
                        ),
                      ),
              ),
            ],
          );

    if (widget.embedded) {
      return Padding(padding: widget.contentPadding, child: body);
    }

    return AdminPageScaffold(
      title: l10n.mechanicDepartureTitle,
      subtitle: l10n.mechanicDepartureSubtitle,
      body: body,
    );
  }
}
