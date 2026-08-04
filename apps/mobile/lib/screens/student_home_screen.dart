import 'dart:convert';

import 'package:flutter/material.dart';

import '../constants/app_brand.dart';
import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/app_preferences.dart';
import '../services/auth_actions.dart';
import '../services/location_service.dart';
import '../services/student_location_sharing_service.dart';
import '../theme/app_colors.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';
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

  Future<void> _toggleLocationSharing(bool value) async {
    final l10n = context.l10n;
    if (value) {
      final accepted = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(l10n.studentLocationDialogTitle),
          content: Text(l10n.studentLocationDialogBody),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text(l10n.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: Text(l10n.studentAgree),
            ),
          ],
        ),
      );
      if (accepted != true) return;
    }
    try {
      await _locationSharing.setEnabled(value);
    } catch (exception) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(exception.toString().replaceFirst('Exception: ', '')),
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
        _lessons = [...practical, ...theory]
          ..sort((a, b) {
            final aAt = DateTime.tryParse('${a['startAt']}') ?? DateTime(1970);
            final bAt = DateTime.tryParse('${b['startAt']}') ?? DateTime(1970);
            return aAt.compareTo(bAt);
          });
      } else {
        _lessons = [];
      }
    } catch (e) {
      _error = e.toString().replaceFirst('Exception: ', '');
    }
    if (mounted) setState(() => _loading = false);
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
    final parts = <String>[
      _formatWhen(lesson),
      if (vehicle?['plateNumber'] != null) '${vehicle!['plateNumber']}',
      if (route?['name'] != null) '${route!['name']}',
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
          child: Row(
            children: [
              IconBadge(
                icon: _locationSharing.isTracking
                    ? Icons.location_on_rounded
                    : Icons.location_off_outlined,
                color: _locationSharing.isTracking
                    ? AppColors.success
                    : AppColors.textMuted,
                bg: _locationSharing.isTracking
                    ? AppColors.successSoft
                    : AppColors.primarySoft,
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
              Switch(
                value: _locationSharing.enabled,
                onChanged: _toggleLocationSharing,
              ),
            ],
          ),
        ),
        const SizedBox(height: 18),
        SectionTitle(title: l10n.studentTitleLessons),
        const SizedBox(height: 8),
        if (_lessons.isEmpty)
          PremiumCard(
            padding: const EdgeInsets.all(8),
            child: EmptyState(
              icon: Icons.event_busy_outlined,
              title: l10n.lessonEmpty,
              subtitle: l10n.lessonEmptyHint,
            ),
          )
        else
          ..._lessons.map((lesson) {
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
                            isPractical
                                ? l10n.lessonPractical
                                : l10n.lessonTheory,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: isPractical
                                  ? AppColors.accent
                                  : AppColors.primary,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Text(
                      _instructorName(lesson),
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
          }),
      ],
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
