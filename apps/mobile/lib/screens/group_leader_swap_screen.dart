import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/admin_org.dart';
import '../theme/app_colors.dart';
import '../utils/app_datetime.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import 'admin/admin_widgets.dart';
import '../utils/format_text.dart';

/// Guruh rahbari: kelmagan o‘quvchini dars boshlanishidan oldin almashtirish.
class GroupLeaderSwapScreen extends StatefulWidget {
  final bool embedded;
  final EdgeInsets contentPadding;

  const GroupLeaderSwapScreen({
    super.key,
    this.embedded = false,
    this.contentPadding = EdgeInsets.zero,
  });

  @override
  State<GroupLeaderSwapScreen> createState() => _GroupLeaderSwapScreenState();
}

class _GroupLeaderSwapScreenState extends State<GroupLeaderSwapScreen> {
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
      '/organizations/$orgId/bookings/group-leader/swaps?date=${Uri.encodeComponent(_today())}$bq',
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
    final name = '${p['lastName'] ?? ''} ${p['firstName'] ?? ''}'.trim();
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
    final groupId = student['groupId']?.toString() ??
        (student['group'] as Map?)?['id']?.toString();
    final options = _candidates.where((c) {
      final id = c['id']?.toString();
      if (id == null || sessionStudentIds.contains(id)) return false;
      if (groupId == null || groupId.isEmpty) return true;
      final cg = (c['group'] as Map?)?['id']?.toString();
      return cg == groupId;
    }).toList();
    if (options.isEmpty) {
      _snack(l10n.groupLeaderNoSwapCandidates, error: true);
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
                    l10n.groupLeaderSwapTitle,
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    l10n.groupLeaderSwapSubtitle(_person(student)),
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
                    child: Text(l10n.groupLeaderSwapConfirm),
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
      '/organizations/$orgId/bookings/group-leader/swap-student',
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
    _snack(l10n.groupLeaderSwapDone);
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final body = _loading
        ? const LoadingView()
        : _error != null
            ? AdminEmpty(message: _error!, onRetry: _load)
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(
                  padding: widget.contentPadding +
                      const EdgeInsets.fromLTRB(16, 8, 16, 24),
                  children: [
                    Text(
                      l10n.groupLeaderSwapScreenTitle,
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                        color: AppColors.text,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      l10n.groupLeaderSwapHint(_date),
                      style: TextStyle(
                        fontSize: 13,
                        color: AppColors.textMuted,
                      ),
                    ),
                    const SizedBox(height: 14),
                    if (_sessions.isEmpty)
                      PremiumCard(
                        child: Text(
                          l10n.groupLeaderSwapEmpty,
                          style: TextStyle(color: AppColors.textMuted),
                        ),
                      )
                    else
                      ..._sessions.map((session) {
                        final students = AdminOrg.asList(session['students'])
                            .whereType<Map>()
                            .map((e) => Map<String, dynamic>.from(e))
                            .toList();
                        final plate = formatPlate(
                          (session['vehicle'] as Map?)?['plateNumber'],
                        ).ifEmpty('—');
                        final instructor = _person(
                          session['instructor'] as Map?,
                        );
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: PremiumCard(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Text(
                                  _timeRange(session),
                                  style: TextStyle(
                                    fontWeight: FontWeight.w800,
                                    color: AppColors.text,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  '$plate · $instructor',
                                  style: TextStyle(
                                    fontSize: 13,
                                    color: AppColors.textMuted,
                                  ),
                                ),
                                const SizedBox(height: 10),
                                ...students.map((st) {
                                  return Padding(
                                    padding: const EdgeInsets.only(bottom: 8),
                                    child: Row(
                                      children: [
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                _person(st),
                                                style: TextStyle(
                                                  fontWeight: FontWeight.w700,
                                                  color: AppColors.text,
                                                ),
                                              ),
                                              Text(
                                                (st['group']
                                                            as Map?)?['name']
                                                        ?.toString() ??
                                                    '',
                                                style: TextStyle(
                                                  fontSize: 12,
                                                  color: AppColors.textMuted,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        TextButton(
                                          onPressed: _busy
                                              ? null
                                              : () => _swapStudent(
                                                    session: session,
                                                    student: st,
                                                  ),
                                          child: Text(l10n.groupLeaderSwapAction),
                                        ),
                                      ],
                                    ),
                                  );
                                }),
                              ],
                            ),
                          ),
                        );
                      }),
                  ],
                ),
              );

    if (widget.embedded) return body;
    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: Text(l10n.groupLeaderSwapScreenTitle),
        actions: [
          IconButton(
            onPressed: _busy ? null : _load,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: body,
    );
  }
}
