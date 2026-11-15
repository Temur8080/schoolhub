import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/app_preferences.dart';
import '../services/app_update_service.dart';
import '../services/auth_actions.dart';
import '../services/role_access.dart';
import '../services/staff_location_service.dart';
import '../theme/app_colors.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';
import '../widgets/staff_avatar.dart';
import '../widgets/staff_identity_card.dart';
import 'profile/staff_payroll_screen.dart';
import 'profile/staff_profile_screens.dart';
import 'profile/staff_rating_screen.dart';
import 'profile/staff_student_discipline_screen.dart';
import 'profile/staff_student_referral_screen.dart';
import 'profile/teacher_notify_students_screen.dart';

class StaffSettingsTab extends StatefulWidget {
  final Map<String, dynamic>? user;
  final ValueChanged<AppLanguage>? onLanguageChanged;
  final ValueChanged<AppThemeMode>? onThemeChanged;

  const StaffSettingsTab({
    super.key,
    this.user,
    this.onLanguageChanged,
    this.onThemeChanged,
  });

  @override
  State<StaffSettingsTab> createState() => _StaffSettingsTabState();
}

class _StaffSettingsTabState extends State<StaffSettingsTab> {
  Map<String, dynamic>? _user;
  AppLanguage _language = AppLanguage.uz;
  AppThemeMode _themeMode = AppThemeMode.system;
  String _notifySummary = '';
  int _unreadNotifications = 0;
  bool _bgGpsRunning = false;
  bool _bgGpsPreferred = false;
  bool _bgGpsBusy = false;
  AppVersionInfo? _version;
  bool _updateBusy = false;

  @override
  void initState() {
    super.initState();
    _user = widget.user;
    _load();
  }

