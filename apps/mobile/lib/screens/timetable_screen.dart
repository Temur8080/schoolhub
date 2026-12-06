import 'dart:convert';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';

/// Haftalik dars jadvali: o‘quvchi — o‘z sinfi, o‘qituvchi — o‘zining darslari (`GET /app/timetable`).
class TimetableScreen extends StatefulWidget {
  const TimetableScreen({super.key, this.apiPath, this.subtitleOverride});

  /// Ota-ona kabineti: farzand endpointi (masalan `/app/parent/children/{id}/grades`).
  final String? apiPath;

  /// Sarlavha ostidagi matn (farzand ismi).
  final String? subtitleOverride;


  @override
  State<TimetableScreen> createState() => _TimetableScreenState();
}

class _TimetableScreenState extends State<TimetableScreen> {
  static const _dayKeys = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];

  bool _loading = true;
  String? _error;
  String _mode = 'none';
  String? _className;
  List<Map<String, dynamic>> _periods = [];
  List<Map<String, dynamic>> _entries = [];
  late int _day;

  @override
  void initState() {
    super.initState();
    final wd = DateTime.now().weekday; // 1 = dushanba … 7 = yakshanba
    _day = wd >= 1 && wd <= 6 ? wd : 1;
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final response = await ApiClient.get(widget.apiPath ?? '/app/timetable');
    if (!mounted) return;
    if (response.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = context.l10n.lessonLoadFailed;
      });
      return;
    }
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    setState(() {
      _mode = body['mode']?.toString() ?? 'none';
      _className = body['className']?.toString();
      _periods = (body['periods'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
      _entries = (body['entries'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
      _loading = false;
    });
  }

  bool get _hasSaturday => _entries.any((e) => e['dayOfWeek'] == 6);

  Color _subjectColor(Map<String, dynamic> e) {
    final hex = (e['subject'] as Map?)?['color']?.toString() ?? '';
    if (hex.length == 7 && hex.startsWith('#')) {
      final v = int.tryParse(hex.substring(1), radix: 16);
      if (v != null) return Color(0xFF000000 | v);
    }
    return AppColors.accent;
  }

  bool _isNow(Map<String, dynamic> period) {
    final now = DateTime.now();
    if (now.weekday != _day) return false;
    int m(String hhmm) {
      final p = hhmm.split(':');
      return (int.tryParse(p[0]) ?? 0) * 60 + (int.tryParse(p.length > 1 ? p[1] : '0') ?? 0);
    }
    final cur = now.hour * 60 + now.minute;
    return m('${period['startTime']}') <= cur && cur < m('${period['endTime']}');
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final subtitle = _mode == 'class'
        ? (_className ?? l10n.timetableNoClass)
        : _mode == 'teacher'
            ? l10n.timetableMyLessons
            : l10n.timetableSubtitle;
    return PremiumScaffold(
      title: l10n.timetableTitle,
      subtitle: subtitle,
      body: _loading
          ? const LoadingView()
          : RefreshIndicator(onRefresh: _load, child: _content(l10n)),
    );
  }

  Widget _content(AppLocalizations l10n) {
    if (_error != null) {
      return ListView(children: [
        const SizedBox(height: 80),
        EmptyState(icon: Icons.error_outline, title: _error!),
      ]);
    }
    if (_mode == 'none') {
      return ListView(children: [
        const SizedBox(height: 80),
        EmptyState(icon: Icons.calendar_month_outlined, title: l10n.timetableNoYear),
      ]);
    }
    if (_mode == 'class' && _className == null) {
      return ListView(children: [
        const SizedBox(height: 80),
        EmptyState(icon: Icons.groups_outlined, title: l10n.timetableNoClass),
      ]);
    }
    final days = _hasSaturday ? 6 : 5;
    final dayEntries = {
      for (final e in _entries.where((e) => e['dayOfWeek'] == _day)) e['periodNumber'] as int: e,
    };
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
      children: [
        SizedBox(
          height: 44,
          child: Row(
            children: List.generate(days, (i) {
              final d = i + 1;
              final selected = d == _day;
              return Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 3),
                  child: ChoiceChip(
                    label: SizedBox(width: double.infinity, child: Text(_dayKeys[i], textAlign: TextAlign.center)),
                    selected: selected,
                    showCheckmark: false,
                    onSelected: (_) => setState(() => _day = d),
                  ),
                ),
              );
            }),
          ),
        ),
        const SizedBox(height: 12),
        if (dayEntries.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 40),
            child: EmptyState(icon: Icons.event_available_outlined, title: l10n.timetableEmptyDay),
          )
        else
          ..._periods.map((p) {
            final e = dayEntries[p['number'] as int];
            if (e == null) return const SizedBox.shrink();
            final subject = (e['subject'] as Map?) ?? {};
            final teacher = e['teacher'] as Map?;
            final room = e['room'] as Map?;
            final group = e['group'] as Map?;
            final color = _subjectColor(e);
            final now = _isNow(p);
            final second = _mode == 'teacher'
                ? '${group?['name'] ?? ''}'
                : (teacher != null ? '${teacher['firstName'] ?? ''} ${teacher['lastName'] ?? ''}'.trim() : l10n.timetableNoTeacher);
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: PremiumCard(
                padding: const EdgeInsets.all(14),
                accentColor: color,
                border: now ? Border.all(color: AppColors.success, width: 2) : null,
                child: Row(
                  children: [
                    SizedBox(
                      width: 64,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${p['number']}', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: color)),
                          Text('${p['startTime']}', style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
                          Text('${p['endTime']}', style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
                        ],
                      ),
                    ),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${subject['name'] ?? ''}',
                                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: AppColors.text),
                                ),
                              ),
                              if (now)
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                  decoration: BoxDecoration(color: AppColors.successSoft, borderRadius: BorderRadius.circular(8)),
                                  child: Text(l10n.timetableNow, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: AppColors.success)),
                                ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            [second, if (room != null) '${room['name']}'].where((s) => s.isNotEmpty).join(' · '),
                            style: TextStyle(fontSize: 13, color: AppColors.textMuted),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }
}
