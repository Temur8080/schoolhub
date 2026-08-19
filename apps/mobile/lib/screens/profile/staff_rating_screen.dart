import 'dart:convert';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/api_client.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../widgets/empty_state.dart';
import '../../widgets/loading_view.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/premium_scaffold.dart';
import '../../widgets/score_picker.dart';

class StaffRatingScreen extends StatefulWidget {
  const StaffRatingScreen({super.key});

  @override
  State<StaffRatingScreen> createState() => _StaffRatingScreenState();
}

class _StaffRatingScreenState extends State<StaffRatingScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _mine;
  List<Map<String, dynamic>> _staff = [];
  Map<String, dynamic>? _user;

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
    final results = await Future.wait([
      ApiClient.get('/app/ratings/me'),
      ApiClient.get('/app/ratings/staff'),
    ]);
    if (!mounted) return;
    if (results[0].statusCode != 200 && results[1].statusCode != 200) {
      setState(() {
        _loading = false;
        _error = context.l10n.ratingLoadFailed;
        _user = user;
      });
      return;
    }
    Map<String, dynamic>? mine;
    if (results[0].statusCode == 200) {
      mine = jsonDecode(results[0].body) as Map<String, dynamic>;
    }
    List<Map<String, dynamic>> staff = [];
    if (results[1].statusCode == 200) {
      final decoded = jsonDecode(results[1].body);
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
                  '${person['firstName'] ?? ''} ${person['lastName'] ?? ''}'.trim(),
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

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.ratingTitle,
      subtitle: l10n.ratingSubtitle,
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
                      if (_mine != null &&
                          ((_mine!['overall']?['count'] as num?)?.toInt() ?? 0) > 0) ...[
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
                              const SizedBox(height: 8),
                              _scoreChip(
                                (_mine!['overall']?['average'] as num?) ?? 0,
                                (_mine!['overall']?['count'] as num?)?.toInt() ?? 0,
                                '${_mine!['overall']?['band'] ?? ''}',
                                l10n,
                              ),
                              const SizedBox(height: 8),
                              Text(
                                l10n.ratingBreakdown(
                                  (_mine!['staff']?['count'] as num?)?.toInt() ?? 0,
                                  (_mine!['lessons']?['count'] as num?)?.toInt() ?? 0,
                                ),
                                style: TextStyle(
                                  color: AppColors.textMuted,
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                      ],
                      Text(
                        l10n.ratingStaffList,
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 15,
                        ),
                      ),
                      const SizedBox(height: 8),
                      if (_staff.isEmpty)
                        EmptyState(
                          icon: Icons.star_outline,
                          title: l10n.ratingEmpty,
                        )
                      else
                        ..._staff.map((person) {
                          final name =
                              '${person['firstName'] ?? ''} ${person['lastName'] ?? ''}'
                                  .trim();
                          final canRate = person['canRate'] == true &&
                              RoleAccess.canRateStaff(_user);
                          final my = person['myRating'] as Map<String, dynamic>?;
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: PremiumCard(
                              child: InkWell(
                                onTap: canRate ? () => _rate(person) : null,
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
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
                                                (my['rating'] as num?)?.toInt() ?? 0,
                                              ),
                                              style: TextStyle(
                                                color: ScoreScale.color(
                                                  (my['rating'] as num?) ?? 0,
                                                ),
                                                fontWeight: FontWeight.w700,
                                                fontSize: 12.5,
                                              ),
                                            ),
                                          ],
                                        ],
                                      ),
                                    ),
                                    _scoreChip(
                                      (person['average'] as num?) ?? 0,
                                      (person['count'] as num?)?.toInt() ?? 0,
                                      '${person['band'] ?? ''}',
                                      l10n,
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        }),
                    ],
                  ),
                ),
    );
  }
}