  @override
  void didUpdateWidget(covariant StaffSettingsTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.user != null) {
      setState(() => _user = widget.user);
    }
  }

  Future<void> _load() async {
    final user = await ApiClient.refreshUser();
    final lang = await AppPreferences.getLanguage();
    final theme = await AppPreferences.getThemeMode();
    final running = await StaffLocationService.isRunning();
    final preferred = await AppPreferences.staffBgGpsEnabled();
    AppVersionInfo? version;
    try {
      version = await AppUpdateService.check();
    } catch (_) {}
    if (!mounted) return;
    final l10n = context.l10n;
    final notifySummary = await AppPreferences.notificationsSummary(l10n);
    var unread = 0;
    if (RoleAccess.canInAppNotifications(user ?? _user)) {
      try {
        final res = await ApiClient.get('/app/notifications/unread-count');
        if (res.statusCode == 200) {
          final body = jsonDecode(res.body) as Map<String, dynamic>;
          unread = (body['count'] as num?)?.toInt() ?? 0;
        }
      } catch (_) {}
    }
    if (!mounted) return;
    setState(() {
      _user = user ?? _user;
      _language = lang;
      _themeMode = theme;
      _notifySummary = notifySummary;
      _unreadNotifications = unread;
      _bgGpsRunning = running;
      _bgGpsPreferred = preferred;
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

  Future<void> _toggleBgGps(bool enabled) async {
    if (_bgGpsBusy) return;
    setState(() => _bgGpsBusy = true);
    try {
      if (!enabled) {
        await StaffLocationService.disablePreferred();
        if (!mounted) return;
        setState(() {
          _bgGpsPreferred = false;
          _bgGpsRunning = false;
        });
        return;
      }
      final status = await StaffLocationService.requireAndStart(interactive: true);
      if (!mounted) return;
      final running = await StaffLocationService.isRunning();
      setState(() {
        _bgGpsPreferred = true;
        _bgGpsRunning = running || status.isTracking;
      });
      if (!status.isReady && mounted) {
        final l10n = context.l10n;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(l10n.gpsReadyStatusMessage(status.name))),
        );
      }
    } finally {
      if (mounted) setState(() => _bgGpsBusy = false);
    }
  }

  Future<void> _openPersonal() async {
    final updated = await Navigator.push<bool>(
      context,
      MaterialPageRoute(builder: (_) => const StaffProfilePersonalScreen()),
    );
    if (updated == true) _load();
  }

  Future<void> _openNotifications() async {
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => const StaffProfileNotificationsScreen(),
      ),
    );
    if (!mounted) return;
    await _load();
  }

  Future<void> _openLanguage() async {
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => StaffProfileLanguageScreen(
          onChanged: (AppLanguage lang) {
            widget.onLanguageChanged?.call(lang);
            if (mounted) setState(() => _language = lang);
          },
        ),
      ),
    );
    final lang = await AppPreferences.getLanguage();
    if (mounted) setState(() => _language = lang);
  }

  Future<void> _openTheme() async {
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => StaffProfileThemeScreen(
          onChanged: (AppThemeMode mode) {
            widget.onThemeChanged?.call(mode);
            if (mounted) setState(() => _themeMode = mode);
          },
        ),
      ),
    );
    final theme = await AppPreferences.getThemeMode();
    if (mounted) setState(() => _themeMode = theme);
  }

  Widget _sectionLabel(String text) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 4, 4, 8),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 12.5,
          fontWeight: FontWeight.w800,
          letterSpacing: 0.2,
          color: AppColors.textMuted,
        ),
      ),
    );
  }

  Widget _menuCard(List<Widget> children) {
    final items = <Widget>[];
    for (var i = 0; i < children.length; i++) {
      items.add(children[i]);
      if (i < children.length - 1) {
        items.add(
          Divider(
            height: 1,
            indent: 68,
            endIndent: 14,
            color: AppColors.border.withValues(alpha: 0.85),
          ),
        );
      }
    }
    return PremiumCard(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      radius: 18,
      child: Column(children: items),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final name = '${_user?['firstName'] ?? ''} ${_user?['lastName'] ?? ''}'
        .trim();
    final role = RoleAccess.roleLabel(_user?['role'] as String?, l10n);
    final phone = _user?['phone'] as String?;
    final login = _user?['login'] as String?;
    final displayName = name.isEmpty ? l10n.staff : name;

    return RefreshIndicator(
      onRefresh: _load,
      color: AppColors.accent,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
        children: [
          StaffIdentityCard(
            variant: StaffIdentityVariant.hero,
            padding: const EdgeInsets.fromLTRB(16, 16, 14, 16),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(2.5),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: Colors.white.withValues(alpha: 0.55),
                      width: 2,
                    ),
                  ),
                  child: StaffAvatar(
                    photoBase64: _user?['profilePhotoBase64'] as String?,
                    name: displayName,
                    size: 58,
                    radius: 29,
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        displayName,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          letterSpacing: -0.3,
                          height: 1.15,
                        ),
                      ),
                      const SizedBox(height: 6),
                      HeroGlassBadge(label: role),
                      if (phone != null && phone.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Text(
                          phone,
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.88),
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                HeroGlassIconButton(
                  icon: Icons.edit_rounded,
                  onTap: () {
                    HapticFeedback.selectionClick();
                    _openPersonal();
                  },
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),

          _sectionLabel(l10n.sectionAccount),
          _menuCard([
            SettingsTile(
              icon: Icons.person_outline_rounded,
              iconColor: AppColors.accent,
              iconBg: AppColors.primarySoft,
              title: l10n.personalInfo,
              subtitle: login ?? l10n.editProfile,
              onTap: _openPersonal,
            ),
            SettingsTile(
              icon: Icons.school_outlined,
              iconColor: AppColors.accent,
              iconBg: AppColors.primarySoft,
              title: l10n.referralTitle,
              subtitle: l10n.referralSubtitle,
              onTap: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const StaffStudentReferralScreen(),
                  ),
                );
              },
            ),
            SettingsTile(
              icon: Icons.star_outline_rounded,
              iconColor: AppColors.accent,
              iconBg: AppColors.primarySoft,
              title: l10n.ratingTitle,
              subtitle: l10n.ratingMenuSubtitle,
              onTap: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const StaffRatingScreen(),
                  ),
                );
              },
            ),
            if (RoleAccess.canDisciplineStudents(_user))
              SettingsTile(
                icon: Icons.shield_outlined,
                iconColor: AppColors.accent,
                iconBg: AppColors.primarySoft,
                title: l10n.standingStaffTitle,
                subtitle: l10n.standingStaffSubtitle,
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => const StaffStudentDisciplineScreen(),
                    ),
                  );
                },
              ),
            if (RoleAccess.canNotifyStudents(_user)) ...[
              SettingsTile(
                icon: Icons.notifications_active_outlined,
                iconColor: AppColors.accent,
                iconBg: AppColors.primarySoft,
                title: l10n.notifyStudentsPushTitle,
                subtitle: l10n.notifyStudentsPushMenuSubtitle,
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => const TeacherNotifyStudentsScreen(
                        channel: NotifyChannel.inApp,
                      ),
                    ),
                  );
                },
              ),
              SettingsTile(
                icon: Icons.sms_outlined,
                iconColor: AppColors.accent,
                iconBg: AppColors.primarySoft,
                title: l10n.notifyStudentsSmsTitle,
                subtitle: l10n.notifyStudentsSmsMenuSubtitle,
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => const TeacherNotifyStudentsScreen(
                        channel: NotifyChannel.sms,
                      ),
                    ),
                  );
                },
              ),
            ],
            SettingsTile(
              icon: Icons.payments_outlined,
              iconColor: AppColors.accent,
              iconBg: AppColors.primarySoft,
              title: l10n.payroll,
              subtitle: l10n.payrollSubtitle,
              onTap: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const StaffPayrollScreen()),
                );
              },
            ),
          ]),
          const SizedBox(height: 16),

          _sectionLabel(l10n.sectionSettings),
          _menuCard([
            SettingsTile(
              icon: Icons.notifications_outlined,
              iconColor: AppColors.accent,
              iconBg: AppColors.primarySoft,
              title: l10n.notifications,
              subtitle: _unreadNotifications > 0
                  ? l10n.notificationsUnreadCount(_unreadNotifications)
                  : (_notifySummary.isEmpty ? l10n.loading : _notifySummary),
              trailing: _unreadNotifications > 0
                  ? Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          constraints: const BoxConstraints(minWidth: 22),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 7,
                            vertical: 3,
                          ),
                          decoration: BoxDecoration(
                            color: AppColors.danger,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            _unreadNotifications > 99
                                ? '99+'
                                : '$_unreadNotifications',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        const SizedBox(width: 4),
                        Icon(
                          Icons.chevron_right_rounded,
                          color: AppColors.textLight,
                          size: 20,
                        ),
                      ],
                    )
                  : null,
              onTap: _openNotifications,
            ),
            if (RoleAccess.supportsBgGps(
              _user?['role'] as String?,
            ))
              SettingsTile(
              icon: Icons.my_location_rounded,
              iconColor: AppColors.accent,
              iconBg: AppColors.primarySoft,
              title: l10n.bgGps,
              subtitle: _bgGpsRunning
                  ? l10n.bgGpsOn
                  : (_bgGpsPreferred ? l10n.bgGpsStarting : l10n.bgGpsOff),
              trailing: Switch.adaptive(
                value: _bgGpsPreferred,
                onChanged: _bgGpsBusy ? null : _toggleBgGps,
              ),
            ),
            SettingsTile(
              icon: Icons.dark_mode_outlined,
              iconColor: AppColors.accent,
              iconBg: AppColors.primarySoft,
              title: l10n.theme,
              subtitle: _themeMode.label(l10n),
              onTap: _openTheme,
            ),
            SettingsTile(
              icon: Icons.language_rounded,
              iconColor: AppColors.accent,
              iconBg: AppColors.primarySoft,
              title: l10n.language,
              subtitle: _language.label,
              onTap: _openLanguage,
            ),
          ]),
          const SizedBox(height: 16),

          _sectionLabel(l10n.sectionHelp),
          _menuCard([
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
            SettingsTile(
              icon: Icons.help_outline_rounded,
              iconColor: AppColors.accent,
              iconBg: AppColors.primarySoft,
              title: l10n.help,
              subtitle: l10n.helpSubtitle,
              onTap: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const StaffProfileHelpScreen(),
                  ),
                );
              },
            ),
          ]),
          const SizedBox(height: 20),

          PremiumCard(
            padding: EdgeInsets.zero,
            radius: 18,
            border: Border.all(color: AppColors.danger.withValues(alpha: 0.18)),
            child: Material(
              color: Colors.transparent,
              child: InkWell(
                onTap: () {
                  HapticFeedback.mediumImpact();
                  AuthActions.logout();
                },
                borderRadius: BorderRadius.circular(18),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 16,
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        Icons.logout_rounded,
                        color: AppColors.danger.withValues(alpha: 0.9),
                        size: 20,
                      ),
                      const SizedBox(width: 10),
                      Text(
                        l10n.logout,
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 15,
                          color: AppColors.danger.withValues(alpha: 0.9),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
