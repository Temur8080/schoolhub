import 'dart:convert';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/api_client.dart';
import '../../theme/app_colors.dart';
import '../../widgets/empty_state.dart';
import '../../widgets/loading_view.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/premium_scaffold.dart';
import '../student_standing_screen.dart';

class StaffStudentDisciplineScreen extends StatefulWidget {
  const StaffStudentDisciplineScreen({super.key});

  @override
  State<StaffStudentDisciplineScreen> createState() =>
      _StaffStudentDisciplineScreenState();
}

class _StaffStudentDisciplineScreenState
    extends State<StaffStudentDisciplineScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _students = [];
  String _query = '';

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
    final res = await ApiClient.get('/app/staff/students/standing');
    if (!mounted) return;
    if (res.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = context.l10n.standingLoadFailed;
      });
      return;
    }
    final decoded = jsonDecode(res.body);
    setState(() {
      _students = decoded is List ? decoded.cast<Map<String, dynamic>>() : [];
      _loading = false;
    });
  }

  List<Map<String, dynamic>> get _filtered {
    final q = _query.trim().toLowerCase();
    if (q.isEmpty) return _students;
    return _students.where((s) {
      final name =
          '${s['firstName'] ?? ''} ${s['lastName'] ?? ''} ${s['phone'] ?? ''} ${s['group']?['name'] ?? ''}'
              .toLowerCase();
      return name.contains(q);
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.standingStaffTitle,
      subtitle: l10n.standingStaffSubtitle,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 8),
            child: TextField(
              onChanged: (v) => setState(() => _query = v),
              decoration: InputDecoration(
                hintText: l10n.notifyStudentsSearch,
                prefixIcon: const Icon(Icons.search),
                border: const OutlineInputBorder(),
                isDense: true,
              ),
            ),
          ),
          Expanded(
            child: _loading
                ? const LoadingView()
                : _error != null
                    ? EmptyState(
                        icon: Icons.error_outline,
                        title: _error!,
                        action: TextButton(onPressed: _load, child: Text(l10n.retry)),
                      )
                    : _filtered.isEmpty
                        ? EmptyState(
                            icon: Icons.people_outline,
                            title: l10n.notifyStudentsEmpty,
                          )
                        : RefreshIndicator(
                            onRefresh: _load,
                            color: AppColors.primary,
                            child: ListView.separated(
                              physics: const AlwaysScrollableScrollPhysics(),
                              padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
                              itemCount: _filtered.length,
                              separatorBuilder: (_, _) => const SizedBox(height: 8),
                              itemBuilder: (context, i) {
                                final s = _filtered[i];
                                final score = (s['score'] as num?)?.toInt() ?? 0;
                                final band = '${s['band'] ?? 'ok'}';
                                final color = standingBandColor(band);
                                return PremiumCard(
                                  padding: EdgeInsets.zero,
                                  child: ListTile(
                                    onTap: () async {
                                      await Navigator.push(
                                        context,
                                        MaterialPageRoute(
                                          builder: (_) => StaffStudentStandingDetail(
                                            studentId: '${s['id']}',
                                            name:
                                                '${s['lastName'] ?? ''} ${s['firstName'] ?? ''}'
                                                    .trim(),
                                          ),
                                        ),
                                      );
                                      _load();
                                    },
                                    title: Text(
                                      '${s['lastName'] ?? ''} ${s['firstName'] ?? ''}'.trim(),
                                      style: const TextStyle(fontWeight: FontWeight.w800),
                                    ),
                                    subtitle: Text(
                                      [
                                        s['group']?['name'],
                                        standingBandLabel(l10n, band),
                                      ].whereType<String>().where((x) => x.isNotEmpty).join(' • '),
                                    ),
                                    trailing: Text(
                                      '$score/10',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w900,
                                        color: color,
                                        fontSize: 16,
                                      ),
                                    ),
                                  ),
                                );
                              },
                            ),
                          ),
          ),
        ],
      ),
    );
  }
}

class StaffStudentStandingDetail extends StatefulWidget {
  final String studentId;
  final String name;

  const StaffStudentStandingDetail({
    super.key,
    required this.studentId,
    required this.name,
  });

  @override
  State<StaffStudentStandingDetail> createState() =>
      _StaffStudentStandingDetailState();
}

class _StaffStudentStandingDetailState extends State<StaffStudentStandingDetail> {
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
    final res = await ApiClient.get(
      '/app/staff/students/${widget.studentId}/standing',
    );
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

  Future<void> _issue() async {
    final l10n = context.l10n;
    var kind = 'WARNING';
    var points = 1;
    final reasonCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: Text(l10n.standingIssueTitle),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                SegmentedButton<String>(
                  segments: [
                    ButtonSegment(value: 'WARNING', label: Text(l10n.standingKindWarn)),
                    ButtonSegment(value: 'PENALTY', label: Text(l10n.standingKindPenalty)),
                  ],
                  selected: {kind},
                  onSelectionChanged: (s) => setLocal(() => kind = s.first),
                ),
                if (kind == 'PENALTY') ...[
                  const SizedBox(height: 12),
                  Text(l10n.standingPointsHint, style: TextStyle(color: AppColors.textMuted, fontSize: 13)),
                  Slider(
                    value: points.toDouble(),
                    min: 1,
                    max: 3,
                    divisions: 2,
                    label: '$points',
                    onChanged: (v) => setLocal(() => points = v.round()),
                  ),
                ],
                const SizedBox(height: 8),
                TextField(
                  controller: reasonCtrl,
                  maxLines: 3,
                  decoration: InputDecoration(
                    hintText: l10n.standingReasonHint,
                    border: const OutlineInputBorder(),
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.cancel)),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l10n.save)),
          ],
        ),
      ),
    );
    if (ok != true) return;
    final reason = reasonCtrl.text.trim();
    if (reason.length < 3) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.standingReasonShort)),
      );
      return;
    }
    final res = await ApiClient.post(
      '/app/staff/students/${widget.studentId}/discipline',
      {
        'kind': kind,
        'reason': reason,
        if (kind == 'PENALTY') 'points': points,
      },
    );
    if (!mounted) return;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.standingIssued)),
      );
      _load();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.standingIssueFailed)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final expelled = _data?['expelled'] == true;
    return PremiumScaffold(
      title: widget.name,
      subtitle: l10n.standingStaffSubtitle,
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
                      StandingBody(data: _data!, staffView: true),
                      if (!expelled) ...[
                        const SizedBox(height: 16),
                        FilledButton.icon(
                          onPressed: _issue,
                          icon: const Icon(Icons.gavel_outlined),
                          label: Text(l10n.standingIssueTitle),
                        ),
                      ],
                    ],
                  ),
                ),
    );
  }
}
