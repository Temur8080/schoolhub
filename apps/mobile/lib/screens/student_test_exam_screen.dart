import 'dart:convert';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_scaffold.dart';

class StudentTestExamScreen extends StatefulWidget {
  const StudentTestExamScreen({super.key, this.mode = 'mock', this.count = 20});

  final String mode;
  final int count;

  @override
  State<StudentTestExamScreen> createState() => _StudentTestExamScreenState();
}

class _StudentTestExamScreenState extends State<StudentTestExamScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _questions = [];
  final Map<String, int> _answers = {};
  int _index = 0;
  bool _submitting = false;
  Map<String, dynamic>? _result;
  DateTime? _startedAt;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
      _result = null;
      _answers.clear();
      _index = 0;
    });
    final path = widget.mode == 'dyhxx'
        ? '/lms/dyhxx-simulator'
        : '/lms/mock-exam?count=${widget.count}';
    final res = await ApiClient.get(path);
    if (!mounted) return;
    if (res.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = context.l10n.examLoadFailed;
      });
      return;
    }
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final list = (data['questions'] as List<dynamic>? ?? [])
        .cast<Map<String, dynamic>>();
    setState(() {
      _questions = list;
      _loading = false;
      _startedAt = DateTime.now();
    });
  }

  List<String> _optionsOf(Map<String, dynamic> q) {
    final raw = q['options'];
    if (raw is List) {
      return raw.map((e) => '$e').toList();
    }
    if (raw is Map) {
      final entries = raw.entries.toList()
        ..sort((a, b) => a.key.toString().compareTo(b.key.toString()));
      return entries.map((e) => '${e.value}').toList();
    }
    return const [];
  }

  /// Butun topshirish jarayoni (dialog ham) davomida qayta kirishni bloklaydi.
  bool _submitFlow = false;

  Future<void> _submit() async {
    if (_submitFlow || _submitting) return;
    _submitFlow = true;
    try {
      await _submitInner();
    } finally {
      _submitFlow = false;
    }
  }

  Future<void> _submitInner() async {
    final l10n = context.l10n;
    final user = await ApiClient.getUser();
    if (!mounted) return;
    final studentId = user?['studentId'];
    if (studentId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.examProfileNotFound)),
      );
      return;
    }
    if (_answers.length < _questions.length) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(l10n.examIncompleteTitle),
          content: Text(
            l10n.examIncompleteBody(_answers.length, _questions.length),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text(l10n.examContinue),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(l10n.examSubmit),
            ),
          ],
        ),
      );
      if (!mounted || ok != true) return;
    }

    setState(() => _submitting = true);
    final duration = _startedAt == null
        ? null
        : DateTime.now().difference(_startedAt!).inSeconds;
    final res = await ApiClient.post('/lms/students/$studentId/test', {
      'questionIds': _questions.map((q) => q['id']).toList(),
      'answers': _answers,
      'durationSec': duration,
    });
    if (!mounted) return;
    setState(() => _submitting = false);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      setState(() => _result = jsonDecode(res.body) as Map<String, dynamic>);
      return;
    }
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(l10n.examSubmitFailed)));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final title =
        widget.mode == 'dyhxx' ? l10n.studentDyhxxTrainer : l10n.studentMockExam;
    return PremiumScaffold(
      title: title,
      subtitle: _result != null
          ? l10n.examResult
          : _questions.isEmpty
          ? l10n.loading
          : l10n.examProgressSubtitle(
              _index + 1,
              _questions.length,
              _answers.length,
            ),
      body: _loading
          ? LoadingView(message: l10n.examLoadingQuestions)
          : _error != null
          ? EmptyState(
              icon: Icons.error_outline_rounded,
              title: _error!,
              subtitle: l10n.examTryAgainHint,
              action: FilledButton(
                onPressed: _load,
                child: Text(l10n.retry),
              ),
            )
          : _result != null
          ? _buildResult()
          : _questions.isEmpty
          ? EmptyState(
              icon: Icons.quiz_outlined,
              title: l10n.examNoQuestions,
            )
          : _buildExam(),
    );
  }

  Widget _buildResult() {
    final l10n = context.l10n;
    final score = _result?['score'] as int? ?? 0;
    final total = _result?['total'] as int? ?? _questions.length;
    final passed = _result?['passed'] == true;
    final pct = total == 0 ? 0 : ((score / total) * 100).round();
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
      children: [
        Container(
          padding: const EdgeInsets.all(28),
          decoration: BoxDecoration(
            color: passed ? AppColors.successSoft : AppColors.dangerSoft,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(
              color: (passed ? AppColors.success : AppColors.danger)
                  .withValues(alpha: 0.25),
            ),
          ),
          child: Column(
            children: [
              Icon(
                passed ? Icons.check_circle_rounded : Icons.cancel_rounded,
                size: 56,
                color: passed ? AppColors.success : AppColors.danger,
              ),
              const SizedBox(height: 12),
              Text(
                passed ? l10n.examPassed : l10n.examNotPassed,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w800,
                  color: passed ? AppColors.success : AppColors.danger,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                '$score / $total · $pct%',
                style: TextStyle(
                  fontSize: 28,
                  fontWeight: FontWeight.w800,
                  color: AppColors.text,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                l10n.examPassThreshold,
                style: TextStyle(color: AppColors.textMuted, fontSize: 13),
              ),
            ],
          ),
        ),
        const SizedBox(height: 20),
        FilledButton(onPressed: _load, child: Text(l10n.examRetake)),
        const SizedBox(height: 10),
        OutlinedButton(
          onPressed: () => Navigator.pop(context),
          child: Text(l10n.examBack),
        ),
      ],
    );
  }

  Widget _buildExam() {
    final l10n = context.l10n;
    final q = _questions[_index];
    final qid = '${q['id']}';
    final options = _optionsOf(q);
    final selected = _answers[qid];
    final progress = (_index + 1) / _questions.length;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 0),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: LinearProgressIndicator(
              value: progress,
              minHeight: 6,
              backgroundColor: AppColors.border,
              color: AppColors.accent,
            ),
          ),
        ),
        Expanded(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
            children: [
              if (q['topic'] != null)
                Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    color: AppColors.accentSoft,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    '${q['topic']}',
                    style: TextStyle(
                      color: AppColors.accent,
                      fontWeight: FontWeight.w700,
                      fontSize: 12,
                    ),
                  ),
                ),
              Text(
                '${q['text'] ?? ''}',
                style: TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                  height: 1.35,
                  color: AppColors.text,
                ),
              ),
              const SizedBox(height: 18),
              ...List.generate(options.length, (i) {
                final active = selected == i;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Material(
                    color: active ? AppColors.accentSoft : AppColors.surface,
                    borderRadius: BorderRadius.circular(14),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: () => setState(() => _answers[qid] = i),
                      child: Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: active ? AppColors.accent : AppColors.border,
                            width: active ? 2 : 1,
                          ),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              width: 28,
                              height: 28,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: active
                                    ? AppColors.accent
                                    : AppColors.primarySoft,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                String.fromCharCode(65 + i),
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 13,
                                  color: active
                                      ? Colors.white
                                      : AppColors.textMuted,
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Text(
                                options[i],
                                style: TextStyle(
                                  height: 1.35,
                                  fontWeight: active
                                      ? FontWeight.w600
                                      : FontWeight.w500,
                                  color: AppColors.text,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                );
              }),
            ],
          ),
        ),
        SafeArea(
          top: false,
          child: Container(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
            decoration: BoxDecoration(
              color: AppColors.surface,
              border: Border(
                top: BorderSide(color: AppColors.border.withValues(alpha: 0.8)),
              ),
            ),
            child: Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed:
                        _index == 0 ? null : () => setState(() => _index--),
                    child: Text(l10n.examPrevious),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  flex: 2,
                  child: FilledButton(
                    onPressed: _submitting
                        ? null
                        : () {
                            if (_index < _questions.length - 1) {
                              setState(() => _index++);
                            } else {
                              _submit();
                            }
                          },
                    child: Text(
                      _submitting
                          ? '...'
                          : _index < _questions.length - 1
                          ? l10n.examNext
                          : l10n.examSubmit,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
