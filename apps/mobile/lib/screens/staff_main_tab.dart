import 'dart:async';
import 'dart:convert';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/active_branch_service.dart';
import '../services/api_client.dart';
import '../services/app_refresh_bus.dart';
import '../services/location_service.dart';
import '../services/offline_sync.dart';
import '../services/role_access.dart';
import '../theme/app_colors.dart';
import '../widgets/dashboard_widgets.dart';
import '../widgets/empty_state.dart';
import '../widgets/hero_week_strip.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/qr_attendance_dialog.dart';
import '../utils/app_datetime.dart';
import 'profile/staff_payroll_screen.dart';
import 'mechanic_fleet_manage_screen.dart';
import 'mechanic_practical_screen.dart';
import 'group_leader_swap_screen.dart';
import 'admin/admin_staff_attendance_screen.dart';
import 'admin/admin_widgets.dart';
import 'cameras_screen.dart';
import 'mechanic_work_hub.dart';
import '../utils/format_text.dart';

class StaffMainTab extends StatefulWidget {
  final bool isInstructor;
  final Map<String, dynamic>? user;
  final void Function(String tabLabel)? onOpenTab;

  const StaffMainTab({
    super.key,
    this.isInstructor = false,
    this.user,
    this.onOpenTab,
  });

  @override
  State<StaffMainTab> createState() => _StaffMainTabState();
}

class _StaffMainTabState extends State<StaffMainTab> {
  Map<String, dynamic>? _user;
  List<dynamic> _bookings = [];
  List<dynamic> _schedules = [];
  List<dynamic> _weekSchedules = [];
  List<dynamic> _students = [];
  Map<String, dynamic>? _leaderToday;
  List<ChartPoint> _enrollmentTrend = [];
  Map<String, dynamic>? _dashboard;
  Map<String, dynamic>? _attendanceStats;
  Map<String, dynamic>? _workload;
  Map<String, dynamic>? _driveToday;
  int _pendingSync = 0;
  bool _isOnline = true;
  bool _loading = true;
  bool _hasMultipleBranches = false;
  String? _studentsError;
  final Set<String> _markingIds = {};
  final _branchScope = ActiveBranchService.instance;
  StreamSubscription<List<ConnectivityResult>>? _connectivitySub;

  String get _role =>
      (_user?['role'] as String?) ?? (widget.user?['role'] as String?) ?? '';

  bool get _isDirectorLike => RoleAccess.isOrgAdmin(_user);

  bool get _isGroupLeader => _role == 'GROUP_LEADER';
  bool get _isRegistrar => _role == 'REGISTRAR';
  bool get _isAccountant => _role == 'ACCOUNTANT';
  bool get _isTheory => _role == 'THEORY_TEACHER';
  bool get _isMechanic => _role == 'MECHANIC';
  bool get _showOrgAnalytics =>
      _isDirectorLike || _isRegistrar || _isAccountant || _isTheory;

  bool get _canListStudents => RoleAccess.canViewStudents(_user);

  @override
  void initState() {
    super.initState();
    _branchScope.addListener(_onBranchChanged);
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    _load();
    _connectivitySub = Connectivity().onConnectivityChanged.listen((result) {
      final online = !result.contains(ConnectivityResult.none);
      if (!mounted) return;
      setState(() => _isOnline = online);
      if (online) _syncPending();
    });
  }

  @override
  void dispose() {
    _connectivitySub?.cancel();
    _branchScope.removeListener(_onBranchChanged);
    AppRefreshBus.instance.removeListener(_onLiveRefresh);
    super.dispose();
  }

  void _onLiveRefresh() {
    if (!mounted || _loading) return;
    unawaited(_load(silent: true));
  }

  void _onBranchChanged() {
    if (!mounted || _loading) return;
    if (RoleAccess.isOrgAdmin(_user)) {
      _load();
    }
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) setState(() => _loading = true);
    try {
      // Bus allaqachon /app/me yangilagan bo‘lishi mumkin; silent da kesh yetarli.
      if (silent) {
        _user = await ApiClient.getUser() ?? widget.user;
      } else {
        _user = await ApiClient.refreshUser() ??
            await ApiClient.getUser() ??
            widget.user;
      }
      final orgId = _user?['organizationId'] as String?;

      if (orgId != null && RoleAccess.isOrgAdmin(_user)) {
        await _branchScope.ensureLoaded(user: _user);
        _hasMultipleBranches = _branchScope.isMultiBranch;
      }

      final futures = <Future>[];

      futures.add(_loadSchedules());

      if (widget.isInstructor) {
        futures.add(_loadInstructor());
      }

      if (_showOrgAnalytics && orgId != null) {
        futures.add(_loadOrgDashboard(orgId));
        futures.add(_loadEnrollmentTrend(orgId));
      }

      if (_isGroupLeader) {
        futures.add(_loadLeaderToday());
      }

      if (_canListStudents && orgId != null && !_isGroupLeader) {
        futures.add(_loadStudents(orgId));
      }

      if (_isDirectorLike && orgId != null) {
        futures.add(_loadAttendanceDashboard(orgId));
        futures.add(_loadWorkload(orgId));
      }

      if (_isAccountant && orgId != null) {
        futures.add(_loadAttendanceDashboard(orgId));
      }

      await Future.wait(futures);
      _mergeWeekFromLeaderToday();
    } catch (_) {
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadInstructor() async {
    final instructorId = _user?['id'];
    if (instructorId != null) {
      final now = DateTime.now();
      final from = DateTime(
        now.year,
        now.month,
        now.day,
      ).toUtc().toIso8601String();
      final to = DateTime(
        now.year,
        now.month,
        now.day,
        23,
        59,
        59,
      ).toUtc().toIso8601String();
      final res = await ApiClient.get(
        '/instructors/$instructorId/bookings?from=$from&to=$to',
      );
      if (res.statusCode == 200) {
        _bookings = jsonDecode(res.body) as List<dynamic>;
      }
    }
    try {
      final driveRes = await ApiClient.get('/app/instructor/drive-today');
      if (driveRes.statusCode == 200) {
        _driveToday = jsonDecode(driveRes.body) as Map<String, dynamic>;
      }
    } catch (_) {
      _driveToday = null;
    }
    final pending = await OfflineSyncService.getPending();
    _pendingSync = pending.length;
  }

  Future<void> _loadSchedules() async {
    try {
      final res = await ApiClient.get('/app/work-schedule/today');
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        _schedules = data['schedules'] as List<dynamic>? ?? [];
        _weekSchedules = data['weekSchedules'] as List<dynamic>? ?? [];
      } else {
        _schedules = [];
        _weekSchedules = [];
      }
    } catch (_) {
      _schedules = [];
      _weekSchedules = [];
    }
  }

  Future<void> _loadOrgDashboard(String orgId) async {
    try {
      final res = await ApiClient.get(
        '/organizations/$orgId/reports/dashboard',
      );
      if (res.statusCode == 200) {
        _dashboard = jsonDecode(res.body) as Map<String, dynamic>;
      }
    } catch (_) {}
  }

