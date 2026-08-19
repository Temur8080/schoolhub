import 'dart:async';
import 'package:flutter/material.dart';
import '../l10n/l10n.dart';
import '../services/app_preferences.dart';
import '../services/active_branch_service.dart';
import '../services/api_client.dart';
import '../services/staff_location_service.dart';
import '../services/role_access.dart';
import '../widgets/branch_switcher.dart';
import '../widgets/notifications_bell_button.dart';
import '../widgets/premium_scaffold.dart';
import 'fleet_tab_shell.dart';
import 'cameras_screen.dart';
import 'staff_attendance_screen.dart';
import 'staff_main_tab.dart';
import 'staff_settings_tab.dart';
import 'group_leader_tracking_screen.dart';
import 'instructor_live_lesson_screen.dart';
import 'mechanic_work_hub.dart';
import 'admin/admin_hub_screen.dart';

class StaffShellScreen extends StatefulWidget {
  final String role;
  final int initialTab;
  final ValueChanged<AppLanguage>? onLanguageChanged;
  final ValueChanged<AppThemeMode>? onThemeChanged;
  final VoidCallback? onGpsLost;

  const StaffShellScreen({
    super.key,
    required this.role,
    this.initialTab = 0,
    this.onLanguageChanged,
    this.onThemeChanged,
    this.onGpsLost,
  });

  @override
  State<StaffShellScreen> createState() => _StaffShellScreenState();
}

