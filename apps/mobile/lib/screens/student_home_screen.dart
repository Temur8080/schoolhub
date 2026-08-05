import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../constants/app_brand.dart';
import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/app_preferences.dart';
import '../services/auth_actions.dart';
import '../services/location_service.dart';
import '../services/student_lesson_reminder_service.dart';
import '../services/student_location_sharing_service.dart';
import '../theme/app_colors.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';
import 'profile/staff_notifications_inbox_screen.dart';
import 'profile/staff_profile_screens.dart';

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

class _StudentHomeScreenState extends State<StudentHomeScreen> {
  final _locationSharing = StudentLocationSharingService.instance;
  int _tab = 0;
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _user;
  List<Map<String, dynamic>> _lessons = [];
  List<Map<String, dynamic>> _practical = [];
  List<Map<String, dynamic>> _theory = [];
  int _unreadCount = 0;
  AppLanguage _language = AppLanguage.uz;
  AppThemeMode _themeMode = AppThemeMode.system;

  @override
  void initState() {
    super.initState();
    _locationSharing.addListener(_onLocationSharingChanged);
    _locationSharing.initialize();
    _loadPrefs();
    _load();
  }

  Future<void> _loadPrefs() async {
    final lang = await AppPreferences.getLanguage();
    final theme = await AppPreferences.getThemeMode();
    if (!mounted) return;
    setState(() {
      _language = lang;
      _themeMode = theme;
    });
  }

  @override
  void dispose() {
    _locationSharing.removeListener(_onLocationSharingChanged);
    super.dispose();
  }

  void _onLocationSharingChanged() {
    if (mounted) setState(() {});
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

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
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

  Future<void> _openNotifications() async {
    await Navigator.push<void>(
      context,
      MaterialPageRoute(
        builder: (_) => const StaffNotificationsInboxScreen(),
      ),
    );
    if (mounted) unawaited(_loadUnreadCount());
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
      if (vehicle?['plateNumber'] != null) '${vehicle!['plateNumber']}',
      if (route?['name'] != null) '${route!['name']}',
      if (group?['name'] != null) '${group!['name']}',
      if (lesson['location'] != null && '${lesson['location']}'.isNotEmpty)
        '${lesson['location']}',
    ];
    return parts.where((p) => p.trim().isNotEmpty).join(' · ');
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final name = _user?['firstName'] as String? ?? l10n.studentDefaultName;

    return PremiumTabShell(
      title: _tab == 0 ? AppBrand.name : l10n.tabProfile,
      subtitle: _tab == 0
          ? l10n.studentHelloDomain(AppBrand.domain, name)
          : l10n.studentSubtitleProfile,
      headerTrailing: _tab == 0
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
              child: _tab == 0 ? _buildSchedule() : _buildProfile(),
            ),
    );
  }

  Widget _buildSchedule() {
    final l10n = context.l10n;
    final name = (_user?['firstName'] as String?)?.trim() ?? '';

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
          ],
        ),
      ),
    );
  }

  Widget _buildProfile() {
    final l10n = context.l10n;
    final initial = (_user?['firstName'] as String? ?? 'O').substring(0, 1);
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
      children: [
        ProfileHeader(
          name: '${_user?['firstName']} ${_user?['lastName']}',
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
