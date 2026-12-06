import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../constants/app_brand.dart';
import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/app_preferences.dart';
import '../services/app_refresh_bus.dart';
import '../services/app_update_service.dart';
import '../services/auth_actions.dart';
import '../services/student_lesson_reminder_service.dart';
import '../theme/app_colors.dart';
import '../utils/app_datetime.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';
import '../widgets/dashboard_widgets.dart';
import 'profile/staff_notifications_inbox_screen.dart';
import 'profile/staff_profile_screens.dart';
import 'student_contracts_screen.dart';
import 'student_documents_screen.dart';
import 'attendance_screen.dart';
import 'grades_screen.dart';
import 'student_payments_screen.dart';
import 'student_standing_screen.dart';
import 'profile/staff_rating_screen.dart';
import 'timetable_screen.dart';

class StudentHomeScreen extends StatefulWidget {
  final ValueChanged<AppLanguage>? onLanguageChanged;
  final ValueChanged<AppThemeMode>? onThemeChanged;

  const StudentHomeScreen({
    super.key,
    this.onLanguageChanged,
    this.onThemeChanged,
  });

  @override
  State<StudentHomeScreen> createState() => _StudentHomeScreenState();
}

class _StudentHomeScreenState extends State<StudentHomeScreen>
    with WidgetsBindingObserver {
  int _tab = 0;
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _user;
  Map<String, dynamic>? _study;
  Map<String, dynamic>? _standing;
  /// Jadval asosida yaqin 7 kunlik darslar (startAt/endAt hisoblangan).
  List<Map<String, dynamic>> _lessons = [];
  String? _className;
  int _unreadCount = 0;
  AppLanguage _language = AppLanguage.uz;
  AppThemeMode _themeMode = AppThemeMode.system;
  AppVersionInfo? _version;
  bool _updateBusy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    AppRefreshBus.instance.start();
    _loadPrefs();
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    AppRefreshBus.instance.removeListener(_onLiveRefresh);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      AppRefreshBus.instance.setForeground(true);
      unawaited(_load(silent: true));
      unawaited(_loadUnreadCount());
    } else if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.detached) {
      AppRefreshBus.instance.setForeground(false);
    }
  }

  void _onLiveRefresh() {
    if (!mounted || _loading) return;
    unawaited(_load(silent: true));
    unawaited(_loadUnreadCount());
  }

  Future<void> _loadPrefs() async {
    final lang = await AppPreferences.getLanguage();
    final theme = await AppPreferences.getThemeMode();
    AppVersionInfo? version;
    try {
      version = await AppUpdateService.check();
    } catch (_) {}
    if (!mounted) return;
    setState(() {
      _language = lang;
      _themeMode = theme;
      _version = version;
    });
  }

  Future<void> _openAppUpdate() async {
    if (_updateBusy) return;
    setState(() => _updateBusy = true);
    try {
      final ok = await AppUpdateService.openStore(_version);
      if (!ok && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(context.l10n.appUpdateFailed)),
        );
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(context.l10n.appUpdateFailed)),
        );
      }
    } finally {
      if (mounted) setState(() => _updateBusy = false);
    }
  }

  Future<bool> _kickIfStudyEnded(dynamic res) async {
    if (res is! http.Response) return false;
    final notice = ApiClient.studyEndedMessage(res);
    if (notice == null) return false;
    if (!mounted) return true;
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: Text(context.l10n.studyEndedTitle),
        content: Text(notice),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(context.l10n.understood),
          ),
        ],
      ),
    );
    AuthActions.logout();
    return true;
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    } else {
      _error = null;
    }
    try {
      _user = await ApiClient.getUser();
      final response = await ApiClient.get('/app/timetable');
      if (await _kickIfStudyEnded(response)) return;
      final studyRes = await ApiClient.get('/app/student/study');
      if (await _kickIfStudyEnded(studyRes)) return;
      if (studyRes.statusCode == 200) {
        _study = jsonDecode(studyRes.body) as Map<String, dynamic>;
      }
      final standingRes = await ApiClient.get('/app/student/standing');
      if (await _kickIfStudyEnded(standingRes)) return;
      if (standingRes.statusCode == 200) {
        _standing = jsonDecode(standingRes.body) as Map<String, dynamic>;
      }
      if (response.statusCode == 200) {
        final body = jsonDecode(response.body) as Map<String, dynamic>;
        _className = body['className']?.toString();
        _lessons = _expandTimetable(
          (body['periods'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>(),
          (body['entries'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>(),
        );
        // Eslatma — har kuni birinchi dars oldidan
        final firstOfDay = <String, Map<String, dynamic>>{};
        for (final l in _lessons) {
          firstOfDay.putIfAbsent('${l['dateKey']}', () => l);
        }
        unawaited(
          StudentLessonReminderService.instance.syncFromLessons(firstOfDay.values.toList()),
        );
      } else {
        _lessons = [];
      }
    } catch (e) {
      _error = e.toString().replaceFirst('Exception: ', '');
    }
    if (mounted) {
      setState(() => _loading = false);
      unawaited(_loadUnreadCount());
    }
  }

  Future<void> _loadUnreadCount() async {
    try {
      final res = await ApiClient.get('/app/notifications/unread-count');
      if (res.statusCode != 200 || !mounted) return;
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      setState(() => _unreadCount = (body['count'] as num?)?.toInt() ?? 0);
    } catch (_) {}
  }

  Future<void> _openPage(Widget page) async {
    await Navigator.push<void>(
      context,
      MaterialPageRoute(builder: (_) => page),
    );
      if (mounted) {
      unawaited(_loadUnreadCount());
      if (_tab == 0 || _tab == 1) unawaited(_load());
    }
  }

  Future<void> _openNotifications() async {
    await _openPage(const StaffNotificationsInboxScreen());
  }

  /// Haftalik jadvaldan bugundan boshlab 7 kunlik aniq darslar.
  List<Map<String, dynamic>> _expandTimetable(
    List<Map<String, dynamic>> periods,
    List<Map<String, dynamic>> entries,
  ) {
    final byNumber = {for (final p in periods) (p['number'] as num).toInt(): p};
    final out = <Map<String, dynamic>>[];
    final today = DateTime.now();
    for (var i = 0; i < 7; i++) {
      final day = DateTime(today.year, today.month, today.day).add(Duration(days: i));
      final dow = day.weekday; // 1 = dushanba … 7 = yakshanba
      final dayEntries = entries.where((e) => (e['dayOfWeek'] as num?)?.toInt() == dow).toList()
        ..sort((a, b) => (a['periodNumber'] as num).compareTo(b['periodNumber'] as num));
      for (final e in dayEntries) {
        final period = byNumber[(e['periodNumber'] as num).toInt()];
        if (period == null) continue;
        DateTime at(String hhmm) {
          final parts = hhmm.split(':');
          return DateTime(day.year, day.month, day.day, int.tryParse(parts[0]) ?? 0, int.tryParse(parts.length > 1 ? parts[1] : '0') ?? 0);
        }
        final subject = e['subject'] as Map<String, dynamic>?;
        out.add({
          'id': '${e['id']}:${day.toIso8601String().substring(0, 10)}',
          'dateKey': day.toIso8601String().substring(0, 10),
          'title': subject?['name'],
          'periodNumber': e['periodNumber'],
          'startAt': at('${period['startTime']}').toIso8601String(),
          'endAt': at('${period['endTime']}').toIso8601String(),
          'subject': subject,
          'teacher': e['teacher'],
          'room': e['room'],
        });
      }
    }
    return out;
  }

  String _formatWhen(Map<String, dynamic> lesson) {
    final start = DateTime.tryParse('${lesson['startAt']}');
    final end = DateTime.tryParse('${lesson['endAt']}');
    if (start == null) return '—';
    final date =
        '${start.day.toString().padLeft(2, '0')}.${start.month.toString().padLeft(2, '0')}';
    final from =
        '${start.hour.toString().padLeft(2, '0')}:${start.minute.toString().padLeft(2, '0')}';
    final to = end == null
        ? ''
        : '–${end.hour.toString().padLeft(2, '0')}:${end.minute.toString().padLeft(2, '0')}';
    return '$date · $from$to';
  }

  String _detailsLine(Map<String, dynamic> lesson) {
    final teacher = lesson['teacher'] as Map<String, dynamic>?;
    final teacherName =
        '${teacher?['lastName'] ?? ''} ${teacher?['firstName'] ?? ''}'.trim();
    final room = lesson['room'] as Map<String, dynamic>?;
    return [
      context.l10n.attPeriod((lesson['periodNumber'] as num?)?.toInt() ?? 0),
      if (teacherName.isNotEmpty) teacherName,
      if (room?['name'] != null) '${room!['name']}',
    ].join(' · ');
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;

    return PremiumTabShell(
      title: switch (_tab) {
        0 => AppBrand.name,
        1 => l10n.studentTitleLessons,
        _ => l10n.tabProfile,
      },
      subtitle: switch (_tab) {
        0 => l10n.studentHomeSubtitle,
        1 => l10n.studentSubtitleLessons,
        _ => l10n.studentSubtitleProfile,
      },
      headerTrailing: _tab != 2
          ? IconButton(
              tooltip: l10n.notificationsInbox,
              onPressed: _openNotifications,
              icon: Badge(
                isLabelVisible: _unreadCount > 0,
                label: Text(_unreadCount > 99 ? '99+' : '$_unreadCount'),
                child: const Icon(Icons.notifications_outlined),
              ),
            )
          : null,
      tabIndex: _tab,
      onTabChanged: (i) => setState(() => _tab = i),
      destinations: [
        NavigationDestination(
          icon: const Icon(Icons.home_outlined),
          selectedIcon: const Icon(Icons.home_rounded),
          label: l10n.studentTabHome,
        ),
        NavigationDestination(
          icon: const Icon(Icons.event_note_outlined),
          selectedIcon: const Icon(Icons.event_note_rounded),
          label: l10n.studentTabLessons,
        ),
        NavigationDestination(
          icon: const Icon(Icons.person_outline),
          selectedIcon: const Icon(Icons.person_rounded),
          label: l10n.tabProfile,
        ),
      ],
      body: _loading
          ? LoadingView(message: l10n.loading)
          : _error != null && _user == null
          ? ErrorState(subtitle: _error, onRetry: _load)
          : RefreshIndicator(
              onRefresh: _load,
              color: AppColors.accent,
              child: switch (_tab) {
                0 => _buildHome(),
                1 => _buildSchedule(),
                _ => _buildProfile(),
              },
            ),
    );
  }

  String _fmtStudyDate(dynamic raw) {
    final d = AppDateTime.tryParseLocal(raw?.toString());
    return d == null ? '—' : AppDateTime.date(d);
  }

  Widget _buildStudySummaryCard(AppLocalizations l10n) {
    final groupName = _study?['groupName']?.toString();
    final attended = (_study?['lessonsAttended'] as num?)?.toInt() ?? 0;
    final missed = (_study?['lessonsMissed'] as num?)?.toInt() ?? 0;
    return PremiumCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            groupName?.isNotEmpty == true ? groupName! : (_className ?? l10n.studyNoGroup),
            style: TextStyle(
              fontWeight: FontWeight.w800,
              color: AppColors.text,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            '${l10n.studyPeriod}: ${_fmtStudyDate(_study?['startDate'])} — ${_fmtStudyDate(_study?['endDate'])}',
            style: TextStyle(fontSize: 13, color: AppColors.textMuted),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              _studyStat(l10n.studyLessonsAttended, '$attended'),
              _studyStat(l10n.attAbsent, '$missed'),
            ],
          ),
        ],
      ),
    );
  }

  Widget _studyStat(String label, String value) {
    return Expanded(
      child: Column(
        children: [
          Text(
            value,
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w800,
              color: AppColors.text,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 11, color: AppColors.textMuted),
          ),
        ],
      ),
    );
  }

  Widget _buildHome() {
    final l10n = context.l10n;
    final name = (_user?['firstName'] as String?)?.trim() ?? '';
    final att = _standing?['attendance'] as Map<String, dynamic>? ?? {};
    final pay = _standing?['payments'] as Map<String, dynamic>? ?? {};
    final events = (_standing?['events'] as List<dynamic>? ?? [])
        .cast<Map<String, dynamic>>()
        .where((e) => e['revokedAt'] == null)
        .take(3)
        .toList();
    final present = (att['present'] as num?)?.toInt() ?? 0;
    final late = (att['late'] as num?)?.toInt() ?? 0;
    final absent = (att['absent'] as num?)?.toInt() ?? 0;
    final planned = (att['planned'] as num?)?.toInt() ?? 0;
    final attended = (att['attended'] as num?)?.toInt() ??
        ((_study?['lessonsAttended'] as num?)?.toInt() ?? 0);
    final score = (_standing?['score'] as num?)?.toInt() ??
        ((_study?['disciplineScore'] as num?)?.toInt() ?? 0);
    final remaining = (_standing?['remaining'] as num?)?.toInt() ??
        (10 - score).clamp(0, 10).toInt();
    final band = '${_standing?['band'] ?? (score >= 7 ? 'danger' : score >= 4 ? 'watch' : 'ok')}';
    final bandColor = standingBandColor(band);
    final debt = (pay['debt'] as num?) ?? 0;
    final overdue = (pay['overdue'] as List<dynamic>? ?? [])
        .cast<Map<String, dynamic>>();
    final next = _nextLesson();

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 28),
      children: [
        if (_error != null) ...[
          PremiumAlert(message: _error!),
          const SizedBox(height: 12),
        ],
        Text(
          name.isEmpty
              ? l10n.studentGreetingHello
              : l10n.studentGreetingHelloName(name),
          style: TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.w700,
            color: AppColors.text,
          ),
        ),
        const SizedBox(height: 14),
        _buildStudySummaryCard(l10n),
        const SizedBox(height: 14),
        DashboardKpiGrid(
          items: [
            DashboardKpi(
              label: l10n.studentNextLesson,
              value: next == null ? '—' : _formatWhen(next).split(' · ').last,
              icon: Icons.schedule_rounded,
              color: AppColors.accent,
              hint: next == null
                  ? l10n.timetableEmptyDay
                  : '${next['title'] ?? ''}',
            ),
            DashboardKpi(
              label: l10n.standingScoreTitle,
              value: '$score/10',
              icon: Icons.shield_outlined,
              color: bandColor,
              hint: standingBandLabel(l10n, band),
            ),
            DashboardKpi(
              label: l10n.studentPayments,
              value: l10n.formatMoney(debt),
              icon: Icons.payments_outlined,
              color: debt > 0 ? AppColors.warning : AppColors.success,
              hint: overdue.isEmpty
                  ? l10n.standingBandOk
                  : l10n.standingOverdue(overdue.length),
            ),
            DashboardKpi(
              label: l10n.studyLessonsAttended,
              value: '$attended',
              icon: Icons.fact_check_outlined,
              color: AppColors.success,
              hint: planned > 0 ? '$planned' : null,
            ),
          ],
        ),
        const SizedBox(height: 14),
        DashboardDonutChart(
          title: l10n.studentChartAttendance,
          centerValue: '$attended',
          centerLabel: l10n.studyLessonsAttended,
          slices: [
            DonutSlice(
              label: l10n.standingPresent,
              value: present.toDouble(),
              color: AppColors.success,
            ),
            DonutSlice(
              label: l10n.standingLate,
              value: late.toDouble(),
              color: AppColors.warning,
            ),
            DonutSlice(
              label: l10n.standingAbsent,
              value: absent.toDouble(),
              color: AppColors.danger,
            ),
          ],
        ),
        const SizedBox(height: 14),
        DashboardBarChart(
          title: l10n.studentChartWeek,
          points: _weekLessonPoints(l10n),
          color: AppColors.accent,
        ),
        const SizedBox(height: 14),
        PremiumCard(
          padding: const EdgeInsets.all(16),
          onTap: () => _openPage(const StudentStandingScreen()),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      l10n.standingTitle,
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 15,
                      ),
                    ),
                  ),
                  Text(
                    '$score/10',
                    style: TextStyle(
                      fontWeight: FontWeight.w900,
                      color: bandColor,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              ClipRRect(
                borderRadius: BorderRadius.circular(6),
                child: LinearProgressIndicator(
                  value: (score / 10).clamp(0, 1),
                  minHeight: 8,
                  color: bandColor,
                  backgroundColor: AppColors.border,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                remaining == 0
                    ? l10n.standingExpelledHint
                    : l10n.standingRemaining(remaining),
                style: TextStyle(
                  color: remaining <= 3 ? AppColors.danger : AppColors.textMuted,
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                ),
              ),
              if (events.isNotEmpty) ...[
                const SizedBox(height: 10),
                for (final e in events)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      '• ${standingEventLabel(l10n, '${e['type']}')}: ${e['reason'] ?? ''}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: AppColors.textMuted,
                        fontSize: 12.5,
                      ),
                    ),
                  ),
              ],
            ],
          ),
        ),
        if (overdue.isNotEmpty) ...[
          const SizedBox(height: 14),
          PremiumCard(
            padding: const EdgeInsets.all(16),
            onTap: () => _openPage(const StudentPaymentsScreen()),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.studentHomeOverdue,
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 15,
                  ),
                ),
                const SizedBox(height: 8),
                ...overdue.take(3).map((row) {
                  final due = AppDateTime.tryParseLocal('${row['dueDate']}');
                  return Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      '${l10n.formatMoney(row['amount'])} • ${due == null ? '—' : AppDateTime.date(due)}',
                      style: TextStyle(
                        color: AppColors.warning,
                        fontWeight: FontWeight.w600,
                        fontSize: 13,
                      ),
                    ),
                  );
                }),
              ],
            ),
          ),
        ],
        const SizedBox(height: 14),
        SectionTitle(title: l10n.studentNextLesson),
        const SizedBox(height: 8),
        if (next == null)
          PremiumCard(
            padding: const EdgeInsets.all(8),
            child: EmptyState(
              icon: Icons.event_busy_outlined,
              title: l10n.studentUpcomingEmpty,
            ),
          )
        else
          _lessonCard(next),
      ],
    );
  }

  Map<String, dynamic>? _nextLesson() {
    final now = DateTime.now();
    final upcoming = _lessons.where((l) {
      final end = DateTime.tryParse('${l['endAt']}')?.toLocal();
      return end != null && end.isAfter(now);
    }).toList()
      ..sort((a, b) {
        final aAt = DateTime.tryParse('${a['startAt']}') ?? DateTime(1970);
        final bAt = DateTime.tryParse('${b['startAt']}') ?? DateTime(1970);
        return aAt.compareTo(bAt);
      });
    return upcoming.isEmpty ? null : upcoming.first;
  }

  List<ChartPoint> _weekLessonPoints(AppLocalizations l10n) {
    final now = DateTime.now();
    final start = DateTime(now.year, now.month, now.day)
        .subtract(const Duration(days: 6));
    final counts = List<double>.filled(7, 0);
    for (final l in _lessons) {
      final d = DateTime.tryParse('${l['startAt']}')?.toLocal();
      if (d == null) continue;
      final day = DateTime(d.year, d.month, d.day);
      final i = day.difference(start).inDays;
      if (i >= 0 && i < 7) counts[i] += 1;
    }
    return List.generate(7, (i) {
      final d = start.add(Duration(days: i));
      return ChartPoint(l10n.weekdayShort(d.weekday), counts[i]);
    });
  }

  Widget _buildSchedule() {
    final l10n = context.l10n;
    final byDay = <String, List<Map<String, dynamic>>>{};
    for (final l in _lessons) {
      byDay.putIfAbsent('${l['dateKey']}', () => []).add(l);
    }
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 28),
      children: [
        if (_error != null) ...[
          PremiumAlert(message: _error!),
          const SizedBox(height: 12),
        ],
        PremiumCard(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          onTap: () => _openPage(const TimetableScreen()),
          child: Row(
            children: [
              Icon(Icons.calendar_view_week_rounded, color: AppColors.accent),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  l10n.timetableTitle,
                  style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                ),
              ),
              Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
            ],
          ),
        ),
        const SizedBox(height: 10),
        if (byDay.isEmpty)
          PremiumCard(
            padding: const EdgeInsets.all(8),
            child: EmptyState(
              icon: Icons.event_busy_outlined,
              title: _className == null ? l10n.timetableNoClass : l10n.timetableEmptyDay,
            ),
          ),
        for (final entry in byDay.entries) ...[
          const SizedBox(height: 8),
          SectionTitle(title: _dayTitle(l10n, DateTime.parse(entry.key))),
          const SizedBox(height: 8),
          ...entry.value.map(_lessonCard),
        ],
      ],
    );
  }

  String _dayTitle(AppLocalizations l10n, DateTime d) {
    final date = '${d.day.toString().padLeft(2, '0')}.${d.month.toString().padLeft(2, '0')}';
    return '${l10n.weekdayShort(d.weekday)} · $date';
  }

  Widget _lessonCard(Map<String, dynamic> lesson) {
    final subject = lesson['subject'] as Map<String, dynamic>?;
    final hex = subject?['color']?.toString() ?? '';
    final color = hex.length == 7 && hex.startsWith('#')
        ? Color(0xFF000000 | (int.tryParse(hex.substring(1), radix: 16) ?? 0))
        : AppColors.accent;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: PremiumCard(
        padding: const EdgeInsets.all(14),
        onTap: () => _openPage(const TimetableScreen()),
        child: Row(
          children: [
            Container(
              width: 4,
              height: 44,
              decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(2)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${lesson['title'] ?? ''}',
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 16,
                      color: AppColors.text,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    _detailsLine(lesson),
                    style: TextStyle(fontSize: 13, color: AppColors.textMuted),
                  ),
                ],
              ),
            ),
            Text(
              _formatWhen(lesson).split(' · ').last,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: AppColors.textMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildProfile() {
    final l10n = context.l10n;
    final first = (_user?['firstName'] as String?)?.trim() ?? '';
    final initial = first.isNotEmpty ? first.substring(0, 1) : 'O';
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
      children: [
        ProfileHeader(
          name: '${_user?['firstName'] ?? ''} ${_user?['lastName'] ?? ''}'.trim(),
          subtitle: _user?['phone'] ?? '',
          initial: initial,
          trailing: StatusChip(
            label: l10n.roleLabel('STUDENT'),
            color: AppColors.accent,
            bg: AppColors.accentSoft,
          ),
        ),
        const SizedBox(height: 12),
        PremiumCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: Column(
            children: [
              SettingsTile(
                icon: Icons.description_outlined,
                iconColor: AppColors.accent,
                iconBg: AppColors.accentSoft,
                title: l10n.studyContract,
                subtitle: (_study?['pendingContracts'] is num &&
                        (_study!['pendingContracts'] as num) > 0)
                    ? l10n.studyPendingContracts(
                        (_study!['pendingContracts'] as num).toInt(),
                      )
                    : l10n.studyContractSubtitle,
                onTap: () => _openPage(const StudentContractsScreen()),
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.calendar_view_week_rounded,
                iconColor: AppColors.accent,
                iconBg: AppColors.accentSoft,
                title: l10n.timetableTitle,
                subtitle: l10n.timetableSubtitle,
                onTap: () => _openPage(const TimetableScreen()),
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.fact_check_outlined,
                iconColor: AppColors.success,
                iconBg: AppColors.successSoft,
                title: l10n.attTitle,
                subtitle: l10n.attLast30,
                onTap: () => _openPage(const AttendanceScreen()),
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.grade_outlined,
                iconColor: AppColors.primary,
                iconBg: AppColors.primarySoft,
                title: l10n.gradesTitle,
                subtitle: l10n.gradesSubtitle,
                onTap: () => _openPage(const GradesScreen()),
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.payments_outlined,
                iconColor: AppColors.warning,
                iconBg: AppColors.warningSoft,
                title: l10n.studentPayments,
                subtitle: l10n.studentPaymentsSubtitle,
                onTap: () => _openPage(const StudentPaymentsScreen()),
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.folder_outlined,
                iconColor: AppColors.sky,
                iconBg: AppColors.primarySoft,
                title: l10n.studentMyDocuments,
                subtitle: l10n.studentDocumentsSubtitle,
                onTap: () => _openPage(const StudentDocumentsScreen()),
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.shield_outlined,
                iconColor: AppColors.warning,
                iconBg: AppColors.warningSoft,
                title: l10n.standingTitle,
                subtitle: l10n.standingSubtitle,
                onTap: () => _openPage(const StudentStandingScreen()),
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.star_outline_rounded,
                iconColor: AppColors.accent,
                iconBg: AppColors.accentSoft,
                title: l10n.ratingTitle,
                subtitle: l10n.ratingStudentSubtitle,
                onTap: () => _openPage(const StaffRatingScreen(asStudent: true)),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        PremiumCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: Column(
            children: [
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.language_rounded,
                iconColor: AppColors.sky,
                iconBg: AppColors.primarySoft,
                title: l10n.language,
                subtitle: _language.label,
                onTap: () async {
                  await Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => StaffProfileLanguageScreen(
                        onChanged: (lang) {
                          widget.onLanguageChanged?.call(lang);
                          if (mounted) setState(() => _language = lang);
                        },
                      ),
                    ),
                  );
                  final lang = await AppPreferences.getLanguage();
                  if (mounted) setState(() => _language = lang);
                },
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.dark_mode_outlined,
                iconColor: AppColors.accent,
                iconBg: AppColors.accentSoft,
                title: l10n.theme,
                subtitle: _themeMode.label(l10n),
                onTap: () async {
                  await Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => StaffProfileThemeScreen(
                        onChanged: (mode) {
                          widget.onThemeChanged?.call(mode);
                          if (mounted) setState(() => _themeMode = mode);
                        },
                      ),
                    ),
                  );
                  final theme = await AppPreferences.getThemeMode();
                  if (mounted) setState(() => _themeMode = theme);
                },
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.system_update_rounded,
                iconColor: (_version?.updateAvailable ?? false)
                    ? AppColors.success
                    : AppColors.accent,
                iconBg: (_version?.updateAvailable ?? false)
                    ? AppColors.success.withValues(alpha: 0.12)
                    : AppColors.primarySoft,
                title: l10n.appUpdate,
                subtitle: _version == null
                    ? l10n.loading
                    : (_version!.updateAvailable
                        ? l10n.appUpdateAvailable(
                            '${_version!.latestVersion} (${_version!.latestBuild})',
                          )
                        : l10n.appUpdateCurrent(
                            '${_version!.version} (${_version!.build})',
                          )),
                trailing: _updateBusy
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : null,
                onTap: _openAppUpdate,
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        PremiumCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: SettingsTile(
            icon: Icons.logout_rounded,
            iconColor: AppColors.danger,
            iconBg: AppColors.dangerSoft,
            title: l10n.logout,
            subtitle: l10n.studentLogoutSubtitle,
            trailing: const SizedBox.shrink(),
            onTap: () => AuthActions.logout(),
          ),
        ),
      ],
    );
  }
}
