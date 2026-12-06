import 'dart:convert';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';
import 'attendance_screen.dart' show gradeColor;

/// O‘quvchi baholari: fan bo‘yicha dars baholari, o‘rtacha, chorak va yillik (`GET /app/grades`).
class GradesScreen extends StatefulWidget {
  const GradesScreen({super.key, this.apiPath, this.subtitleOverride});

  /// Ota-ona kabineti: farzand endpointi (masalan `/app/parent/children/{id}/grades`).
  final String? apiPath;

  /// Sarlavha ostidagi matn (farzand ismi).
  final String? subtitleOverride;


  @override
  State<GradesScreen> createState() => _GradesScreenState();
}

class _GradesScreenState extends State<GradesScreen> {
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
    final res = await ApiClient.get(widget.apiPath ?? '/app/grades');
    if (!mounted) return;
    if (res.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = ApiClient.messageFromBody(res.body) ?? context.l10n.lessonLoadFailed;
      });
      return;
    }
    setState(() {
      _data = jsonDecode(res.body) as Map<String, dynamic>;
      _loading = false;
    });
  }

  Color _subjectColor(Map<String, dynamic>? subject) {
    final hex = subject?['color']?.toString() ?? '';
    if (hex.length == 7 && hex.startsWith('#')) {
      final v = int.tryParse(hex.substring(1), radix: 16);
      if (v != null) return Color(0xFF000000 | v);
    }
    return AppColors.accent;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final year = (_data?['year'] as Map?)?['name']?.toString() ?? '';
    return PremiumScaffold(
      title: l10n.gradesTitle,
      subtitle: widget.subtitleOverride ?? (year.isEmpty ? l10n.gradesSubtitle : year),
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
    final terms = (_data?['terms'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    final subjects = (_data?['subjects'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    final avg = _data?['average'];
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
      children: [
        PremiumCard(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Icon(Icons.grade_outlined, color: AppColors.primary),
              const SizedBox(width: 12),
              Expanded(
                child: Text(l10n.gradesAverage, style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text)),
              ),
              Text(
                avg == null ? '—' : '$avg',
                style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: AppColors.primary),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (subjects.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 40),
            child: EmptyState(icon: Icons.menu_book_outlined, title: l10n.gradesEmpty),
          ),
        for (final row in subjects) ...[
          _subjectCard(l10n, row, terms),
          const SizedBox(height: 10),
        ],
      ],
    );
  }

  Widget _subjectCard(AppLocalizations l10n, Map<String, dynamic> row, List<Map<String, dynamic>> terms) {
    final subject = row['subject'] as Map<String, dynamic>?;
    final grades = (row['grades'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
    final finals = (row['finals'] as Map?)?.cast<String, dynamic>() ?? const {};
    final avg = row['average'];
    return PremiumCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 4,
                height: 20,
                decoration: BoxDecoration(color: _subjectColor(subject), borderRadius: BorderRadius.circular(2)),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  subject?['name']?.toString() ?? '',
                  style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                ),
              ),
              Text(
                avg == null ? '—' : '$avg',
                style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.textMuted),
              ),
            ],
          ),
          const SizedBox(height: 8),
          if (grades.isEmpty)
            Text('—', style: TextStyle(color: AppColors.textMuted))
          else
            Wrap(
              spacing: 4,
              runSpacing: 4,
              children: [
                for (final g in grades.take(40)) _badge((g['value'] as num).toInt(), g['kind'] == 'CONTROL'),
              ],
            ),
          const SizedBox(height: 10),
          Row(
            children: [
              for (final t in terms) _final(l10n.gradesTermShort((t['number'] as num).toInt()), finals['${t['number']}']),
              _final(l10n.gradesYear, finals['0']),
            ],
          ),
        ],
      ),
    );
  }

  Widget _badge(int value, bool control) => Container(
        width: 28,
        height: 28,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: gradeColor(value).withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(7),
          border: Border.all(color: control ? gradeColor(value) : Colors.transparent, width: 1.5),
        ),
        child: Text('$value', style: TextStyle(fontWeight: FontWeight.w800, color: gradeColor(value))),
      );

  Widget _final(String label, dynamic value) => Expanded(
        child: Column(
          children: [
            Text(label, style: TextStyle(fontSize: 11, color: AppColors.textMuted)),
            const SizedBox(height: 2),
            Text(
              value == null ? '—' : '$value',
              style: TextStyle(
                fontWeight: FontWeight.w800,
                color: value is num ? gradeColor(value.toInt()) : AppColors.textMuted,
              ),
            ),
          ],
        ),
      );
}