  Future<void> _loadEnrollmentTrend(String orgId) async {
    try {
      final res = await ApiClient.get(
        '/organizations/$orgId/reports/enrollment-trend?months=6',
      );
      if (res.statusCode == 200) {
        final list = jsonDecode(res.body) as List<dynamic>;
        _enrollmentTrend = list.map((e) {
          final m = e as Map<String, dynamic>;
          final parts = (m['month']?.toString() ?? '').split('-');
          final monthNum =
              int.tryParse(parts.length >= 2 ? parts[1] : '1') ?? 1;
          return ChartPoint(
            'm$monthNum',
            (m['enrollments'] as num?)?.toDouble() ?? 0,
          );
        }).toList();
      }
    } catch (_) {}
  }

  Future<void> _loadStudents(String orgId) async {
    try {
      final branch = _branchScope.branchQuery;
      final sep = branch.isEmpty ? '?' : '$branch&';
      final res = await ApiClient.get(
        '/organizations/$orgId/students${sep}limit=12&page=1',
      );
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        if (body is Map && body['data'] is List) {
          _students = body['data'] as List<dynamic>;
          _studentsError = null;
        } else if (body is List) {
          _students = body;
          _studentsError = null;
        }
      } else {
        _studentsError = 'failed';
      }
    } catch (_) {
      _studentsError = 'failed';
    }
  }

  Future<void> _loadLeaderToday() async {
    try {
      final res = await ApiClient.get('/app/group-leader/today');
      if (res.statusCode == 200) {
        _leaderToday = jsonDecode(res.body) as Map<String, dynamic>;
        final students = _leaderToday?['students'] as List<dynamic>? ?? [];
        _students = students;
      }
    } catch (_) {}
  }

  void _mergeWeekFromLeaderToday() {
    if (_weekSchedules.isNotEmpty) return;
    final work = _leaderToday?['work'] as Map<String, dynamic>?;
    if (work == null) return;
    _weekSchedules = work['weekSchedules'] as List<dynamic>? ?? [];
    if (_schedules.isEmpty) {
      _schedules = work['schedules'] as List<dynamic>? ?? [];
    }
  }

  List<HeroWeekDay> get _heroWeekDays {
    if (_weekSchedules.isEmpty) return const [];
    return HeroWeekStrip.fromSchedules(_weekSchedules);
  }

  Future<void> _markLeaderAttendance(
    String studentId,
    String scheduleId,
    String status,
  ) async {
    if (_markingIds.contains(studentId)) return;
    setState(() => _markingIds.add(studentId));
    try {
      final res = await ApiClient.post('/attendance', {
        'scheduleId': scheduleId,
        'studentId': studentId,
        'status': status,
      });
      if (res.statusCode >= 200 && res.statusCode < 300) {
        await _loadLeaderToday();
        if (mounted) {
          final l10n = context.l10n;
          setState(() {});
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(status == 'PRESENT' ? l10n.checkIn : l10n.checkOut),
            ),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('$e')));
      }
    } finally {
      if (mounted) setState(() => _markingIds.remove(studentId));
    }
  }

  Future<void> _openStudentFinance(String studentId, String studentName) async {
    final l10n = context.l10n;
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => _LeaderStudentFinanceSheet(
        studentId: studentId,
        studentName: studentName,
        l10n: l10n,
      ),
    );
  }

  Future<void> _loadAttendanceDashboard(String orgId) async {
    try {
      final res = await ApiClient.get(
        '/organizations/$orgId/staff-attendance/dashboard${_branchScope.branchQuery}',
      );
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        _attendanceStats = body['stats'] as Map<String, dynamic>?;
      }
    } catch (_) {}
  }

  Future<void> _loadWorkload(String orgId) async {
    try {
      final res = await ApiClient.get('/organizations/$orgId/reports/workload');
      if (res.statusCode == 200) {
        _workload = jsonDecode(res.body) as Map<String, dynamic>;
      }
    } catch (_) {}
  }

  Future<void> _syncPending() async {
    if (!widget.isInstructor) return;
    final synced = await OfflineSyncService.syncPending((record) async {
      final res = await ApiClient.post('/attendance', record);
      final code = res.statusCode;
      if (code >= 200 && code < 300) return true;
      // 4xx — yozuv yaroqsiz (dars o'chirilgan, ruxsat yo'q va h.k.): qayta yuborish foydasiz.
      // 401/408/429 va 5xx — vaqtinchalik, navbatda qoladi.
      if (code >= 400 && code < 500 && code != 401 && code != 408 && code != 429) {
        return true;
      }
      return false;
    });
    final remaining = await OfflineSyncService.pendingCount();
    if (mounted) setState(() => _pendingSync = remaining);
    if (synced > 0 && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.syncedAttendance(synced))),
      );
    }
  }

  Future<void> _markAttendance(String scheduleId, String studentId) async {
    if (scheduleId.isEmpty || studentId.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.lessonDataIncomplete)),
      );
      return;
    }

    final key = 'gps:$scheduleId:$studentId';
    if (_markingIds.contains(key)) return;
    final errorText = context.l10n.error;
    setState(() => _markingIds.add(key));
    try {
      final pos = await LocationService.getVerifiedPosition();
      final record = {
        'scheduleId': scheduleId,
        'studentId': studentId,
        'status': 'PRESENT',
        'gpsLat': pos.latitude,
        'gpsLng': pos.longitude,
      };

      if (_isOnline) {
        final res = await ApiClient.post('/attendance', record);
        if (res.statusCode == ApiClient.networkErrorStatus) {
          // Internet uzildi — yozuv yo‘qolmasin, keyin sinxron qilinadi.
          await OfflineSyncService.queueAttendance(record);
          if (!mounted) return;
          setState(() => _pendingSync++);
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text(context.l10n.savedOffline)));
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          throw Exception(
            ApiClient.messageFromBody(res.body) ?? errorText,
          );
        }
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(context.l10n.attendanceMarked)),
          );
        }
      } else {
        await OfflineSyncService.queueAttendance(record);
        if (mounted) setState(() => _pendingSync++);
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text(context.l10n.savedOffline)));
        }
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            e.toString().replaceFirst('Exception: ', ''),
            style: TextStyle(color: AppColors.onColor(AppColors.danger)),
          ),
          backgroundColor: AppColors.danger,
        ),
      );
    } finally {
      if (mounted) setState(() => _markingIds.remove(key));
    }
  }

  void _openTab(String label) {
    if (label == 'departures') {
      Navigator.of(context, rootNavigator: true).push(
        MaterialPageRoute(
          builder: (_) => AdminPageScaffold(
            title: context.l10n.mechanicTabDepartures,
            body: const MechanicWorkHub(embedded: true),
          ),
        ),
      );
      return;
    }
    if (_isDirectorLike) {
      if (label == 'attendance') {
        Navigator.of(context, rootNavigator: true).push(
          MaterialPageRoute(builder: (_) => const AdminStaffAttendanceScreen()),
        );
        return;
      }
      if (label == 'cameras') {
        Navigator.of(context, rootNavigator: true).push(
          MaterialPageRoute(
            builder: (_) => AdminPageScaffold(
              title: context.l10n.camerasTitle,
              body: const CamerasScreen(showHeader: false),
            ),
          ),
        );
        return;
      }
      if (label == 'admin') {
        widget.onOpenTab?.call('admin');
        return;
      }
    }
    widget.onOpenTab?.call(label);
  }

  String _greeting(AppLocalizations l10n) {
    final h = DateTime.now().hour;
    if (h >= 5 && h < 12) return l10n.greetMorning;
    if (h >= 12 && h < 17) return l10n.greetDay;
    if (h >= 17 && h < 21) return l10n.greetEvening;
    return l10n.greetNight;
  }

  String _dateLabel(AppLocalizations l10n) {
    final n = DateTime.now();
    final dow = n.weekday == 7 ? 0 : n.weekday;
    return '${l10n.dayShort(dow)}, ${n.day} ${l10n.monthShort(n.month)}';
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    if (_loading) {
      return LoadingView(message: l10n.loading);
    }

    final firstName = (_user?['firstName'] as String?)?.trim() ?? '';
    final lastName = (_user?['lastName'] as String?)?.trim() ?? '';
    final fullName = '$lastName $firstName'.trim();
    final displayName = fullName.isEmpty ? l10n.staff : fullName;

    return RefreshIndicator(
      onRefresh: _load,
      color: AppColors.accent,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
        children: [
          DashboardHero(
            greeting: _greeting(l10n),
            name: displayName,
            roleLabel: RoleAccess.roleLabel(_user?['role'] as String?, l10n),
            dateLabel: _dateLabel(l10n),
            periodIcon: DashboardHero.periodTheme(l10n).icon,
            weekStrip: _heroWeekDays.isEmpty
                ? null
                : HeroWeekStrip(
                    days: _heroWeekDays,
                    onOpenAttendance: () => _openTab('attendance'),
                  ),
          ),
          const SizedBox(height: 16),
          if (widget.isInstructor) ..._buildInstructorBody(),

          if (!widget.isInstructor && !_isGroupLeader && _heroWeekDays.isEmpty)
            ..._buildStaffWorkBanner(l10n),
          if (_isMechanic) ..._buildMechanicBody(l10n),
          if (_showOrgAnalytics) ..._buildAnalyticsBody(l10n),
          if (_isGroupLeader) ..._buildGroupLeaderBody(l10n),
          if (_canListStudents && !_isGroupLeader)
            ..._buildStudentsSection(l10n),
          if (widget.isInstructor) ..._buildInstructorLessons(l10n),
          if (_isDirectorLike) ..._buildWorkloadSection(l10n),
        ],
      ),
    );
  }

  List<Widget> _buildMechanicBody(AppLocalizations l10n) {
    return [
      PremiumCard(
        padding: const EdgeInsets.all(16),
        onTap: () => _openTab('departures'),
        child: Row(
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                color: AppColors.warningSoft,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(Icons.assignment_turned_in_rounded,
                  color: AppColors.warning),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.mechanicDepartureTitle,
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 16,
                      color: AppColors.text,
                    ),
                  ),
                  Text(
                    l10n.mechanicDepartureSubtitle,
                    style: TextStyle(
                      fontSize: 12,
                      color: AppColors.textMuted,
                    ),
                  ),
                ],
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
          ],
        ),
      ),
      const SizedBox(height: 10),
      PremiumCard(
        padding: const EdgeInsets.all(16),
        onTap: () {
          Navigator.of(context).push(
            MaterialPageRoute(
              builder: (_) => const MechanicPracticalScreen(),
            ),
          );
        },
        child: Row(
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                color: AppColors.accentSoft,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(Icons.event_available_rounded,
                  color: AppColors.accent),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.mechanicPracticalTitle,
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 16,
                      color: AppColors.text,
                    ),
                  ),
                  Text(
                    l10n.mechanicHomePracticalHint,
                    style: TextStyle(
                      fontSize: 12,
                      color: AppColors.textMuted,
                    ),
                  ),
                ],
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
          ],
        ),
      ),
      const SizedBox(height: 10),
      PremiumCard(
        padding: const EdgeInsets.all(16),
        onTap: () => _openTab('fleet'),
        child: Row(
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                color: AppColors.accentSoft,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(Icons.directions_car_filled_rounded,
                  color: AppColors.accent),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.mechanicFleetTitle,
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 16,
                      color: AppColors.text,
                    ),
                  ),
                  Text(
                    l10n.mechanicFleetSubtitle,
                    style: TextStyle(
                      fontSize: 12,
                      color: AppColors.textMuted,
                    ),
                  ),
                ],
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
          ],
        ),
      ),
      const SizedBox(height: 10),
      Row(
        children: [
          Expanded(
            child: PremiumCard(
              padding: const EdgeInsets.all(14),
              onTap: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => const MechanicFleetManageScreen(
                      initialTab: 1,
                    ),
                  ),
                );
              },
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.build_circle_outlined, color: AppColors.warning),
                  const SizedBox(height: 8),
                  Text(
                    l10n.mechanicTabService,
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  Text(
                    l10n.mechanicHomeServiceHint,
                    style: TextStyle(
                      fontSize: 11.5,
                      color: AppColors.textMuted,
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: PremiumCard(
              padding: const EdgeInsets.all(14),
              onTap: () => _openTab('attendance'),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.fact_check_outlined, color: AppColors.success),
                  const SizedBox(height: 8),
                  Text(
                    l10n.attendance,
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                  Text(
                    l10n.mechanicHomeAttendanceHint,
                    style: TextStyle(
                      fontSize: 11.5,
                      color: AppColors.textMuted,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
      const SizedBox(height: 16),
    ];
  }

  List<Widget> _buildStaffWorkBanner(AppLocalizations l10n) {
    if (_schedules.isNotEmpty) {
      return [
        PremiumCard(
          accentColor: AppColors.accentSoft,
          padding: const EdgeInsets.all(14),
          onTap: () => _openTab('attendance'),
          child: Row(
            children: [
              Icon(Icons.fact_check_rounded, color: AppColors.accent, size: 22),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.todayWorkDay,
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        color: AppColors.text,
                      ),
                    ),
                    Text(
                      _hasMultipleBranches
                          ? l10n.checkInOutAtAttendance
                          : '${_schedules.first['startTime'] ?? ''} – ${_schedules.first['endTime'] ?? ''}',
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
            ],
          ),
        ),
        const SizedBox(height: 16),
      ];
    }
    if (_weekSchedules.isNotEmpty) {
      return [
        PremiumCard(
          accentColor: AppColors.primarySoft,
          padding: const EdgeInsets.all(14),
          onTap: () => _openTab('attendance'),
          child: Row(
            children: [
              Icon(
                Icons.event_busy_outlined,
                color: AppColors.primary,
                size: 22,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.todayDayOffLong,
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        color: AppColors.text,
                      ),
                    ),
                    Text(
                      l10n.weeklyScheduleAtAttendance,
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
            ],
          ),
        ),
        const SizedBox(height: 16),
      ];
    }
    return const [];
  }

  List<Widget> _buildInstructorBody() {
    final l10n = context.l10n;
    final drive = _driveToday;
    final vehicle = drive?['vehicle'] as Map<String, dynamic>?;
    final speed = drive?['speed'] as Map<String, dynamic>?;
    final today = drive?['today'] as Map<String, dynamic>?;
    final route = drive?['route'] as Map<String, dynamic>?;
    final nearestFuel = drive?['nearestFuel'] as Map<String, dynamic>?;
    final practice = drive?['practice'] as Map<String, dynamic>?;
    final allowedFuel = (drive?['allowedFuel'] as List<dynamic>? ?? const [])
        .cast<dynamic>();
    final students = (drive?['students'] as List<dynamic>? ?? const [])
        .cast<dynamic>();
    final plateRaw = formatPlate(vehicle?['plateNumber']);
    final plate = plateRaw.isEmpty ? null : plateRaw;
    final currentKmh = (speed?['currentKmh'] as num?)?.toDouble();
    final speedingCount = (speed?['speedingCount'] as num?)?.toInt() ?? 0;
    final limitKmh = (speed?['limitKmh'] as num?)?.toDouble() ?? 80;
    final distanceKm = (today?['distanceKm'] as num?)?.toDouble() ?? 0;
    final overSpeed = currentKmh != null && currentKmh > limitKmh;
    final practiceReached = practice?['reached'] == true;
    final practiceInside = practice?['insideNow'] == true;
    final practiceDwell = (practice?['dwellMinutes'] as num?)?.toInt() ?? 0;
    final practiceTotalKm = (practice?['totalKm'] as num?)?.toDouble() ?? 0;
    final practiceInAreaKm = (practice?['inAreaKm'] as num?)?.toDouble() ?? 0;
    final practiceAreaName = practice?['areaName'] as String?;
    final practiceEnteredAt = practice?['enteredAt'] as String?;
    String? practiceEnteredLabel;
    if (practiceEnteredAt != null) {
      final dt = DateTime.tryParse(practiceEnteredAt)?.toLocal();
      if (dt != null) {
        practiceEnteredLabel =
            '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
      }
    }

    return [
      if (_pendingSync > 0) ...[
        PremiumCard(
          accentColor: AppColors.warningSoft,
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Icon(Icons.cloud_upload_rounded, color: AppColors.warning),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  l10n.offlineCount(_pendingSync),
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: AppColors.warning,
                  ),
                ),
              ),
              TextButton(onPressed: _syncPending, child: Text(l10n.sync)),
            ],
          ),
        ),
        const SizedBox(height: 12),
      ],
      DashboardSectionHeader(title: l10n.instructorDriveTitle),
      PremiumCard(
        padding: const EdgeInsets.all(16),
        onTap: () => _openTab('fleet'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(
                    color: AppColors.accentSoft,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    Icons.directions_car_rounded,
                    color: AppColors.accent,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        plate?.isNotEmpty == true
                            ? plate!
                            : l10n.instructorNoVehicle,
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 16,
                          color: AppColors.text,
                        ),
                      ),
                      Text(
                        vehicle != null
                            ? [vehicle['brand'], vehicle['model']]
                                  .whereType<String>()
                                  .where((s) => s.isNotEmpty)
                                  .join(' ')
                            : l10n.instructorOpenFleet,
                        style: TextStyle(
                          fontSize: 12.5,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
              ],
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: _DriveStatTile(
                    label: l10n.instructorSpeedNow,
                    value: currentKmh == null
                        ? '—'
                        : currentKmh.toStringAsFixed(currentKmh >= 10 ? 0 : 1),
                    unit: 'km/soat',
                    color: overSpeed ? AppColors.danger : AppColors.accent,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _DriveStatTile(
                    label: l10n.instructorDailyKm,
                    value: distanceKm.toStringAsFixed(distanceKm >= 10 ? 0 : 1),
                    unit: 'km',
                    color: AppColors.sky,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _DriveStatTile(
                    label: l10n.instructorSpeeding,
                    value: '$speedingCount',
                    unit: l10n.instructorTimes,
                    color: speedingCount > 0
                        ? AppColors.danger
                        : AppColors.success,
                  ),
                ),
              ],
            ),
            if (route != null) ...[
              const SizedBox(height: 14),
              Text(
                route['name'] as String? ?? l10n.instructorRoute,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: AppColors.text,
                ),
              ),
              const SizedBox(height: 6),
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: LinearProgressIndicator(
                  value:
                      (((route['progressPct'] as num?)?.toDouble() ?? 0) / 100)
                          .clamp(0.0, 1.0),
                  minHeight: 8,
                  backgroundColor: AppColors.border.withValues(alpha: 0.5),
                  color: (route['onRoute'] == true)
                      ? AppColors.accent
                      : AppColors.warning,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                l10n.instructorRouteProgress(
                  pct: '${(route['progressPct'] as num?)?.toInt() ?? 0}',
                  total: '${route['totalLengthKm'] ?? 0}',
                  left: '${route['remainingKm'] ?? 0}',
                ),
                style: TextStyle(
                  fontSize: 12,
                  color: AppColors.textMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ],
        ),
      ),
      const SizedBox(height: 12),
      if (practice != null) ...[
        PremiumCard(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(
                    Icons.fence_rounded,
                    color: practiceInside
                        ? AppColors.success
                        : practiceReached
                            ? AppColors.accent
                            : AppColors.textMuted,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      practiceAreaName?.isNotEmpty == true
                          ? practiceAreaName!
                          : 'Mashq poligoni',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        color: AppColors.text,
                      ),
                    ),
                  ),
                  Text(
                    practiceInside
                        ? 'Poligonda'
                        : practiceReached
                            ? 'Yetib bordi'
                            : 'Hali yetmagan',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: practiceInside
                          ? AppColors.success
                          : practiceReached
                              ? AppColors.accent
                              : AppColors.textMuted,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: _DriveStatTile(
                      label: 'Kirish',
                      value: practiceEnteredLabel ?? '—',
                      unit: '',
                      color: AppColors.accent,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _DriveStatTile(
                      label: 'Turish',
                      value: '$practiceDwell',
                      unit: 'daq',
                      color: AppColors.sky,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _DriveStatTile(
                      label: 'Dars km',
                      value: practiceTotalKm.toStringAsFixed(
                        practiceTotalKm >= 10 ? 0 : 1,
                      ),
                      unit: practiceInAreaKm > 0
                          ? '/ ${practiceInAreaKm.toStringAsFixed(1)}'
                          : 'km',
                      color: AppColors.warning,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
      ],
      if (nearestFuel != null || allowedFuel.isNotEmpty) ...[
        PremiumCard(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(
                    Icons.local_gas_station_rounded,
                    color: AppColors.warning,
                  ),
                  const SizedBox(width: 8),
                  Text(
                    l10n.instructorFuelTitle,
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
                ],
              ),
              if (nearestFuel != null) ...[
                const SizedBox(height: 10),
                Text(
                  nearestFuel['name'] as String? ?? '',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: AppColors.text,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  l10n.instructorFuelRemaining(
                    km: '${nearestFuel['distanceKm'] ?? 0}',
                  ),
                  style: TextStyle(
                    fontSize: 13,
                    color: AppColors.textMuted,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
              if (allowedFuel.isNotEmpty) ...[
                const SizedBox(height: 10),
                Text(
                  l10n.instructorFuelAllowed,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textMuted,
                  ),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final f in allowedFuel.take(6))
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 6,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.warningSoft,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          (f as Map)['name']?.toString() ?? '',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: AppColors.warning,
                          ),
                        ),
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 12),
      ],
      if (students.isNotEmpty) ...[
        DashboardSectionHeader(title: l10n.instructorStudentsOnCar),
        ...students.map((raw) {
          final s = raw as Map<String, dynamic>;
          final name = '${s['lastName'] ?? ''} ${s['firstName'] ?? ''}'.trim();
          final boarded = s['boarded'] == true;
          final completed = s['completed'] == true;
          final start = s['startAt']?.toString() ?? '';
          final time = start.length >= 16 ? start.substring(11, 16) : start;
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: PremiumCard(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              child: Row(
                children: [
                  Icon(
                    completed
                        ? Icons.check_circle_rounded
                        : boarded
                        ? Icons.airline_seat_recline_extra_rounded
                        : Icons.person_outline_rounded,
                    color: completed
                        ? AppColors.success
                        : boarded
                        ? AppColors.accent
                        : AppColors.textMuted,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name.isEmpty ? l10n.student : name,
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: AppColors.text,
                          ),
                        ),
                        Text(
                          [time, if (s['routeName'] != null) s['routeName']]
                              .whereType<String>()
                              .where((e) => e.isNotEmpty)
                              .join(' · '),
                          style: TextStyle(
                            fontSize: 12,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Text(
                    completed
                        ? l10n.lessonCompleted
                        : boarded
                        ? l10n.instructorBoarded
                        : l10n.instructorWaiting,
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w800,
                      color: completed
                          ? AppColors.success
                          : boarded
                          ? AppColors.accent
                          : AppColors.warning,
                    ),
                  ),
                ],
              ),
            ),
          );
        }),
        const SizedBox(height: 8),
      ],
      Row(
        children: [
          Expanded(
            child: PremiumCard(
              padding: const EdgeInsets.all(14),
              onTap: () => _openTab('attendance'),
              child: Row(
                children: [
                  Icon(Icons.fact_check_rounded, color: AppColors.accent),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l10n.titleAttendance,
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            color: AppColors.text,
                          ),
                        ),
                        Text(
                          l10n.subtitleAttendance,
                          style: TextStyle(
                            fontSize: 11.5,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: PremiumCard(
              padding: const EdgeInsets.all(14),
              onTap: () {
                Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const StaffPayrollScreen()),
                );
              },
              child: Row(
                children: [
                  Icon(Icons.payments_rounded, color: AppColors.primary),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l10n.payroll,
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            color: AppColors.text,
                          ),
                        ),
                        Text(
                          l10n.payrollSubtitle,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11.5,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
      const SizedBox(height: 16),
    ];
  }

  List<Widget> _buildAnalyticsBody(AppLocalizations l10n) {
    final d = _dashboard;
    final widgets = <Widget>[DashboardSectionHeader(title: l10n.statistics)];

    final trendPoints = _enrollmentTrend.map((p) {
      final monthNum = int.tryParse(p.label.replaceFirst('m', '')) ?? 1;
      return ChartPoint(l10n.monthShort(monthNum), p.value, color: p.color);
    }).toList();

    if (d != null) {
      final total = (d['totalStudents'] as num?)?.toInt() ?? 0;
      final active = (d['activeStudents'] as num?)?.toInt() ?? 0;
      final groups = (d['totalGroups'] as num?)?.toInt() ?? 0;
      final enrollments = (d['recentEnrollments'] as num?)?.toInt() ?? 0;
      final passRate = (d['passRate'] as num?)?.toDouble() ?? 0;
      final revenue = (d['monthlyRevenue'] as num?) ?? 0;
      final inactive = (total - active).clamp(0, total);

      final kpis = <DashboardKpi>[
        DashboardKpi(
          label: l10n.students,
          value: '$total',
          icon: Icons.groups_rounded,
          color: AppColors.accent,
        ),
        DashboardKpi(
          label: l10n.activeStudents,
          value: '$active',
          icon: Icons.verified_rounded,
          color: AppColors.success,
        ),
        DashboardKpi(
          label: l10n.groups,
          value: '$groups',
          icon: Icons.grid_view_rounded,
          color: AppColors.sky,
        ),
        DashboardKpi(
          label: l10n.newEnrollment,
          value: '$enrollments',
          icon: Icons.person_add_alt_1_rounded,
          color: AppColors.warning,
          hint: l10n.monthShortLabel,
        ),
      ];

      if (_isDirectorLike || _isAccountant) {
        kpis.addAll([
          DashboardKpi(
            label: l10n.monthlyRevenue,
            value: formatSomCompact(revenue),
            icon: Icons.payments_rounded,
            color: AppColors.accent,
            hint: l10n.som,
          ),
          DashboardKpi(
            label: l10n.testPassRate,
            value: '${passRate.toStringAsFixed(0)}%',
            icon: Icons.emoji_events_rounded,
            color: AppColors.danger,
          ),
        ]);
      }

      widgets.add(DashboardKpiGrid(items: kpis, columns: 3));
      widgets.add(const SizedBox(height: 14));

      if (trendPoints.isNotEmpty) {
        final totalTrend = trendPoints.fold<double>(0, (s, p) => s + p.value);
        widgets.add(
          DashboardLineChart(
            title: l10n.enrollmentTrend,
            subtitle: l10n.last6Months,
            points: trendPoints,
            color: AppColors.accent,
            footerLabel: l10n.last6Months,
            footerValue: totalTrend.toInt().toString(),
          ),
        );
        widgets.add(const SizedBox(height: 14));
      }

      if (total > 0 || active > 0) {
        widgets.add(
          DashboardDonutChart(
            title: l10n.studentsBreakdown,
            centerValue: '$total',
            centerLabel: l10n.totalLabel,
            slices: [
              DonutSlice(
                label: l10n.activeStudents,
                value: active.toDouble(),
                color: AppColors.success,
              ),
              DonutSlice(
                label: l10n.otherLabel,
                value: inactive.toDouble() == 0 && active == 0
                    ? 1
                    : inactive.toDouble(),
                color: AppColors.warning,
              ),
            ],
          ),
        );
        widgets.add(const SizedBox(height: 14));
      }
    } else if (trendPoints.isNotEmpty) {
      widgets.add(
        DashboardLineChart(
          title: l10n.enrollmentTrend,
          subtitle: l10n.last6Months,
          points: trendPoints,
          color: AppColors.accent,
        ),
      );
      widgets.add(const SizedBox(height: 14));
    }

    if (_attendanceStats != null && (_isDirectorLike || _isAccountant)) {
      final s = _attendanceStats!;
      widgets.add(
        DashboardDonutChart(
          title: l10n.staffAttendance,
          centerValue: '${s['atWork'] ?? 0}',
          centerLabel: l10n.atWork,
          slices: [
            DonutSlice(
              label: l10n.atWorkLabel,
              value: (s['atWork'] as num?)?.toDouble() ?? 0,
              color: AppColors.success,
            ),
            DonutSlice(
              label: l10n.late,
              value: (s['late'] as num?)?.toDouble() ?? 0,
              color: AppColors.warning,
            ),
            DonutSlice(
              label: l10n.leftWork,
              value: (s['left'] as num?)?.toDouble() ?? 0,
              color: AppColors.sky,
            ),
            DonutSlice(
              label: l10n.absentStaff,
              value: (s['absent'] as num?)?.toDouble() ?? 0,
              color: AppColors.danger,
            ),
          ],
        ),
      );
      widgets.add(const SizedBox(height: 14));
    }

    if (d == null && _enrollmentTrend.isEmpty) {
      widgets.add(
        PremiumCard(
          child: EmptyState(
            icon: Icons.insights_outlined,
            title: l10n.noStatisticsYet,
            subtitle: l10n.noStatisticsHint,
          ),
        ),
      );
      widgets.add(const SizedBox(height: 14));
    }

    return widgets;
  }

  List<Widget> _buildGroupLeaderBody(AppLocalizations l10n) {
    final today = _leaderToday;
    final stats = today?['stats'] as Map<String, dynamic>?;
    final students = List<Map<String, dynamic>>.from(
      (today?['students'] as List<dynamic>? ?? _students).map(
        (e) => Map<String, dynamic>.from(e as Map),
      ),
    );

    int rank(Map<String, dynamic> s) {
      if (s['inLesson'] == true) return 0;
      final att = s['attendanceStatus'] as String?;
      if (att == null) return 1;
      if (att == 'PRESENT' || att == 'LATE') return 2;
      if (att == 'ABSENT') return 3;
      return 4;
    }

    students.sort((a, b) {
      final r = rank(a).compareTo(rank(b));
      if (r != 0) return r;
      final na = '${a['lastName'] ?? ''} ${a['firstName'] ?? ''}';
      final nb = '${b['lastName'] ?? ''} ${b['firstName'] ?? ''}';
      return na.compareTo(nb);
    });

    String fmtTime(dynamic iso) {
      final at = AppDateTime.tryParseLocal(iso?.toString());
      return at == null ? '' : AppDateTime.time(at);
    }

    final present =
        (stats?['present'] as num?)?.toInt() ??
        students.where((s) => s['attendanceStatus'] == 'PRESENT').length;
    final absent =
        (stats?['absent'] as num?)?.toInt() ??
        students.where((s) => s['attendanceStatus'] == 'ABSENT').length;
    final late =
        (stats?['late'] as num?)?.toInt() ??
        students.where((s) => s['attendanceStatus'] == 'LATE').length;
    final unmarked =
        (stats?['unmarked'] as num?)?.toInt() ??
        students.where((s) => s['attendanceStatus'] == null).length;
    final inLesson =
        (stats?['inLesson'] as num?)?.toInt() ??
        students.where((s) => s['inLesson'] == true).length;
    final came = present + late;
    final total = students.length;

    final debtors =
        students
            .where((s) => ((s['debt'] as num?)?.toDouble() ?? 0) > 0)
            .toList()
          ..sort((a, b) {
            final da = (a['debt'] as num?)?.toDouble() ?? 0;
            final db = (b['debt'] as num?)?.toDouble() ?? 0;
            return db.compareTo(da);
          });
    final totalDebt =
        (stats?['totalDebt'] as num?)?.toDouble() ??
        debtors.fold<double>(
          0,
          (sum, s) => sum + ((s['debt'] as num?)?.toDouble() ?? 0),
        );

    return [
      PremiumCard(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        onTap: () {
          Navigator.of(context).push(
            MaterialPageRoute(
              builder: (_) => const GroupLeaderSwapScreen(),
            ),
          );
        },
        child: Row(
          children: [
            Icon(Icons.swap_horiz_rounded, color: AppColors.accent, size: 22),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                l10n.groupLeaderSwapCard,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: AppColors.text,
                ),
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
          ],
        ),
      ),
      const SizedBox(height: 12),
      PremiumCard(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        onTap: () => _openTab('attendance'),
        child: Row(
          children: [
            Icon(Icons.fact_check_rounded, color: AppColors.accent, size: 22),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                l10n.myCheckInOut,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: AppColors.text,
                ),
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
          ],
        ),
      ),
      const SizedBox(height: 16),

      DashboardSectionHeader(title: l10n.attendanceToday),
      DashboardDonutChart(
        title: l10n.presentAbsentChart,
        centerValue: '$total',
        centerLabel: l10n.studentCount,
        slices: [
          DonutSlice(
            label: l10n.checkIn,
            value: came.toDouble().clamp(0, double.infinity),
            color: AppColors.success,
          ),
          DonutSlice(
            label: l10n.checkOut,
            value: absent.toDouble().clamp(0, double.infinity),
            color: AppColors.danger,
          ),
          DonutSlice(
            label: l10n.unmarked,
            value: unmarked.toDouble().clamp(0, double.infinity),
            color: AppColors.warning,
          ),
          if (total == 0)
            DonutSlice(label: l10n.empty, value: 1, color: AppColors.border),
        ],
      ),
      const SizedBox(height: 12),
      DashboardBarChart(
        title: l10n.indicators,
        subtitle: inLesson > 0
            ? l10n.inLessonNowCount(inLesson)
            : l10n.todayStatus,
        color: AppColors.accent,
        points: [
          ChartPoint(l10n.checkIn, came.toDouble(), color: AppColors.success),
          ChartPoint(l10n.late, late.toDouble(), color: AppColors.warning),
          ChartPoint(l10n.checkOut, absent.toDouble(), color: AppColors.danger),
          ChartPoint(
            l10n.unmarkedShort,
            unmarked.toDouble(),
            color: AppColors.warning,
          ),
        ],
      ),
      const SizedBox(height: 18),

      DashboardSectionHeader(title: l10n.debtors),
      if (debtors.isEmpty)
        PremiumCard(
          child: EmptyState(
            icon: Icons.verified_rounded,
            title: l10n.noDebtors,
            subtitle: l10n.noDebtorsHint,
          ),
        )
      else ...[
        PremiumCard(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppColors.danger.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Icon(
                  Icons.account_balance_wallet_outlined,
                  color: AppColors.danger,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.totalDebt,
                      style: TextStyle(
                        fontSize: 12.5,
                        color: AppColors.textMuted,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      l10n.formatMoney(totalDebt),
                      style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w800,
                        color: AppColors.danger,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        PremiumCard(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
          child: Column(
            children: [
              for (final s in debtors)
                Builder(
                  builder: (context) {
                    final id = s['id'] as String? ?? '';
                    final name =
                        '${s['lastName'] ?? ''} ${s['firstName'] ?? ''}'.trim();
                    final debt = (s['debt'] as num?)?.toDouble() ?? 0;
                    final group = s['groupName']?.toString() ?? '';
                    final displayName = name.isEmpty ? l10n.student : name;
                    return DashboardStudentTile(
                      name: displayName,
                      subtitle: group.isEmpty
                          ? l10n.debtColon(l10n.formatMoney(debt))
                          : '$group · ${l10n.formatMoney(debt)}',
                      status: l10n.debtor,
                      statusColor: AppColors.danger,
                      onTap: id.isEmpty
                          ? null
                          : () => _openStudentFinance(id, displayName),
                    );
                  },
                ),
            ],
          ),
        ),
      ],
      const SizedBox(height: 18),

      DashboardSectionHeader(
        title: l10n.students,
        actionLabel: l10n.map,
        onAction: () => _openTab('students'),
      ),
      PremiumCard(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
        child: students.isEmpty
            ? Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: EmptyState(
                  icon: Icons.person_off_outlined,
                  title: l10n.noStudents,
                  subtitle: l10n.noStudentsHint,
                ),
              )
            : Column(
                children: [
                  for (final s in students)
                    Builder(
                      builder: (context) {
                        final id = s['id'] as String? ?? '';
                        final name =
                            '${s['lastName'] ?? ''} ${s['firstName'] ?? ''}'
                                .trim();
                        final att = s['attendanceStatus'] as String?;
                        final scheduleId = s['scheduleId'] as String?;
                        final busy = _markingIds.contains(id);
                        final lesson =
                            s['currentLesson'] as Map<String, dynamic>?;
                        final inLessonNow = s['inLesson'] == true;
                        final ins =
                            lesson?['instructor'] as Map<String, dynamic>?;
                        final veh = lesson?['vehicle'] as Map<String, dynamic>?;
                        final debt = (s['debt'] as num?)?.toDouble() ?? 0;

                        final statusLabel = l10n.attendanceStatusLabel(
                          att,
                          inLessonNow: inLessonNow,
                        );
                        final statusColor = inLessonNow
                            ? AppColors.sky
                            : switch (att) {
                                'PRESENT' => AppColors.success,
                                'ABSENT' => AppColors.danger,
                                'LATE' => AppColors.warning,
                                _ => AppColors.warning,
                              };

                        final subtitleParts = <String>[
                          if (s['groupName'] != null) s['groupName'].toString(),
                          if (debt > 0) l10n.debtInline(l10n.formatMoney(debt)),
                          if (inLessonNow) ...[
                            '${fmtTime(lesson?['startAt'])}–${fmtTime(lesson?['endAt'])}',
                            '${ins?['lastName'] ?? ''} ${ins?['firstName'] ?? ''}'
                                .trim(),
                            if (veh?['plateNumber'] != null)
                              formatPlate(veh!['plateNumber']),
                          ],
                        ].where((e) => e.isNotEmpty).toList();

                        final displayName = name.isEmpty ? l10n.student : name;

                        return Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Column(
                            children: [
                              DashboardStudentTile(
                                name: displayName,
                                subtitle: subtitleParts.isEmpty
                                    ? l10n.groupStudent
                                    : subtitleParts.join(' · '),
                                status: statusLabel,
                                statusColor: statusColor,
                                onTap: id.isEmpty
                                    ? null
                                    : () =>
                                          _openStudentFinance(id, displayName),
                              ),
                              if (scheduleId != null && !inLessonNow)
                                Padding(
                                  padding: const EdgeInsets.only(
                                    left: 4,
                                    right: 4,
                                    bottom: 4,
                                  ),
                                  child: Row(
                                    children: [
                                      Expanded(
                                        child: OutlinedButton(
                                          onPressed: busy
                                              ? null
                                              : () => _markLeaderAttendance(
                                                  id,
                                                  scheduleId,
                                                  'PRESENT',
                                                ),
                                          style: OutlinedButton.styleFrom(
                                            foregroundColor: AppColors.success,
                                            side: BorderSide(
                                              color: AppColors.success
                                                  .withValues(alpha: 0.4),
                                            ),
                                            minimumSize: const Size(0, 36),
                                          ),
                                          child: Text(l10n.checkIn),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: OutlinedButton(
                                          onPressed: busy
                                              ? null
                                              : () => _markLeaderAttendance(
                                                  id,
                                                  scheduleId,
                                                  'ABSENT',
                                                ),
                                          style: OutlinedButton.styleFrom(
                                            foregroundColor: AppColors.danger,
                                            side: BorderSide(
                                              color: AppColors.danger
                                                  .withValues(alpha: 0.4),
                                            ),
                                            minimumSize: const Size(0, 36),
                                          ),
                                          child: Text(l10n.checkOut),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                            ],
                          ),
                        );
                      },
                    ),
                ],
              ),
      ),
      const SizedBox(height: 12),
    ];
  }

  List<Widget> _buildStudentsSection(AppLocalizations l10n) {
    return [
      DashboardSectionHeader(
        title: l10n.students,
        actionLabel: _students.length >= 8 ? l10n.refresh : null,
        onAction: _students.length >= 8 ? _load : null,
      ),
      PremiumCard(
        padding: const EdgeInsets.fromLTRB(14, 8, 14, 8),
        child: _studentsError != null && _students.isEmpty
            ? EmptyState(
                icon: Icons.lock_outline_rounded,
                title: l10n.listNotOpened,
                subtitle: l10n.studentsLoadFailed,
              )
            : _students.isEmpty
            ? EmptyState(
                icon: Icons.school_outlined,
                title: l10n.noStudentsOrg,
                subtitle: l10n.noStudentsOrgHint,
              )
            : Column(
                children: [
                  for (final raw in _students.take(10))
                    Builder(
                      builder: (context) {
                        final s = raw as Map<String, dynamic>;
                        final name =
                            '${s['lastName'] ?? ''} ${s['firstName'] ?? ''}'
                                .trim();
                        final group = s['group'] is Map
                            ? (s['group']['name'] as String? ?? l10n.noGroup)
                            : l10n.noGroup;
                        final status = s['status'] as String?;
                        return DashboardStudentTile(
                          name: name.isEmpty ? l10n.student : name,
                          subtitle: group,
                          status: l10n.studentStatusLabel(status),
                          statusColor: uzStatusColor(status),
                        );
                      },
                    ),
                ],
              ),
      ),
      const SizedBox(height: 16),
    ];
  }

  List<Widget> _buildInstructorLessons(AppLocalizations l10n) {
    return [
      DashboardSectionHeader(title: l10n.lessonsToday),
      if (_bookings.isEmpty)
        PremiumCard(
          child: EmptyState(
            icon: Icons.event_busy_rounded,
            title: l10n.noLessonsToday,
            subtitle: l10n.noLessonsHint,
          ),
        )
      else
        ..._bookings.map((b) {
          final map = b as Map<String, dynamic>;
          final student = map['student'] as Map<String, dynamic>?;
          final name =
              '${student?['lastName'] ?? ''} ${student?['firstName'] ?? ''}'
                  .trim();
          final startAt = map['startAt']?.toString() ?? '';
          final done = map['status'] == 'COMPLETED';
          return Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: PremiumCard(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          name.isEmpty ? l10n.student : name,
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 15,
                            color: AppColors.text,
                          ),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: (done ? AppColors.success : AppColors.warning)
                              .withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          done ? l10n.lessonCompleted : l10n.pending,
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: done ? AppColors.success : AppColors.warning,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    startAt,
                    style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: ElevatedButton.icon(
                          onPressed: _markingIds.contains(
                            'gps:${map['scheduleId'] as String? ?? map['schedule']?['id'] as String? ?? ''}:${student?['id'] as String? ?? ''}',
                          )
                              ? null
                              : () => _markAttendance(
                                  map['scheduleId'] as String? ??
                                      map['schedule']?['id'] as String? ??
                                      '',
                                  student?['id'] as String? ?? '',
                                ),
                          icon: const Icon(Icons.location_on_rounded, size: 18),
                          label: const Text('GPS'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppColors.accent,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      OutlinedButton.icon(
                        onPressed: () =>
                            showDialog(
                              context: context,
                              builder: (_) => QrAttendanceDialog(
                                scheduleId:
                                    map['scheduleId'] as String? ??
                                    map['schedule']?['id'] as String? ??
                                    '',
                                studentId: student?['id'] as String? ?? '',
                              ),
                            ).then((ok) {
                              if (ok == true) _load();
                            }),
                        icon: const Icon(
                          Icons.qr_code_scanner_rounded,
                          size: 18,
                        ),
                        label: const Text('QR'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          );
        }),
      const SizedBox(height: 8),
    ];
  }

  List<Widget> _buildWorkloadSection(AppLocalizations l10n) {
    final instructors =
        (_workload?['instructors'] as List<dynamic>?) ?? const [];
    if (instructors.isEmpty) return const [];

    final points = instructors.take(6).map((raw) {
      final m = raw as Map<String, dynamic>;
      final name = ((m['firstName'] as String?) ?? '').trim();
      final short = name.isEmpty
          ? 'Ins'
          : (name.length <= 4 ? name : name.substring(0, 4));
      return ChartPoint(short, (m['todayLessons'] as num?)?.toDouble() ?? 0);
    }).toList();

    return [
      DashboardBarChart(
        title: l10n.instructorWorkload,
        subtitle: l10n.lessonsToday,
        points: points,
        color: AppColors.sky,
      ),
      const SizedBox(height: 12),
    ];
  }
}

class _LeaderStudentFinanceSheet extends StatefulWidget {
  final String studentId;
  final String studentName;
  final AppLocalizations l10n;

  const _LeaderStudentFinanceSheet({
    required this.studentId,
    required this.studentName,
    required this.l10n,
  });

  @override
  State<_LeaderStudentFinanceSheet> createState() =>
      _LeaderStudentFinanceSheetState();
}

class _LeaderStudentFinanceSheetState
    extends State<_LeaderStudentFinanceSheet> {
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
    try {
      final res = await ApiClient.get(
        '/app/group-leader/students/${widget.studentId}/finance',
      );
      if (res.statusCode == 200) {
        _data = jsonDecode(res.body) as Map<String, dynamic>;
      } else {
        _error = widget.l10n.dataLoadFailed('${res.statusCode}');
      }
    } catch (e) {
      _error = '$e';
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _fmtDate(dynamic iso) {
    if (iso == null) return '—';
    final s = iso.toString();
    if (s.length >= 10) return s.substring(0, 10);
    return s;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final bottom = MediaQuery.paddingOf(context).bottom;
    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.72,
      minChildSize: 0.45,
      maxChildSize: 0.94,
      builder: (context, scrollController) {
        return Padding(
          padding: EdgeInsets.fromLTRB(16, 10, 16, 12 + bottom),
          child: ListView(
            controller: scrollController,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: AppColors.textLight.withValues(alpha: 0.5),
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
              ),
              Text(
                widget.studentName,
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w800,
                  color: AppColors.text,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                l10n.financeTitle,
                style: TextStyle(
                  fontSize: 13,
                  color: AppColors.textMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 16),
              if (_loading)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 40),
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (_error != null)
                PremiumCard(
                  child: EmptyState(
                    icon: Icons.error_outline_rounded,
                    title: l10n.error,
                    subtitle: _error,
                  ),
                )
              else
                ..._buildBody(l10n),
            ],
          ),
        );
      },
    );
  }

  List<Widget> _buildBody(AppLocalizations l10n) {
    final d = _data!;
    final totalFee = (d['totalFee'] as num?)?.toDouble() ?? 0;
    final paid = (d['paidAmount'] as num?)?.toDouble() ?? 0;
    final debt = (d['debt'] as num?)?.toDouble() ?? 0;
    final group = d['group'] is Map
        ? (d['group']['name'] as String? ?? '')
        : '';
    final phone = d['phone'] as String? ?? '';
    final payments = (d['payments'] as List<dynamic>? ?? []);
    final installments = (d['installments'] as List<dynamic>? ?? []);

    return [
      if (group.isNotEmpty || phone.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Text(
            [
              if (group.isNotEmpty) group,
              if (phone.isNotEmpty) phone,
            ].join(' · '),
            style: TextStyle(
              fontSize: 13,
              color: AppColors.textMuted,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      DashboardKpiGrid(
        items: [
          DashboardKpi(
            label: l10n.coursePrice,
            value: formatSomCompact(totalFee),
            icon: Icons.school_rounded,
            color: AppColors.accent,
            hint: l10n.som,
          ),
          DashboardKpi(
            label: l10n.paid,
            value: formatSomCompact(paid),
            icon: Icons.check_circle_rounded,
            color: AppColors.success,
            hint: l10n.som,
          ),
          DashboardKpi(
            label: l10n.debt,
            value: formatSomCompact(debt),
            icon: Icons.warning_amber_rounded,
            color: debt > 0 ? AppColors.danger : AppColors.success,
            hint: l10n.som,
          ),
        ],
      ),
      const SizedBox(height: 14),
      DashboardDonutChart(
        title: l10n.paymentStatus,
        centerValue: formatSomCompact(debt),
        centerLabel: debt > 0 ? l10n.debt.toLowerCase() : l10n.noDebt,
        slices: [
          DonutSlice(
            label: l10n.paid,
            value: paid <= 0 && debt <= 0 ? 1 : paid,
            color: AppColors.success,
          ),
          DonutSlice(label: l10n.debt, value: debt, color: AppColors.danger),
        ],
      ),
      const SizedBox(height: 16),
      DashboardSectionHeader(title: l10n.paymentHistory),
      if (payments.isEmpty)
        PremiumCard(
          child: EmptyState(
            icon: Icons.receipt_long_outlined,
            title: l10n.noPayments,
            subtitle: l10n.noPaymentsRecorded,
          ),
        )
      else
        PremiumCard(
          padding: const EdgeInsets.fromLTRB(14, 8, 14, 8),
          child: Column(
            children: [
              for (final raw in payments)
                Builder(
                  builder: (context) {
                    final p = raw as Map<String, dynamic>;
                    final amount = p['amount'];
                    final status = p['status'] as String?;
                    final provider = p['provider'] as String?;
                    final desc = p['description'] as String?;
                    final when = p['paidAt'] ?? p['createdAt'];
                    return ListTile(
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      title: Text(
                        l10n.formatMoney(amount),
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: Text(
                        [
                          l10n.providerLabel(provider),
                          l10n.paymentStatusLabel(status),
                          _fmtDate(when),
                          if (desc != null && desc.isNotEmpty) desc,
                        ].join(' · '),
                      ),
                      trailing: Icon(
                        status == 'COMPLETED'
                            ? Icons.check_circle_rounded
                            : Icons.schedule_rounded,
                        color: status == 'COMPLETED'
                            ? AppColors.success
                            : AppColors.warning,
                        size: 20,
                      ),
                    );
                  },
                ),
            ],
          ),
        ),
      if (installments.isNotEmpty) ...[
        const SizedBox(height: 16),
        DashboardSectionHeader(title: l10n.installments),
        PremiumCard(
          padding: const EdgeInsets.fromLTRB(14, 8, 14, 8),
          child: Column(
            children: [
              for (final raw in installments)
                Builder(
                  builder: (context) {
                    final i = raw as Map<String, dynamic>;
                    final status = i['status'] as String?;
                    return ListTile(
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      title: Text(
                        l10n.formatMoney(i['amount']),
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: Text(
                        l10n.installmentDue(
                          _fmtDate(i['dueDate']),
                          l10n.paymentStatusLabel(status),
                        ),
                      ),
                      trailing: Icon(
                        status == 'COMPLETED'
                            ? Icons.check_circle_rounded
                            : Icons.event_rounded,
                        color: status == 'COMPLETED'
                            ? AppColors.success
                            : AppColors.sky,
                        size: 20,
                      ),
                    );
                  },
                ),
            ],
          ),
        ),
      ],
      const SizedBox(height: 8),
    ];
  }
}

class _DriveStatTile extends StatelessWidget {
  final String label;
  final String value;
  final String unit;
  final Color color;

  const _DriveStatTile({
    required this.label,
    required this.value,
    required this.unit,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w700,
              color: AppColors.textMuted,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w800,
              color: color,
              height: 1.1,
            ),
          ),
          Text(
            unit,
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w600,
              color: AppColors.textMuted,
            ),
          ),
        ],
      ),
    );
  }
}
