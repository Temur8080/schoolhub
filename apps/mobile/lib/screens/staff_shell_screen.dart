import 'dart:async';
import 'package:flutter/material.dart';
import '../l10n/l10n.dart';
import '../services/app_preferences.dart';
import '../services/active_branch_service.dart';
import '../services/api_client.dart';
import '../services/app_refresh_bus.dart';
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
import 'admin/admin_hub_screen.dart';

class StaffShellScreen extends StatefulWidget {
  final String role;
  final int initialTab;
  final ValueChanged<AppLanguage>? onLanguageChanged;
  final ValueChanged<AppThemeMode>? onThemeChanged;

  const StaffShellScreen({
    super.key,
    required this.role,
    this.initialTab = 0,
    this.onLanguageChanged,
    this.onThemeChanged,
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
  bool get showAdmin => RoleAccess.showAdminHub(_user);
  bool get showAttendance => RoleAccess.showPersonalAttendanceTab(_user);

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
    final perms = RoleAccess.permissionsOf(_user).join(',');
    final key =
        '${widget.role}|${_user?['id']}|$showFleet|$showCameras|$showAdmin|$showAttendance|${_user?['organizationName']}|$perms';
    if (_tabs.isNotEmpty && _tabsCacheKey == key) return;
    // Huquq/tab o‘zgarsa — keshlangan body eski menyu bilan qolmasin
    if (_tabsCacheKey != null && _tabsCacheKey != key) {
      _builtBodies.remove('admin');
      _builtBodies.remove('home');
    }

    final prevId = (_tabs.isNotEmpty && _tab >= 0 && _tab < _tabs.length)
        ? _tabs[_tab].id
        : (_tabs.isNotEmpty ? _tabs.first.id : 'home');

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
    // Chiqish → Asosiy / Boshqaruvdan ochiladi; pastki menyuda kerak emas.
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
          icon: Icons.map_outlined,
          selectedIcon: Icons.map_rounded,
          builder: () => const FleetTabShell(),
        ),
      );
    }
    // Adminlar uchun Kameralar → Boshqaruv ichida.
    if (showCameras && !showAdmin) {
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
      final byId = _tabs.indexWhere((t) => t.id == prevId);
      _tab = byId >= 0 ? byId : 0;
      _visitedTabIds.add(_tabs[_tab].id);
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
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    AppRefreshBus.instance.start();
    _loadUser();
    if (RoleAccess.supportsBgGps(widget.role)) {
      // Optional background GPS — never blocks the shell.
      unawaited(StaffLocationService.tryStartOptional());
    } else {
      unawaited(StaffLocationService.stop());
    }
  }

  @override
  void dispose() {
    AppRefreshBus.instance.removeListener(_onLiveRefresh);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  void _onLiveRefresh() {
    if (!mounted) return;
    unawaited(_applyCachedUser());
  }

  Future<void> _applyCachedUser() async {
    final user = await ApiClient.getUser();
    if (!mounted) return;
    setState(() {
      _user = user;
      _ensureTabs();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      AppRefreshBus.instance.setForeground(true);
      unawaited(_loadUser());
      AppRefreshBus.instance.request(minInterval: const Duration(seconds: 2));
      unawaited(_recheckGpsOnResume());
    } else if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.detached) {
      AppRefreshBus.instance.setForeground(false);
    }
  }

  Future<void> _recheckGpsOnResume() async {
    if (!RoleAccess.supportsBgGps(widget.role)) return;
    final now = DateTime.now();
    if (_lastGpsRecheckAt != null &&
        now.difference(_lastGpsRecheckAt!) < const Duration(seconds: 3)) {
      return;
    }
    _lastGpsRecheckAt = now;

    final status = await StaffLocationService.ensureHealthy();
    if (!mounted) return;
    if (status.isTracking) {
      unawaited(StaffLocationService.pingIfStale());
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
          if (_tabs[i].id == 'home' || _tabs[i].id == 'admin') {
            AppRefreshBus.instance.request(
              minInterval: const Duration(seconds: 3),
            );
          }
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
