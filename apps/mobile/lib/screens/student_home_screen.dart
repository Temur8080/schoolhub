import 'dart:convert';
import 'package:flutter/material.dart';
import '../l10n/l10n.dart';
import '../theme/app_colors.dart';
import '../services/api_client.dart';
import '../services/app_preferences.dart';
import '../services/auth_actions.dart';
import '../services/student_location_sharing_service.dart';
import '../services/location_service.dart';
import '../constants/app_brand.dart';
import '../widgets/premium_scaffold.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import 'lesson_booking_screen.dart';
import 'student_documents_screen.dart';
import 'student_lessons_screen.dart';
import 'student_test_exam_screen.dart';
import 'student_requests_screen.dart';
import 'student_payments_screen.dart';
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
  List<dynamic> _questions = [];
  int _progressPct = 0;
  List<dynamic> _bookings = [];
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

      final qRes = await ApiClient.get('/lms/questions?limit=5');
      if (qRes.statusCode == 200) {
        _questions = jsonDecode(qRes.body) as List<dynamic>;
      }

      final studentId = _user?['studentId'];
      if (studentId != null) {
        final pRes = await ApiClient.get('/lms/students/$studentId/progress');
        if (pRes.statusCode == 200) {
          final p = jsonDecode(pRes.body) as Map<String, dynamic>;
          _progressPct = p['progressPct'] as int? ?? 0;
        }
        final bRes = await ApiClient.get('/students/$studentId/bookings');
        if (bRes.statusCode == 200) {
          _bookings = jsonDecode(bRes.body) as List<dynamic>;
        }
      }
    } catch (e) {
      _error = e.toString().replaceFirst('Exception: ', '');
    }
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final name = _user?['firstName'] as String? ?? l10n.studentDefaultName;
    final subtitles = [
      l10n.studentSubtitleProgress(_progressPct),
      l10n.studentSubtitleLessons,
      l10n.studentSubtitleTests,
      l10n.studentSubtitleProfile,
    ];

    return PremiumTabShell(
      title: _tab == 0
          ? AppBrand.name
          : _tab == 1
          ? l10n.studentTitleLessons
          : _tab == 2
          ? l10n.studentTitleTests
          : l10n.tabProfile,
      subtitle: _tab == 0
          ? l10n.studentHelloDomain(AppBrand.domain, name)
          : subtitles[_tab],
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
          icon: const Icon(Icons.quiz_outlined),
          selectedIcon: const Icon(Icons.quiz_rounded),
          label: l10n.studentTabTests,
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
          : _tab == 1
          ? const StudentLessonsScreen()
          : RefreshIndicator(
              onRefresh: _load,
              color: AppColors.accent,
              child: _tab == 0
                  ? _buildHome()
                  : _tab == 2
                  ? _buildTests()
                  : _buildProfile(),
            ),
    );
  }

  Widget _buildHome() {
    final l10n = context.l10n;
    final next = _bookings.isNotEmpty
        ? _bookings.first as Map<String, dynamic>
        : null;
    final name = (_user?['firstName'] as String?)?.trim() ?? '';

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 28),
      children: [
        if (_error != null) ...[
          PremiumAlert(message: _error!),
          const SizedBox(height: 12),
        ],
        PremiumCard(
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                name.isEmpty
                    ? l10n.studentGreetingHello
                    : l10n.studentGreetingHelloName(name),
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppColors.textMuted,
                ),
              ),
              const SizedBox(height: 6),
              Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(
                    child: Text(
                      l10n.studentMastery,
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: AppColors.text,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                  Text(
                    '$_progressPct%',
                    style: TextStyle(
                      fontSize: 26,
                      fontWeight: FontWeight.w800,
                      color: AppColors.accent,
                      height: 1,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              ClipRRect(
                borderRadius: BorderRadius.circular(6),
                child: LinearProgressIndicator(
                  value: _progressPct / 100,
                  minHeight: 7,
                  backgroundColor: AppColors.primarySoft,
                  color: AppColors.accent,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 18),
        SectionTitle(title: l10n.studentNextLesson),
        if (next == null)
          PremiumCard(
            padding: const EdgeInsets.all(8),
            child: EmptyState(
              icon: Icons.event_available_outlined,
              title: l10n.studentNoBooking,
              subtitle: l10n.studentBookLessonHint,
              action: TextButton(
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const LessonBookingScreen(),
                  ),
                ).then((_) => _load()),
                child: Text(l10n.studentBook),
              ),
            ),
          )
        else
          PremiumCard(
            padding: const EdgeInsets.all(14),
            onTap: () => setState(() => _tab = 1),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: AppColors.accentSoft,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    Icons.directions_car_filled_rounded,
                    color: AppColors.accent,
                    size: 22,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        () {
                          final n =
                              '${next['instructor']?['firstName'] ?? ''} ${next['instructor']?['lastName'] ?? ''}'
                                  .trim();
                          return n.isEmpty ? l10n.studentPracticalLesson : n;
                        }(),
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 15,
                          color: AppColors.text,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        [
                          '${next['startAt'] ?? ''}',
                          if (next['trainingRoute']?['name'] != null)
                            '${next['trainingRoute']['name']}',
                          if (next['vehicle']?['plateNumber'] != null)
                            '${next['vehicle']['plateNumber']}',
                        ]
                            .where((e) => e.toString().trim().isNotEmpty)
                            .join(' · '),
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
        const SizedBox(height: 18),
        SectionTitle(title: l10n.studentQuick),
        Row(
          children: [
            Expanded(
              child: _QuickAction(
                icon: Icons.event_note_rounded,
                label: l10n.studentTabLessons,
                color: AppColors.accent,
                onTap: () => setState(() => _tab = 1),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _QuickAction(
                icon: Icons.add_circle_outline_rounded,
                label: l10n.studentBooking,
                color: AppColors.sky,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const LessonBookingScreen(),
                  ),
                ).then((_) => _load()),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _QuickAction(
                icon: Icons.quiz_rounded,
                label: l10n.studentTest,
                color: AppColors.warning,
                onTap: () => setState(() => _tab = 2),
              ),
            ),
          ],
        ),
        const SizedBox(height: 18),
        SectionTitle(title: l10n.otherLabel),
        PremiumCard(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          child: Column(
            children: [
              SettingsTile(
                icon: Icons.payments_outlined,
                iconColor: AppColors.success,
                iconBg: AppColors.successSoft,
                title: l10n.studentPayments,
                subtitle: l10n.studentPaymentsSubtitle,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const StudentPaymentsScreen(),
                  ),
                ),
              ),
              Divider(height: 1, color: AppColors.border),
              SettingsTile(
                icon: Icons.mail_outline_rounded,
                iconColor: AppColors.sky,
                iconBg: AppColors.primarySoft,
                title: l10n.studentRequests,
                subtitle: l10n.studentRequestsSubtitle,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const StudentRequestsScreen(),
                  ),
                ),
              ),
              Divider(height: 1, color: AppColors.border),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 6),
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
                              fontWeight: FontWeight.w600,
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
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildTests() {
    final l10n = context.l10n;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        Text(
          l10n.studentExamPrep,
          style: TextStyle(
            fontSize: 22,
            fontWeight: FontWeight.w700,
            color: AppColors.text,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          l10n.studentExamPrepSubtitle,
          style: TextStyle(fontSize: 14, color: AppColors.textMuted),
        ),
        const SizedBox(height: 18),
        PremiumCard(
          padding: EdgeInsets.zero,
          showShadow: false,
          child: Column(
            children: [
              SettingsTile(
                icon: Icons.school_rounded,
                iconColor: AppColors.accent,
                iconBg: AppColors.accentSoft,
                title: l10n.studentDyhxxTrainer,
                subtitle: l10n.studentDyhxxTrainerSubtitle,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) =>
                        const StudentTestExamScreen(mode: 'dyhxx'),
                  ),
                ),
              ),
              Divider(height: 1, color: AppColors.border.withValues(alpha: 0.6)),
              SettingsTile(
                icon: Icons.play_circle_outline_rounded,
                iconColor: AppColors.warning,
                iconBg: AppColors.warningSoft,
                title: l10n.studentMockExam,
                subtitle: l10n.studentMockExamSubtitle,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const StudentTestExamScreen(
                      mode: 'mock',
                      count: 10,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 22),
        SectionTitle(title: l10n.studentPracticeQuestions),
        if (_questions.isEmpty)
          PremiumCard(
            showShadow: false,
            child: EmptyState(
              icon: Icons.quiz_outlined,
              title: l10n.studentQuestionsNotLoaded,
            ),
          )
        else
          ..._questions.map(
            (q) => Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: PremiumCard(
                padding: const EdgeInsets.all(16),
                showShadow: false,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      q['text'] as String? ?? '',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                    if (q['topic'] != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text(
                          q['topic'] as String,
                          style: TextStyle(
                            fontSize: 12,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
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
        SizedBox(height: 12),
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
        SizedBox(height: 12),
        PremiumCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: SettingsTile(
            icon: Icons.folder_shared_outlined,
            iconColor: AppColors.accent,
            iconBg: AppColors.accentSoft,
            title: l10n.studentMyDocuments,
            subtitle: l10n.studentDocumentsSubtitle,
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute<void>(
                builder: (_) => const StudentDocumentsScreen(),
              ),
            ),
          ),
        ),
        SizedBox(height: 12),
        PremiumCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: SettingsTile(
            icon: Icons.payments_outlined,
            iconColor: AppColors.success,
            iconBg: AppColors.successSoft,
            title: l10n.studentPayments,
            subtitle: l10n.studentPaymentHistorySubtitle,
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const StudentPaymentsScreen()),
            ),
          ),
        ),
        SizedBox(height: 12),
        PremiumCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: SettingsTile(
            icon: Icons.mail_outline_rounded,
            iconColor: AppColors.sky,
            iconBg: AppColors.primarySoft,
            title: l10n.studentMyRequests,
            subtitle: l10n.studentRequestsSubtitle,
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const StudentRequestsScreen()),
            ),
          ),
        ),
        SizedBox(height: 12),
        PremiumCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: SettingsTile(
            icon: Icons.video_library_outlined,
            iconColor: AppColors.accent,
            iconBg: AppColors.accentSoft,
            title: l10n.studentVideoLessons,
            subtitle: l10n.studentVideoLessonsSubtitle,
            onTap: () async {
              final messenger = ScaffoldMessenger.of(context);
              final res = await ApiClient.get('/lms/video-library');
              if (!mounted) return;
              if (res.statusCode == 200) {
                final list = jsonDecode(res.body) as List;
                messenger.showSnackBar(
                  SnackBar(content: Text(l10n.studentVideoCount(list.length))),
                );
              }
            },
          ),
        ),
        SizedBox(height: 12),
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

class _QuickAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _QuickAction({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 8),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: AppColors.border),
          ),
          child: Column(
            children: [
              Icon(icon, color: color, size: 22),
              const SizedBox(height: 8),
              Text(
                label,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: AppColors.text,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
