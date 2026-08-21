import 'dart:convert';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/api_client.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../utils/app_datetime.dart';
import '../../widgets/empty_state.dart';
import '../../widgets/loading_view.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/premium_scaffold.dart';
import '../../widgets/score_picker.dart';

/// Hodim: faqat o‘z balli. Direktor: + hodimlarni baholash. O‘quvchi: ustozlarini baholash.
class StaffRatingScreen extends StatefulWidget {
  final bool asStudent;

  const StaffRatingScreen({super.key, this.asStudent = false});

  @override
  State<StaffRatingScreen> createState() => _StaffRatingScreenState();
}

class _StaffRatingScreenState extends State<StaffRatingScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _mine;
  List<Map<String, dynamic>> _staff = [];
  Map<String, dynamic>? _user;

  bool get _isStudent =>
      widget.asStudent || (_user?['role'] as String?) == 'STUDENT';

  bool get _isManager => RoleAccess.canRateStaff(_user);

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
    final user = await ApiClient.getUser();
    final isStudent =
        widget.asStudent || (user?['role'] as String?) == 'STUDENT';
    final isManager = RoleAccess.canRateStaff(user);

    final meRes = await ApiClient.get('/app/ratings/me');
    final staffRes = (isStudent || isManager)
        ? await ApiClient.get('/app/ratings/staff')
        : null;

    if (!mounted) return;

    if (meRes.statusCode != 200 &&
        (staffRes == null || staffRes.statusCode != 200)) {
      setState(() {
        _loading = false;
        _error = context.l10n.ratingLoadFailed;
        _user = user;
      });
      return;
    }

    Map<String, dynamic>? mine;
    if (meRes.statusCode == 200) {
      mine = jsonDecode(meRes.body) as Map<String, dynamic>;
    }

    List<Map<String, dynamic>> staff = [];
    if (staffRes != null && staffRes.statusCode == 200) {
      final decoded = jsonDecode(staffRes.body);
      if (decoded is List) {
        staff = decoded.cast<Map<String, dynamic>>();
      }
    }

    setState(() {
      _user = user;
      _mine = mine;
      _staff = staff;
      _loading = false;
    });
  }

  String _bandLabel(AppLocalizations l10n, dynamic band, num score) {
    final key = '$band';
    if (key == 'yomon' || score <= 4) return l10n.ratingBandYomon;
    if (key == 'alo' || score >= 8) return l10n.ratingBandAlo;
    return l10n.ratingBandYaxshi;
  }

  Future<void> _rate(Map<String, dynamic> person) async {
    final l10n = context.l10n;
    var rating = (person['myRating']?['rating'] as num?)?.toInt() ?? 8;
    final commentCtrl = TextEditingController(
      text: '${person['myRating']?['comment'] ?? ''}',
    );
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            20,
            20,
            20 + MediaQuery.viewInsetsOf(ctx).bottom,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                l10n.ratingRateTitle(
                  '${person['firstName'] ?? ''} ${person['lastName'] ?? ''}'
                      .trim(),
                ),
                style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 6),
              Text(
                l10n.ratingScaleHint,
                textAlign: TextAlign.center,
                style: TextStyle(color: AppColors.textMuted, fontSize: 13),
              ),
              const SizedBox(height: 14),
              ScorePicker(
                value: rating,
                onChanged: (n) => setLocal(() => rating = n),
              ),
              const SizedBox(height: 8),
              Text(
                _bandLabel(l10n, ScoreScale.band(rating).name, rating),
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  color: ScoreScale.color(rating),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: commentCtrl,
                maxLines: 2,
                maxLength: 500,
                decoration: InputDecoration(
                  hintText: l10n.lessonCommentHint,
                  border: const OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: () => Navigator.pop(ctx, true),
                  child: Text(l10n.bookingSubmitRating),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (ok != true) return;
    final res = await ApiClient.post('/app/ratings/staff/${person['id']}', {
      'rating': rating,
      if (commentCtrl.text.trim().isNotEmpty) 'comment': commentCtrl.text.trim(),
    });
    if (!mounted) return;
    if (res.statusCode >= 200 && res.statusCode < 300) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.lessonRateThanks)),
      );
      await _load();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.lessonRateFailed)),
      );
    }
  }

  Widget _scoreChip(num average, int count, String band, AppLocalizations l10n) {
    final color = ScoreScale.color(average);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Text(
        count == 0
            ? l10n.bookingNotRated
            : '${average.toStringAsFixed(1)} · ${_bandLabel(l10n, band, average)}',
        style: TextStyle(fontWeight: FontWeight.w800, color: color, fontSize: 13),
      ),
    );
  }

  Widget _statTile(String label, String value, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              value,
              style: TextStyle(
                fontWeight: FontWeight.w900,
                fontSize: 20,
                color: color,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              label,
              style: TextStyle(
                color: AppColors.textMuted,
                fontSize: 12,
                fontWeight: FontWeight.w600,
                height: 1.25,
              ),
            ),
          ],
        ),
      ),
    );
  }

  List<Map<String, dynamic>> get _recentItems {
    final lessons = ((_mine?['lessons']?['items'] as List?) ?? [])
        .whereType<Map>()
        .map((e) => {...e.cast<String, dynamic>(), '_kind': 'lesson'})
        .toList();
    final staff = ((_mine?['staff']?['items'] as List?) ?? [])
        .whereType<Map>()
        .map((e) => {...e.cast<String, dynamic>(), '_kind': 'staff'})
        .toList();
    final all = [...lessons, ...staff];
    all.sort((a, b) {
      final da = DateTime.tryParse('${a['createdAt'] ?? a['updatedAt'] ?? ''}');
      final db = DateTime.tryParse('${b['createdAt'] ?? b['updatedAt'] ?? ''}');
      if (da == null && db == null) return 0;
      if (da == null) return 1;
      if (db == null) return -1;
      return db.compareTo(da);
    });
    return all.take(20).toList();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final overall = _mine?['overall'] as Map<String, dynamic>?;
    final summary = _mine?['summary'] as Map<String, dynamic>?;
    final avg = (overall?['average'] as num?) ?? 0;
    final count = (overall?['count'] as num?)?.toInt() ?? 0;
    final band = '${overall?['band'] ?? ''}';
    final uniqueStudents = (summary?['uniqueStudents'] as num?)?.toInt() ?? 0;
    final studentCount = (summary?['studentCount'] as num?)?.toInt() ?? 0;
    final lessonCount = (summary?['lessonCount'] as num?)?.toInt() ??
        ((_mine?['lessons']?['count'] as num?)?.toInt() ?? 0);
    final managerCount = (summary?['managerCount'] as num?)?.toInt() ?? 0;

    return PremiumScaffold(
      title: l10n.ratingTitle,
      subtitle: _isStudent ? l10n.ratingStudentSubtitle : l10n.ratingSubtitle,
      body: _loading
          ? LoadingView(message: l10n.loading)
          : _error != null
              ? EmptyState(
                  icon: Icons.error_outline,
                  title: _error!,
                  action: FilledButton(onPressed: _load, child: Text(l10n.retry)),
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  color: AppColors.primary,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
                    children: [
                      if (!_isStudent) ...[
                        PremiumCard(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                l10n.ratingMyScore,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 16,
                                ),
                              ),
                              const SizedBox(height: 10),
                              Row(
                                children: [
                                  Text(
                                    count == 0 ? '—' : avg.toStringAsFixed(1),
                                    style: TextStyle(
                                      fontSize: 40,
                                      fontWeight: FontWeight.w900,
                                      height: 1,
                                      color: count == 0
                                          ? AppColors.textMuted
                                          : ScoreScale.color(avg),
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          count == 0
                                              ? l10n.bookingNotRated
                                              : _bandLabel(l10n, band, avg),
                                          style: TextStyle(
                                            fontWeight: FontWeight.w800,
                                            fontSize: 16,
                                            color: count == 0
                                                ? AppColors.textMuted
                                                : ScoreScale.color(avg),
                                          ),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          l10n.ratingTotalScores(count),
                                          style: TextStyle(
                                            color: AppColors.textMuted,
                                            fontSize: 13,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 14),
                              Row(
                                children: [
                                  _statTile(
                                    l10n.ratingUniqueStudents,
                                    '$uniqueStudents',
                                    AppColors.accent,
                                  ),
                                  const SizedBox(width: 8),
                                  _statTile(
                                    l10n.ratingStudentScores,
                                    '$studentCount',
                                    AppColors.success,
                                  ),
                                  const SizedBox(width: 8),
                                  _statTile(
                                    l10n.ratingLessonScoresShort,
                                    '$lessonCount',
                                    AppColors.sky,
                                  ),
                                ],
                              ),
                              if (managerCount > 0) ...[
                                const SizedBox(height: 10),
                                Text(
                                  l10n.ratingManagerScores(managerCount),
                                  style: TextStyle(
                                    color: AppColors.textMuted,
                                    fontSize: 12.5,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(height: 14),
                        Text(
                          l10n.ratingRecentTitle,
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 15,
                          ),
                        ),
                        const SizedBox(height: 8),
                        if (_recentItems.isEmpty)
                          PremiumCard(
                            child: Text(
                              l10n.ratingNoScoresYet,
                              style: TextStyle(color: AppColors.textMuted),
                            ),
                          )
                        else
                          ..._recentItems.map((item) {
                            final isLesson = item['_kind'] == 'lesson';
                            final rating = (item['rating'] as num?) ?? 0;
                            final student = item['student'] as Map?;
                            final rater = item['rater'] as Map?;
                            final who = isLesson
                                ? '${student?['firstName'] ?? ''} ${student?['lastName'] ?? ''}'
                                    .trim()
                                : '${rater?['firstName'] ?? ''} ${rater?['lastName'] ?? ''}'
                                    .trim();
                            final whenRaw = DateTime.tryParse(
                              '${item['createdAt'] ?? item['updatedAt'] ?? ''}',
                            );
                            final when = whenRaw == null
                                ? null
                                : AppDateTime.dateTime(whenRaw);
                            final subtitle = isLesson
                                ? l10n.ratingFromLesson
                                : (item['source'] == 'student'
                                    ? l10n.ratingFromStudent
                                    : l10n.ratingFromManager);
                            return Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: PremiumCard(
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            who.isEmpty ? subtitle : who,
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w800,
                                              fontSize: 14.5,
                                            ),
                                          ),
                                          const SizedBox(height: 3),
                                          Text(
                                            [
                                              subtitle,
                                              if (when != null && when.isNotEmpty)
                                                when,
                                            ].join(' · '),
                                            style: TextStyle(
                                              color: AppColors.textMuted,
                                              fontSize: 12.5,
                                            ),
                                          ),
                                          if ('${item['comment'] ?? ''}'
                                              .trim()
                                              .isNotEmpty) ...[
                                            const SizedBox(height: 4),
                                            Text(
                                              '${item['comment']}',
                                              style: TextStyle(
                                                color: AppColors.textMuted,
                                                fontSize: 12.5,
                                              ),
                                            ),
                                          ],
                                        ],
                                      ),
                                    ),
                                    _scoreChip(
                                      rating,
                                      1,
                                      '${item['band'] ?? ''}',
                                      l10n,
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }),
                      ],
                      if (_isStudent || _isManager) ...[
                        if (!_isStudent) const SizedBox(height: 16),
                        Text(
                          _isStudent
                              ? l10n.ratingMyTeachers
                              : l10n.ratingStaffList,
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 15,
                          ),
                        ),
                        const SizedBox(height: 8),
                        if (_staff.isEmpty)
                          EmptyState(
                            icon: Icons.star_outline,
                            title: _isStudent
                                ? l10n.ratingNoTeachers
                                : l10n.ratingEmpty,
                          )
                        else
                          ..._staff.map((person) {
                            final name =
                                '${person['firstName'] ?? ''} ${person['lastName'] ?? ''}'
                                    .trim();
                            final canRate = person['canRate'] == true;
                            final my =
                                person['myRating'] as Map<String, dynamic>?;
                            return Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: PremiumCard(
                                child: InkWell(
                                  onTap: canRate ? () => _rate(person) : null,
                                  child: Row(
                                    children: [
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              name,
                                              style: const TextStyle(
                                                fontWeight: FontWeight.w800,
                                                fontSize: 15,
                                              ),
                                            ),
                                            const SizedBox(height: 4),
                                            Text(
                                              RoleAccess.roleLabel(
                                                person['role'] as String?,
                                                l10n,
                                              ),
                                              style: TextStyle(
                                                color: AppColors.textMuted,
                                                fontSize: 12.5,
                                              ),
                                            ),
                                            if (my != null) ...[
                                              const SizedBox(height: 4),
                                              Text(
                                                l10n.ratingYouGave(
                                                  (my['rating'] as num?)
                                                          ?.toInt() ??
                                                      0,
                                                ),
                                                style: TextStyle(
                                                  color: ScoreScale.color(
                                                    (my['rating'] as num?) ?? 0,
                                                  ),
                                                  fontWeight: FontWeight.w700,
                                                  fontSize: 12.5,
                                                ),
                                              ),
                                            ] else if (canRate) ...[
                                              const SizedBox(height: 4),
                                              Text(
                                                l10n.ratingTapToRate,
                                                style: TextStyle(
                                                  color: AppColors.accent,
                                                  fontWeight: FontWeight.w700,
                                                  fontSize: 12.5,
                                                ),
                                              ),
                                            ],
                                          ],
                                        ),
                                      ),
                                      if (_isManager)
                                        _scoreChip(
                                          (person['average'] as num?) ?? 0,
                                          (person['count'] as num?)?.toInt() ??
                                              0,
                                          '${person['band'] ?? ''}',
                                          l10n,
                                        )
                                      else if (my != null)
                                        _scoreChip(
                                          (my['rating'] as num?) ?? 0,
                                          1,
                                          '${my['band'] ?? ''}',
                                          l10n,
                                        )
                                      else
                                        Icon(
                                          Icons.chevron_right_rounded,
                                          color: AppColors.textMuted,
                                        ),
                                    ],
                                  ),
                                ),
                              ),
                            );
                          }),
                      ],
                    ],
                  ),
                ),
    );
  }
}
