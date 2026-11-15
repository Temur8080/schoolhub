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
import '../widgets/score_picker.dart';
import '../utils/format_text.dart';

class StudentLessonsScreen extends StatefulWidget {
  const StudentLessonsScreen({super.key});

  @override
  State<StudentLessonsScreen> createState() => _StudentLessonsScreenState();
}

class _StudentLessonsScreenState extends State<StudentLessonsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _lessons = [];
  String _filter = 'ALL';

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
    final from = DateTime.now().subtract(const Duration(days: 730));
    final to = DateTime.now().add(const Duration(days: 45));
    final query = Uri(
      queryParameters: {
        'from': from.toUtc().toIso8601String(),
        'to': to.toUtc().toIso8601String(),
      },
    ).query;
    final response = await ApiClient.get('/app/student/lessons?$query');
    if (!mounted) return;
    if (response.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = context.l10n.lessonLoadFailed;
        _lessons = [];
      });
      return;
    }
    final body = jsonDecode(response.body) as Map<String, dynamic>;
    final practical = (body['practical'] as List<dynamic>? ?? [])
        .cast<Map<String, dynamic>>();
    final theory = (body['theory'] as List<dynamic>? ?? [])
        .cast<Map<String, dynamic>>();
    final merged = [...practical, ...theory]
      ..sort((a, b) {
        final aAt = DateTime.tryParse('${a['startAt']}') ?? DateTime(1970);
        final bAt = DateTime.tryParse('${b['startAt']}') ?? DateTime(1970);
        return bAt.compareTo(aAt);
      });
    setState(() {
      _lessons = merged;
      _loading = false;
    });
  }

  List<Map<String, dynamic>> get _visible {
    if (_filter == 'ALL') return _lessons;
    return _lessons.where((l) => l['type'] == _filter).toList();
  }

  String _timeRange(Map<String, dynamic> lesson) {
    final start = AppDateTime.tryParseLocal('${lesson['startAt']}');
    final end = AppDateTime.tryParseLocal('${lesson['endAt']}');
    if (start == null) return '—';
    final to = end == null ? '' : '–${AppDateTime.time(end)}';
    return '${AppDateTime.date(start)} · ${AppDateTime.time(start)}$to';
  }

  String _attTime(dynamic raw) {
    final dt = AppDateTime.tryParseLocal('$raw');
    if (dt == null) return '—';
    return AppDateTime.dateTime(dt);
  }

  Future<void> _rateLesson(Map<String, dynamic> lesson) async {
    final l10n = context.l10n;
    final scheduleId = '${lesson['scheduleId'] ?? ''}';
    final bookingId = '${lesson['bookingId'] ?? ''}';
    if (scheduleId.isEmpty && bookingId.isEmpty) return;
    var rating = (lesson['review']?['rating'] as num?)?.toInt() ?? 8;
    final commentCtrl = TextEditingController(
      text: '${lesson['review']?['comment'] ?? ''}',
    );
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: Text(l10n.lessonRateTitle),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                l10n.ratingScaleHint,
                style: TextStyle(color: AppColors.textMuted, fontSize: 13),
              ),
              const SizedBox(height: 12),
              ScorePicker(
                value: rating,
                onChanged: (n) => setLocal(() => rating = n),
              ),
              const SizedBox(height: 8),
              Text(
                ScoreScale.label(
                  ScoreScale.band(rating),
                  yomon: l10n.ratingBandYomon,
                  yaxshi: l10n.ratingBandYaxshi,
                  alo: l10n.ratingBandAlo,
                ),
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  color: ScoreScale.color(rating),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: commentCtrl,
                decoration: InputDecoration(
                  hintText: l10n.lessonCommentHint,
                  border: const OutlineInputBorder(),
                ),
                maxLines: 2,
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text(l10n.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(l10n.bookingSubmitRating),
            ),
          ],
        ),
      ),
    );
    if (ok != true) return;
    final path = scheduleId.isNotEmpty
        ? '/app/student/lessons/$scheduleId/review'
        : '/bookings/$bookingId/review';
    final res = await ApiClient.post(path, {
      'rating': rating,
      if (commentCtrl.text.trim().isNotEmpty)
        'comment': commentCtrl.text.trim(),
    });
    if (!mounted) return;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l10n.lessonRateThanks)));
      await _load();
    } else {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l10n.lessonRateFailed)));
    }
  }

  Widget _buildBody() {
    final l10n = context.l10n;
    if (_loading) {
      return LoadingView(message: l10n.lessonLoading);
    }
    if (_error != null) {
      return EmptyState(
        icon: Icons.error_outline,
        title: _error!,
        subtitle: l10n.examTryAgainHint,
        action: FilledButton(onPressed: _load, child: Text(l10n.retry)),
      );
    }
    final visible = _visible;
    if (_lessons.isEmpty) {
      return EmptyState(
        icon: Icons.event_busy_outlined,
        title: l10n.lessonEmpty,
        subtitle: l10n.lessonEmptyHint,
      );
    }

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
          child: Wrap(
            spacing: 8,
            children: [
              ChoiceChip(
                label: Text(l10n.lessonFilterAll),
                selected: _filter == 'ALL',
                onSelected: (_) => setState(() => _filter = 'ALL'),
              ),
              ChoiceChip(
                label: Text(l10n.lessonPractical),
                selected: _filter == 'PRACTICAL',
                onSelected: (_) => setState(() => _filter = 'PRACTICAL'),
              ),
              ChoiceChip(
                label: Text(l10n.lessonTheory),
                selected: _filter == 'THEORY',
                onSelected: (_) => setState(() => _filter = 'THEORY'),
              ),
            ],
          ),
        ),
        Expanded(
          child: visible.isEmpty
              ? EmptyState(
                  icon: Icons.event_busy_outlined,
                  title: l10n.lessonEmpty,
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  color: AppColors.primary,
                  child: ListView.separated(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
                    itemCount: visible.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 10),
                    itemBuilder: (context, index) {
                      final lesson = visible[index];
                      final isPractical = lesson['type'] == 'PRACTICAL';
                      final attendance =
                          lesson['attendance'] as Map<String, dynamic>?;
                      final checkedIn = attendance?['checkedInAt'] != null;
                      final checkedOut = attendance?['checkedOutAt'] != null;
                      final instructor =
                          lesson['instructor'] as Map<String, dynamic>?;
                      final vehicle =
                          lesson['vehicle'] as Map<String, dynamic>?;
                      final route = lesson['route'] as Map<String, dynamic>?;
                      final end = AppDateTime.tryParseLocal('${lesson['endAt']}');
                      final ended =
                          end != null && end.isBefore(DateTime.now());
                      final canRate = lesson['canRate'] == true ||
                          (ended &&
                              instructor != null &&
                              DateTime.now().difference(end) <=
                                  const Duration(hours: 5));
                      final review = lesson['review'] as Map<String, dynamic>?;
                      final rateClosed = ended &&
                          instructor != null &&
                          !canRate;

                      return PremiumCard(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 10,
                                    vertical: 4,
                                  ),
                                  decoration: BoxDecoration(
                                    color: isPractical
                                        ? AppColors.primarySoft
                                        : AppColors.accentSoft,
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: Text(
                                    isPractical
                                        ? l10n.lessonPractical
                                        : l10n.lessonTheory,
                                    style: TextStyle(
                                      color: isPractical
                                          ? AppColors.primary
                                          : AppColors.accent,
                                      fontWeight: FontWeight.w800,
                                      fontSize: 12,
                                    ),
                                  ),
                                ),
                                const Spacer(),
                                Text(
                                  _timeRange(lesson),
                                  style: TextStyle(
                                    color: AppColors.textMuted,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              '${lesson['title'] ?? (isPractical ? l10n.lessonPracticalTitle : l10n.lessonTheoryTitle)}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 15,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              [
                                if (instructor != null)
                                  '${instructor['firstName'] ?? ''} ${instructor['lastName'] ?? ''}'
                                      .trim(),
                                if (vehicle?['plateNumber'] != null)
                                  formatPlate(vehicle!['plateNumber']),
                                if (route?['name'] != null) '${route!['name']}',
                                if (lesson['location'] != null &&
                                    '${lesson['location']}'.isNotEmpty)
                                  '${lesson['location']}',
                              ].where((part) => part.isNotEmpty).join(' · '),
                              style: TextStyle(
                                color: AppColors.textMuted,
                                fontSize: 13,
                              ),
                            ),
                            const SizedBox(height: 10),
                            Text(
                              checkedIn
                                  ? '${l10n.cameAt}: ${_attTime(attendance?['checkedInAt'])}'
                                  : l10n.lessonAutoAttendanceHint,
                              style: TextStyle(
                                color: checkedIn
                                    ? AppColors.success
                                    : AppColors.textMuted,
                                fontWeight: FontWeight.w600,
                                fontSize: 13,
                              ),
                            ),
                            if (checkedOut) ...[
                              const SizedBox(height: 4),
                              Text(
                                '${l10n.checkOut}: ${_attTime(attendance?['checkedOutAt'])}',
                                style: TextStyle(
                                  color: AppColors.textMuted,
                                  fontWeight: FontWeight.w600,
                                  fontSize: 13,
                                ),
                              ),
                            ] else if (checkedIn) ...[
                              const SizedBox(height: 4),
                              Text(
                                l10n.lessonCheckedInPending,
                                style: TextStyle(
                                  color: AppColors.warning,
                                  fontWeight: FontWeight.w600,
                                  fontSize: 13,
                                ),
                              ),
                            ],
                            if (canRate) ...[
                              const SizedBox(height: 10),
                              if (review != null)
                                Text(
                                  l10n.lessonRated(
                                    (review['rating'] as num?)?.toInt() ?? 0,
                                  ),
                                  style: TextStyle(
                                    color: ScoreScale.color(
                                      (review['rating'] as num?) ?? 0,
                                    ),
                                    fontWeight: FontWeight.w700,
                                    fontSize: 13,
                                  ),
                                ),
                              OutlinedButton.icon(
                                onPressed: () => _rateLesson(lesson),
                                icon: const Icon(Icons.star_outline, size: 18),
                                label: Text(
                                  review != null
                                      ? l10n.lessonChangeRating
                                      : l10n.lessonRateInstructor,
                                ),
                              ),
                            ] else if (rateClosed) ...[
                              const SizedBox(height: 10),
                              if (review != null)
                                Text(
                                  l10n.lessonRated(
                                    (review['rating'] as num?)?.toInt() ?? 0,
                                  ),
                                  style: TextStyle(
                                    color: ScoreScale.color(
                                      (review['rating'] as num?) ?? 0,
                                    ),
                                    fontWeight: FontWeight.w700,
                                    fontSize: 13,
                                  ),
                                )
                              else
                                Text(
                                  l10n.lessonRateWindowClosed,
                                  style: TextStyle(
                                    color: AppColors.textMuted,
                                    fontWeight: FontWeight.w600,
                                    fontSize: 13,
                                  ),
                                ),
                            ],
                          ],
                        ),
                      );
                    },
                  ),
                ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.lessonMyLessons,
      subtitle: l10n.lessonMyLessonsSubtitle,
      body: _buildBody(),
    );
  }
}