class _StaffShellScreenState extends State<StaffShellScreen>
    with WidgetsBindingObserver {
  late int _tab;
  Map<String, dynamic>? _user;
  List<_ShellTab> _tabs = const [];
  String? _tabsCacheKey;
  final Set<String> _visitedTabIds = {};
  final Map<String, Widget> _builtBodies = {};
  DateTime? _lastGpsRecheckAt;

  bool get isInstructor => widget.role == 'INSTRUCTOR';
  bool get isGroupLeader => widget.role == 'GROUP_LEADER';
  bool get showFleet => RoleAccess.canFleet(_user);
  bool get showCameras => RoleAccess.canCamerasView(_user);
  bool get showAdmin => RoleAccess.isOrgAdmin(_user);
  bool get showAttendance => RoleAccess.showPersonalAttendanceTab(_user);
  bool get showDepartures => RoleAccess.canMechanicDepartures(_user) &&
      (RoleAccess.isMechanic(_user) || RoleAccess.isOrgAdmin(_user));

  void _openTab(String id) {
    final i = _tabs.indexWhere((t) => t.id == id);
    if (i >= 0) {
      setState(() {
        _visitedTabIds.add(id);
        _tab = i;
      });
    }
  }

  void _ensureTabs() {
    final key =
        '${widget.role}|${_user?['id']}|$showFleet|$showCameras|$showAdmin|$showAttendance|$showDepartures|${_user?['organizationName']}';
    if (_tabs.isNotEmpty && _tabsCacheKey == key) return;

    final tabs = <_ShellTab>[
      _ShellTab(
        id: 'home',
        icon: Icons.home_outlined,
        selectedIcon: Icons.home_outlined,
        builder: () => StaffMainTab(
          key: const ValueKey('staff-main'),
          isInstructor: isInstructor,
          user: _user,
          onOpenTab: _openTab,
        ),
      ),
    ];
    if (showAdmin) {
      tabs.add(
        _ShellTab(
          id: 'admin',
          icon: Icons.grid_view_rounded,
          selectedIcon: Icons.grid_view_rounded,
          builder: () => const AdminHubScreen(),
        ),
      );
    }
    if (showDepartures) {
      tabs.add(
        _ShellTab(
          id: 'departures',
          icon: Icons.assignment_turned_in_outlined,
          selectedIcon: Icons.assignment_turned_in_rounded,
          builder: () => const MechanicWorkHub(embedded: true),
        ),
      );
    }
    if (isGroupLeader) {
      tabs.add(
        _ShellTab(
          id: 'students',
          icon: Icons.location_on_outlined,
          selectedIcon: Icons.location_on_outlined,
          builder: () => const GroupLeaderTrackingScreen(),
        ),
      );
    }
    if (isInstructor) {
      tabs.add(
        _ShellTab(
          id: 'live-lesson',
          icon: Icons.radar_rounded,
          selectedIcon: Icons.radar_rounded,
          builder: () => const InstructorLiveLessonScreen(),
        ),
      );
    }
    if (showAttendance) {
      tabs.add(
        _ShellTab(
          id: 'attendance',
          icon: Icons.fact_check_outlined,
          selectedIcon: Icons.fact_check_outlined,
          builder: () => const StaffAttendanceScreen(),
        ),
      );
    }
    if (showFleet) {
      tabs.add(
        _ShellTab(
          id: 'fleet',
          icon: Icons.directions_car_outlined,
          selectedIcon: Icons.directions_car_outlined,
          builder: () => const FleetTabShell(),
        ),
      );
    }
    if (showCameras) {
      tabs.add(
        _ShellTab(
          id: 'cameras',
          icon: Icons.videocam_outlined,
          selectedIcon: Icons.videocam_outlined,
          builder: () => const CamerasScreen(),
        ),
      );
    }
    tabs.add(
      _ShellTab(
        id: 'profile',
        icon: Icons.person_outline_rounded,
        selectedIcon: Icons.person_outline_rounded,
        builder: () => StaffSettingsTab(
          user: _user,
          onLanguageChanged: widget.onLanguageChanged,
          onThemeChanged: widget.onThemeChanged,
        ),
      ),
    );

    final ids = tabs.map((t) => t.id).toSet();
    _builtBodies.removeWhere((id, _) => !ids.contains(id));
    _visitedTabIds.removeWhere((id) => !ids.contains(id));

    _tabs = tabs;
    _tabsCacheKey = key;
    if (_tabs.isNotEmpty) {
      final safe = _tab.clamp(0, _tabs.length - 1);
      _visitedTabIds.add(_tabs[safe].id);
    }
  }

  Widget _bodyFor(_ShellTab tab) {
    if (!_visitedTabIds.contains(tab.id)) {
      return const SizedBox.shrink();
    }
    return _builtBodies.putIfAbsent(tab.id, tab.builder);
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _tab = widget.initialTab;
    _ensureTabs();
    _loadUser();
    if (RoleAccess.requiresMandatoryBgGps(widget.role)) {
      // Boot gate allaqachon start qilgan — faqat sog‘ligini tekshiramiz.
      unawaited(StaffLocationService.ensureHealthy());
    } else {
      unawaited(StaffLocationService.stop());
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(_recheckGpsOnResume());
    }
  }

  Future<void> _recheckGpsOnResume() async {
    if (!RoleAccess.requiresMandatoryBgGps(widget.role)) return;
    final now = DateTime.now();
    if (_lastGpsRecheckAt != null &&
        now.difference(_lastGpsRecheckAt!) < const Duration(seconds: 3)) {
      return;
    }
    _lastGpsRecheckAt = now;

    final status = await StaffLocationService.ensureHealthy();
    if (!mounted) return;

    // Faqat GPS o‘chiq yoki ruxsat yo‘q bo‘lsa blok — vaqtinchalik xatoda chiqarib yubormaymiz.
    if (status == StaffGpsReadyStatus.locationServiceDisabled ||
        status == StaffGpsReadyStatus.permissionDenied ||
        status == StaffGpsReadyStatus.permissionForever ||
        status == StaffGpsReadyStatus.mockLocation) {
      widget.onGpsLost?.call();
      return;
    }

    if (status.isReady) {
      unawaited(StaffLocationService.pingIfStale());
      return;
    }

    // failed / notification — soft qayta urinish, sessiya saqlanadi
    final retry = await StaffLocationService.ensureHealthy();
    if (!mounted) return;
    if (!retry.isReady &&
        (retry == StaffGpsReadyStatus.locationServiceDisabled ||
            retry == StaffGpsReadyStatus.permissionDenied ||
            retry == StaffGpsReadyStatus.permissionForever ||
            retry == StaffGpsReadyStatus.mockLocation)) {
      widget.onGpsLost?.call();
    }
  }

  Future<void> _loadUser() async {
    var user = await ApiClient.getUser();
    // Keshli user bilan UI tez ochilsin; /app/me fonida yangilanadi.
    if (mounted && user != null) {
      setState(() {
        _user = user;
        _ensureTabs();
      });
    }
    try {
      final refreshed = await ApiClient.refreshUser();
      if (refreshed != null) user = refreshed;
    } catch (_) {}
    if (mounted) {
      setState(() {
        _user = user;
        _ensureTabs();
      });
      unawaited(ActiveBranchService.instance.ensureLoaded(user: user));
    }
  }

  String _tabLabel(AppLocalizations l10n, String id) {
    switch (id) {
      case 'home':
        return l10n.tabHome;
      case 'admin':
        return l10n.tabAdmin;
      case 'attendance':
        return l10n.tabAttendance;
      case 'departures':
        return l10n.mechanicTabDepartures;
      case 'students':
        return l10n.tabStudents;
      case 'live-lesson':
        return l10n.tabLiveLesson;
      case 'fleet':
        return l10n.tabFleet;
      case 'cameras':
        return l10n.tabCameras;
      case 'profile':
        return l10n.tabProfile;
      default:
        return l10n.tabHome;
    }
  }

  String _title(AppLocalizations l10n) {
    final safeTab = _tab.clamp(0, _tabs.length - 1);
    switch (_tabs[safeTab].id) {
      case 'home':
        return l10n.titleHome;
      case 'admin':
        return l10n.titleAdmin;
      case 'departures':
        return l10n.mechanicPracticalTitle;
      case 'attendance':
        return l10n.titleAttendance;
      case 'students':
        return l10n.titleStudents;
      case 'live-lesson':
        return l10n.titleLiveLesson;
      case 'fleet':
        return l10n.titleFleet;
      case 'cameras':
        return l10n.titleCameras;
      case 'profile':
        return l10n.titleProfile;
      default:
        return l10n.titleHome;
    }
  }

  String? _subtitle(AppLocalizations l10n) {
    final safeTab = _tab.clamp(0, _tabs.length - 1);
    switch (_tabs[safeTab].id) {
      case 'home':
        return null;
      case 'admin':
        return l10n.subtitleAdmin;
      case 'departures':
        return l10n.mechanicPracticalSubtitle;
      case 'attendance':
        return l10n.subtitleAttendance;
      case 'students':
        return l10n.subtitleStudents;
      case 'live-lesson':
        return l10n.subtitleLiveLesson;
      case 'fleet':
        return isInstructor
            ? l10n.subtitleFleetInstructor
            : l10n.subtitleFleet;
      case 'cameras':
        return l10n.subtitleCameras;
      case 'profile':
        return l10n.subtitleProfile;
      default:
        return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    _ensureTabs();
    final l10n = context.l10n;
    final safeTab = _tabs.isEmpty ? 0 : _tab.clamp(0, _tabs.length - 1);
    final isFleet = _tabs.isNotEmpty && _tabs[safeTab].id == 'fleet';
    final isStudentsMap = _tabs.isNotEmpty && _tabs[safeTab].id == 'students';

    final showHeaderActions = !isFleet && !isStudentsMap;

    return PremiumTabShell(
      title: _title(l10n),
      subtitle: _subtitle(l10n),
      hideHeader: isFleet || isStudentsMap,
      userInitial: null,
      onProfileTap: null,
      headerTrailing: showHeaderActions
          ? const BranchSwitcherChip(compact: true)
          : null,
      headerAvatarSlot: showHeaderActions
          ? NotificationsBellButton(user: _user, roleFallback: widget.role)
          : null,
      tabIndex: safeTab,
      onTabChanged: (i) => setState(() {
        if (i >= 0 && i < _tabs.length) {
          _visitedTabIds.add(_tabs[i].id);
        }
        _tab = i;
      }),
      body: IndexedStack(
        index: safeTab,
        children: [for (final t in _tabs) _bodyFor(t)],
      ),
      destinations: [
        for (final t in _tabs)
          NavigationDestination(
            icon: Icon(t.icon),
            selectedIcon: Icon(t.selectedIcon),
            label: _tabLabel(l10n, t.id),
          ),
      ],
    );
  }
}

class _ShellTab {
  final String id;
  final IconData icon;
  final IconData selectedIcon;
  final Widget Function() builder;

  const _ShellTab({
    required this.id,
    required this.icon,
    required this.selectedIcon,
    required this.builder,
  });
}
