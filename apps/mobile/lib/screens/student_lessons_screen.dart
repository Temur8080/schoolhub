import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';

class StudentLessonsScreen extends StatefulWidget {
  const StudentLessonsScreen({super.key});

  @override
  State<StudentLessonsScreen> createState() => _StudentLessonsScreenState();
}

class _StudentLessonsScreenState extends State<StudentLessonsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _lessons = [];
  String? _busyId;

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
    final from = DateTime.now().subtract(const Duration(days: 1));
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
        return aAt.compareTo(bAt);
      });
    setState(() {
      _lessons = merged;
      _loading = false;
    });
  }

  Future<Map<String, dynamic>> _gpsBody() async {
    try {
      final permission = await Geolocator.checkPermission();
      var granted =
          permission == LocationPermission.always ||
          permission == LocationPermission.whileInUse;
      if (!granted) {
        final asked = await Geolocator.requestPermission();
        granted =
            asked == LocationPermission.always ||
            asked == LocationPermission.whileInUse;
      }
      if (!granted) return {};
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
        ),
      );
      return {'gpsLat': position.latitude, 'gpsLng': position.longitude};
    } catch (_) {
      return {};
    }
  }

  Future<void> _check(String scheduleId, {required bool checkIn}) async {
    final l10n = context.l10n;
    setState(() => _busyId = scheduleId);
    final body = await _gpsBody();
    final path = checkIn
        ? '/app/student/lessons/$scheduleId/check-in'
        : '/app/student/lessons/$scheduleId/check-out';
    final response = await ApiClient.post(path, body);
    if (!mounted) return;
    setState(() => _busyId = null);
    if (response.statusCode >= 200 && response.statusCode < 300) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            checkIn ? l10n.lessonCheckInMarked : l10n.lessonCheckOutMarked,
          ),
        ),
      );
      await _load();
      return;
    }
    String message = checkIn
        ? l10n.lessonCheckInFailed
        : l10n.lessonCheckOutFailed;
    try {
      final decoded = jsonDecode(response.body);
      if (decoded is Map && decoded['message'] != null) {
        final raw = decoded['message'];
        message = raw is List ? raw.join(', ') : '$raw';
      }
    } catch (_) {}
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(message)));
  }

  String _timeRange(Map<String, dynamic> lesson) {
    final start = DateTime.tryParse('${lesson['startAt']}')?.toLocal();
    final end = DateTime.tryParse('${lesson['endAt']}')?.toLocal();
    if (start == null) return '—';
    final date =
        '${start.day.toString().padLeft(2, '0')}.${start.month.toString().padLeft(2, '0')}.${start.year}';
    final from =
        '${start.hour.toString().padLeft(2, '0')}:${start.minute.toString().padLeft(2, '0')}';
    final to = end == null
        ? ''
        : '–${end.hour.toString().padLeft(2, '0')}:${end.minute.toString().padLeft(2, '0')}';
    return '$date · $from$to';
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
      );
    }
    if (_lessons.isEmpty) {
      return EmptyState(
        icon: Icons.event_busy_outlined,
        title: l10n.lessonEmpty,
        subtitle: l10n.lessonEmptyHint,
      );
    }

    return RefreshIndicator(
      onRefresh: _load,
      color: AppColors.primary,
      child: ListView.separated(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
        itemCount: _lessons.length,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (context, index) {
          final lesson = _lessons[index];
          final isPractical = lesson['type'] == 'PRACTICAL';
          final scheduleId = '${lesson['scheduleId'] ?? ''}';
          final attendance = lesson['attendance'] as Map<String, dynamic>?;
          final checkedIn = attendance?['checkedInAt'] != null;
          final checkedOut = attendance?['checkedOutAt'] != null;
          final instructor = lesson['instructor'] as Map<String, dynamic>?;
          final vehicle = lesson['vehicle'] as Map<String, dynamic>?;
          final route = lesson['route'] as Map<String, dynamic>?;
          final busy = _busyId == scheduleId;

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
                            : AppColors.sky.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        isPractical ? l10n.lessonPractical : l10n.lessonTheory,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: isPractical
                              ? AppColors.primary
                              : AppColors.sky,
                        ),
                      ),
                    ),
                    const Spacer(),
                    Text(
                      _timeRange(lesson),
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  '${lesson['title'] ?? (isPractical ? l10n.lessonPracticalTitle : l10n.lessonTheoryTitle)}',
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 16,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  [
                    if (instructor != null)
                      '${instructor['firstName'] ?? ''} ${instructor['lastName'] ?? ''}'
                          .trim(),
                    if (vehicle?['plateNumber'] != null)
                      '${vehicle!['plateNumber']}',
                    if (route?['name'] != null) '${route!['name']}',
                    if (lesson['location'] != null &&
                        '${lesson['location']}'.isNotEmpty)
                      '${lesson['location']}',
                  ].where((part) => part.isNotEmpty).join(' · '),
                  style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                ),
                if (checkedIn || checkedOut) ...[
                  const SizedBox(height: 8),
                  Text(
                    checkedOut
                        ? l10n.lessonCheckedInOut
                        : l10n.lessonCheckedInPending,
                    style: TextStyle(
                      color: AppColors.success,
                      fontWeight: FontWeight.w600,
                      fontSize: 13,
                    ),
                  ),
                ],
                if (scheduleId.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton(
                          onPressed: busy || checkedIn
                              ? null
                              : () => _check(scheduleId, checkIn: true),
                          child: Text(
                            busy && !checkedIn ? '...' : l10n.checkIn,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: busy || !checkedIn || checkedOut
                              ? null
                              : () => _check(scheduleId, checkIn: false),
                          child: Text(
                            busy && checkedIn ? '...' : l10n.checkOut,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
                if (isPractical && checkedOut) ...[
                  const SizedBox(height: 10),
                  if (lesson['review'] != null)
                    Text(
                      l10n.lessonRated(lesson['review']['rating'] as int? ?? 0),
                      style: TextStyle(
                        color: AppColors.accent,
                        fontWeight: FontWeight.w700,
                        fontSize: 13,
                      ),
                    )
                  else
                    OutlinedButton.icon(
                      onPressed: () => _rateLesson(lesson),
                      icon: const Icon(Icons.star_outline, size: 18),
                      label: Text(l10n.lessonRateInstructor),
                    ),
                ],
              ],
            ),
          );
        },
      ),
    );
  }

  Future<void> _rateLesson(Map<String, dynamic> lesson) async {
    final l10n = context.l10n;
    final bookingId = '${lesson['bookingId'] ?? lesson['id'] ?? ''}';
    if (bookingId.isEmpty) return;
    int rating = 5;
    final commentCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: Text(l10n.lessonRateTitle),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(5, (i) {
                  final n = i + 1;
                  return IconButton(
                    onPressed: () => setLocal(() => rating = n),
                    icon: Icon(
                      n <= rating
                          ? Icons.star_rounded
                          : Icons.star_outline_rounded,
                      color: AppColors.accent,
                    ),
                  );
                }),
              ),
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
    final res = await ApiClient.post('/bookings/$bookingId/review', {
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

  @override
  Widget build(BuildContext context) => _buildBody();
}
