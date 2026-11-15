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
import '../services/location_service.dart';
import '../services/student_lesson_reminder_service.dart';
import '../services/student_location_sharing_service.dart';
import '../theme/app_colors.dart';
import '../utils/app_datetime.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';
import '../widgets/dashboard_widgets.dart';
import 'lesson_booking_screen.dart';
import 'profile/staff_notifications_inbox_screen.dart';
import 'profile/staff_profile_screens.dart';
import 'student_contracts_screen.dart';
import 'student_documents_screen.dart';
import 'student_lessons_screen.dart';
import 'student_payments_screen.dart';
import 'student_standing_screen.dart';
import 'student_test_exam_screen.dart';
import 'profile/staff_rating_screen.dart';
import '../utils/format_text.dart';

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
  final _locationSharing = StudentLocationSharingService.instance;
  int _tab = 0;
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _user;
  Map<String, dynamic>? _study;
  Map<String, dynamic>? _standing;
  List<Map<String, dynamic>> _lessons = [];
  List<Map<String, dynamic>> _practical = [];
  List<Map<String, dynamic>> _theory = [];
  int _unreadCount = 0;
  AppLanguage _language = AppLanguage.uz;
  AppThemeMode _themeMode = AppThemeMode.system;
  AppVersionInfo? _version;
  bool _updateBusy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _locationSharing.addListener(_onLocationSharingChanged);
    _locationSharing.initialize();
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    AppRefreshBus.instance.start();
    _loadPrefs();
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _locationSharing.removeListener(_onLocationSharingChanged);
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

  void _onLocationSharingChanged() {
    if (mounted) setState(() {});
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

  Future<void> _retryMandatoryGps() async {
    final l10n = context.l10n;
    await _locationSharing.ensureMandatory();
    if (!mounted) return;
    if (_locationSharing.error != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(_locationSharing.error!),
          action: SnackBarAction(
            label: l10n.gpsOpenSettings,
            onPressed: LocationService.openAppSettings,
          ),
        ),
      );
    }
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
      final from = DateTime.now().subtract(const Duration(days: 1));
      final to = DateTime.now().add(const Duration(days: 45));
      final query = Uri(
        queryParameters: {
          'from': from.toUtc().toIso8601String(),
          'to': to.toUtc().toIso8601String(),
        },
      ).query;
      final response = await ApiClient.get('/app/student/lessons?$query');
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
        final practical = (body['practical'] as List<dynamic>? ?? [])
            .cast<Map<String, dynamic>>();
        final theory = (body['theory'] as List<dynamic>? ?? [])
            .cast<Map<String, dynamic>>();
        _practical = practical;
        _theory = theory;
        _lessons = [...practical, ...theory]
          ..sort((a, b) {
            final aAt = DateTime.tryParse('${a['startAt']}') ?? DateTime(1970);
            final bAt = DateTime.tryParse('${b['startAt']}') ?? DateTime(1970);
            return aAt.compareTo(bAt);
          });
        unawaited(
          StudentLessonReminderService.instance.syncFromLessons(_lessons),
        );
      } else {
        _practical = [];
        _theory = [];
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

  Future<void> _openExamPicker() async {
    final l10n = context.l10n;
    final mode = await showModalBottomSheet<String>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                l10n.studentExamPrep,
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                l10n.studentExamPrepSubtitle,
                style: TextStyle(color: AppColors.textMuted, fontSize: 13),
              ),
              const SizedBox(height: 16),
              ListTile(
                leading: const Icon(Icons.quiz_outlined),
                title: Text(l10n.studentDyhxxTrainer),
                subtitle: Text(l10n.studentDyhxxTrainerSubtitle),
                onTap: () => Navigator.pop(ctx, 'dyhxx'),
              ),
              ListTile(
                leading: const Icon(Icons.assignment_outlined),
                title: Text(l10n.studentMockExam),
                subtitle: Text(l10n.studentMockExamSubtitle),
                onTap: () => Navigator.pop(ctx, 'mock'),
              ),
            ],
          ),
        ),
      ),
    );
    if (!mounted || mode == null) return;
    await _openPage(
      StudentTestExamScreen(
        mode: mode,
        count: mode == 'dyhxx' ? 20 : 10,
      ),
    );
  }

  Future<void> _openNotifications() async {
    await _openPage(const StaffNotificationsInboxScreen());
  }

  String _formatWhen(Map<String, dynamic> lesson) {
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

  String _instructorName(Map<String, dynamic> lesson) {
    final instructor = lesson['instructor'] as Map<String, dynamic>?;
    final name =
        '${instructor?['firstName'] ?? ''} ${instructor?['lastName'] ?? ''}'
            .trim();
    return name.isEmpty ? context.l10n.studentPracticalLesson : name;
  }

  String _detailsLine(Map<String, dynamic> lesson) {
    final vehicle = lesson['vehicle'] as Map<String, dynamic>?;
    final route = lesson['route'] as Map<String, dynamic>?;
    final instructor = lesson['instructor'] as Map<String, dynamic>?;
    final instructorName =
        '${instructor?['firstName'] ?? ''} ${instructor?['lastName'] ?? ''}'
            .trim();
    final group = lesson['group'] as Map<String, dynamic>?;
    final parts = <String>[
      if (instructorName.isNotEmpty) instructorName,
      if (vehicle?['plateNumber'] != null) formatPlate(vehicle!['plateNumber']),
      if (route?['name'] != null) '${route!['name']}',
      if (group?['name'] != null) '${group!['name']}',
      if (lesson['location'] != null && '${lesson['location']}'.isNotEmpty)
        '${lesson['location']}',
    ];
    return parts.where((p) => p.trim().isNotEmpty).join(' · ');
  }

  String _attendanceLine(Map<String, dynamic> attendance, AppLocalizations l10n) {
    final inn = AppDateTime.tryParseLocal('${attendance['checkedInAt']}');
    final out = AppDateTime.tryParseLocal('${attendance['checkedOutAt']}');
    if (inn == null) return l10n.lessonAutoAttendanceHint;
    if (out == null) {
      return '${l10n.cameAt}: ${AppDateTime.dateTime(inn)}';
    }
    return '${l10n.cameAt}: ${AppDateTime.dateTime(inn)} · ${l10n.checkOut}: ${AppDateTime.time(out)}';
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
    final theory = (_study?['theoryAttended'] as num?)?.toInt() ?? 0;
    final practical = (_study?['practicalAttended'] as num?)?.toInt() ?? 0;
    return PremiumCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            groupName?.isNotEmpty == true ? groupName! : l10n.studyNoGroup,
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
              _studyStat(l10n.studyTheory, '$theory'),
              _studyStat(l10n.studyPractical, '$practical'),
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
                  ? l10n.studentNoBooking
                  : (next['type'] == 'PRACTICAL'
                      ? l10n.lessonPractical
                      : l10n.lessonTheory),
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
          onTap: !_locationSharing.isTracking ? _retryMandatoryGps : null,
          child: Row(
            children: [
              IconBadge(
                icon: _locationSharing.isTracking
                    ? Icons.location_on_rounded
                    : Icons.location_off_outlined,
                color: _locationSharing.isTracking
                    ? AppColors.success
                    : (_locationSharing.error != null
                        ? AppColors.danger
                        : AppColors.textMuted),
                bg: _locationSharing.isTracking
                    ? AppColors.successSoft
                    : (_locationSharing.error != null
                        ? AppColors.dangerSoft
                        : AppColors.primarySoft),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.studentLocationSharing,
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        color: AppColors.text,
                      ),
                    ),
                    Text(
                      _locationSharing.error ??
                          (_locationSharing.lessonTracking
                              ? (_locationSharing.lessonLabel ??
                                  'Dars davomida GPS kuzatuv yoqilgan')
                              : (_locationSharing.enabled
                                  ? l10n.studentLocationActive
                                  : l10n.studentLocationDisabled)),
                      style: TextStyle(
                        fontSize: 12,
                        color: _locationSharing.error != null
                            ? AppColors.danger
                            : AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 5,
                ),
                decoration: BoxDecoration(
                  color: _locationSharing.isTracking
                      ? AppColors.primarySoft
                      : AppColors.dangerSoft,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  _locationSharing.isTracking ? 'ON' : l10n.gpsEnable,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: _locationSharing.isTracking
                        ? AppColors.accent
                        : AppColors.danger,
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 18),
        SectionTitle(title: l10n.lessonPracticalTitle),
        const SizedBox(height: 8),
        if (_practical.isEmpty)
          PremiumCard(
            padding: const EdgeInsets.all(8),
            child: EmptyState(
              icon: Icons.directions_car_outlined,
              title: l10n.lessonEmpty,
              subtitle: l10n.lessonEmptyHintPractical,
            ),
          )
        else
          ..._practical.map(_lessonCard),
        const SizedBox(height: 18),
        SectionTitle(title: l10n.lessonTheoryTitle),
        const SizedBox(height: 8),
        if (_theory.isEmpty)
          PremiumCard(
            padding: const EdgeInsets.all(8),
            child: EmptyState(
              icon: Icons.menu_book_outlined,
              title: l10n.lessonEmpty,
              subtitle: l10n.lessonEmptyHintTheory,
            ),
          )
        else
          ..._theory.map(_lessonCard),
      ],
    );
  }

  Widget _lessonCard(Map<String, dynamic> lesson) {
    final l10n = context.l10n;
    final isPractical = lesson['type'] == 'PRACTICAL';
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: PremiumCard(
        padding: const EdgeInsets.all(14),
        onTap: () => _openPage(const StudentLessonsScreen()),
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
                        ? AppColors.accentSoft
                        : AppColors.primarySoft,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    isPractical ? l10n.lessonPractical : l10n.lessonTheory,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color:
                          isPractical ? AppColors.accent : AppColors.primary,
                    ),
                  ),
                ),
                const Spacer(),
                Text(
                  _formatWhen(lesson),
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: AppColors.textMuted,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              lesson['title']?.toString().trim().isNotEmpty == true
                  ? '${lesson['title']}'
                  : _instructorName(lesson),
              style: TextStyle(
                fontWeight: FontWeight.w700,
                fontSize: 16,
                color: AppColors.text,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              _detailsLine(lesson),
              style: TextStyle(
                fontSize: 13,
                color: AppColors.textMuted,
              ),
            ),
            if (lesson['attendance'] is Map &&
                (lesson['attendance'] as Map)['checkedInAt'] != null) ...[
              const SizedBox(height: 6),
              Text(
                _attendanceLine(lesson['attendance'] as Map<String, dynamic>, l10n),
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w600,
                  color: AppColors.success,
                ),
              ),
            ],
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
                icon: Icons.fact_check_outlined,
                iconColor: AppColors.success,
                iconBg: AppColors.successSoft,
                title: l10n.lessonMyLessons,
                subtitle: l10n.lessonMyLessonsSubtitle,
                onTap: () => _openPage(const StudentLessonsScreen()),
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.event_available_outlined,
                iconColor: AppColors.accent,
                iconBg: AppColors.accentSoft,
                title: l10n.studentBooking,
                subtitle: l10n.studentBookLessonHint,
                onTap: () => _openPage(const LessonBookingScreen()),
              ),
              Divider(height: 1, indent: 56, color: AppColors.border),
              SettingsTile(
                icon: Icons.quiz_outlined,
                iconColor: AppColors.sky,
                iconBg: AppColors.primarySoft,
                title: l10n.studentExamPrep,
                subtitle: l10n.studentExamPrepSubtitle,
                onTap: _openExamPicker,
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
              SettingsTile(
                icon: Icons.my_location_rounded,
                iconColor: _locationSharing.isTracking
                    ? AppColors.accent
                    : AppColors.danger,
                iconBg: _locationSharing.isTracking
                    ? AppColors.primarySoft
                    : AppColors.dangerSoft,
                title: l10n.studentLocationSharing,
                subtitle: _locationSharing.error ??
                    (_locationSharing.lessonTracking
                        ? (_locationSharing.lessonLabel ??
                            l10n.studentLocationActive)
                        : (_locationSharing.isTracking
                            ? l10n.studentLocationActive
                            : l10n.studentLocationDisabled)),
                trailing: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: _locationSharing.isTracking
                        ? AppColors.primarySoft
                        : AppColors.dangerSoft,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    _locationSharing.isTracking ? 'ON' : l10n.gpsEnable,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      color: _locationSharing.isTracking
                          ? AppColors.accent
                          : AppColors.danger,
                    ),
                  ),
                ),
                onTap: !_locationSharing.isTracking
                    ? _retryMandatoryGps
                    : null,
              ),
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
