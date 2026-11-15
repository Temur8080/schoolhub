import 'dart:async';

import 'package:flutter/material.dart';

import '../../services/api_client.dart';
import '../../services/app_refresh_bus.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_spacing.dart';
import '../../widgets/premium_card.dart';
import '../../l10n/l10n.dart';
import 'admin_branches_screen.dart';
import 'admin_cameras_admin_screen.dart';
import 'admin_crm_screen.dart';
import 'admin_fleet_admin_screen.dart';
import 'admin_groups_screen.dart';
import 'admin_retraining_screen.dart';
import 'admin_payments_screen.dart';
import 'admin_expenses_screen.dart';
import 'admin_exams_screen.dart';
import 'admin_reports_screen.dart';
import 'admin_schedules_screen.dart';
import 'admin_staff_attendance_screen.dart';
import 'admin_staff_screen.dart';
import 'admin_students_screen.dart';
import 'admin_widgets.dart';
import '../cameras_screen.dart';
import '../mechanic_work_hub.dart';

class AdminHubScreen extends StatefulWidget {
  const AdminHubScreen({super.key});

  @override
  State<AdminHubScreen> createState() => _AdminHubScreenState();
}

class _AdminHubScreenState extends State<AdminHubScreen> {
  Map<String, dynamic>? _user;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    _load();
  }

  @override
  void dispose() {
    AppRefreshBus.instance.removeListener(_onLiveRefresh);
    super.dispose();
  }

  void _onLiveRefresh() {
    if (!mounted || _loading) return;
    unawaited(_load(silent: true));
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() => _loading = true);
    }
    Map<String, dynamic>? user;
    try {
      user = await ApiClient.refreshUser();
    } catch (_) {
      user = null;
    }
    user ??= await ApiClient.getUser();
    if (!mounted) return;
    setState(() {
      _user = user;
      _loading = false;
    });
  }

  void _open(Widget screen) {
    Navigator.of(context, rootNavigator: true).push(
      MaterialPageRoute(builder: (_) => screen),
    );
  }

  void _openScaffolded({required String title, required Widget body}) {
    _open(AdminPageScaffold(title: title, body: body));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    final items = <_HubItem>[
      if (RoleAccess.canViewStudents(_user))
        _HubItem(
          title: l10n.students,
          subtitle: RoleAccess.canMutateStudents(_user)
              ? l10n.adminStudentsSubtitleEdit
              : l10n.adminStudentsSubtitleView,
          icon: Icons.school_outlined,
          color: AppColors.accent,
          onTap: () => _open(const AdminStudentsScreen()),
        ),
      if (RoleAccess.canManageGroups(_user)) ...[
        if (RoleAccess.canMutateGroups(_user)) ...[
          _HubItem(
            title: l10n.adminGroupIntake,
            subtitle: l10n.adminGroupIntakeSubtitle,
            icon: Icons.group_add_outlined,
            color: AppColors.warning,
            onTap: () => _open(const AdminGroupsScreen(intake: true)),
          ),
          _HubItem(
            title: l10n.adminRetraining,
            subtitle: l10n.adminRetrainingSubtitle,
            icon: Icons.replay_outlined,
            color: AppColors.accent,
            onTap: () => _open(const AdminRetrainingScreen()),
          ),
        ],
        _HubItem(
          title: l10n.groups,
          subtitle: l10n.adminGroupsSubtitle,
          icon: Icons.groups_outlined,
          color: AppColors.sky,
          onTap: () => _open(const AdminGroupsScreen()),
        ),
      ],
      if (RoleAccess.canViewSchedule(_user))
        _HubItem(
          title: l10n.adminScheduleTitle,
          subtitle: RoleAccess.canManageSchedule(_user)
              ? l10n.adminScheduleSubtitleEdit
              : l10n.adminScheduleSubtitleView,
          icon: Icons.calendar_month_outlined,
          color: AppColors.primary,
          onTap: () => _open(const AdminSchedulesScreen()),
        ),
      if (RoleAccess.canManageExams(_user))
        _HubItem(
          title: l10n.adminExamsTitle,
          subtitle: l10n.adminExamsSubtitle,
          icon: Icons.quiz_outlined,
          color: const Color(0xFF0F766E),
          onTap: () => _open(const AdminExamsScreen()),
        ),
      if (RoleAccess.canManageStaff(_user))
        _HubItem(
          title: l10n.ratingStaffList,
          subtitle: l10n.adminStaffSubtitle,
          icon: Icons.badge_outlined,
          color: AppColors.primaryDark,
          onTap: () => _open(const AdminStaffScreen()),
        ),
      if (RoleAccess.canManageStaff(_user))
        _HubItem(
          title: l10n.adminStaffAttendanceTitle,
          subtitle: l10n.adminStaffAttendanceSubtitle,
          icon: Icons.fact_check_outlined,
          color: AppColors.success,
          onTap: () => _open(const AdminStaffAttendanceScreen()),
        ),
      if (RoleAccess.canManageCrm(_user))
        _HubItem(
          title: l10n.adminCrmTitle,
          subtitle: l10n.adminCrmSubtitle,
          icon: Icons.handshake_outlined,
          color: const Color(0xFF7C3AED),
          onTap: () => _open(const AdminCrmScreen()),
        ),
      if (RoleAccess.canManagePayments(_user))
        _HubItem(
          title: l10n.adminPaymentsTitle,
          subtitle: l10n.adminPaymentsSubtitle,
          icon: Icons.payments_outlined,
          color: AppColors.success,
          onTap: () => _open(const AdminPaymentsScreen()),
        ),
      if (RoleAccess.canManageExpenses(_user))
        _HubItem(
          title: l10n.adminExpensesTitle,
          subtitle: l10n.adminExpensesSubtitle,
          icon: Icons.account_balance_wallet_outlined,
          color: const Color(0xFFB45309),
          onTap: () => _open(const AdminExpensesScreen()),
        ),
      if (RoleAccess.canViewReports(_user))
        _HubItem(
          title: l10n.adminReportsTitle,
          subtitle: l10n.adminReportsSubtitle,
          icon: Icons.insights_outlined,
          color: AppColors.accent,
          onTap: () => _open(const AdminReportsScreen()),
        ),
      if (RoleAccess.canManageVehicles(_user))
        _HubItem(
          title: l10n.adminFleetTitle,
          subtitle: l10n.adminFleetSubtitle,
          icon: Icons.garage_outlined,
          color: AppColors.sky,
          onTap: () => _open(const AdminFleetAdminScreen()),
        ),
      if (RoleAccess.canCamerasView(_user))
        _HubItem(
          title: l10n.camerasTitle,
          subtitle: l10n.adminCamerasSubtitle,
          icon: Icons.videocam_outlined,
          color: AppColors.danger,
          onTap: () => _openScaffolded(
            title: l10n.camerasTitle,
            body: const CamerasScreen(showHeader: false),
          ),
        ),
      if (RoleAccess.canManageCameras(_user))
        _HubItem(
          title: l10n.adminCameraAdminTitle,
          subtitle: l10n.adminCameraAdminSubtitle,
          icon: Icons.settings_input_antenna_outlined,
          color: const Color(0xFFBE123C),
          onTap: () => _open(const AdminCamerasAdminScreen()),
        ),
      if (RoleAccess.canMechanicDepartures(_user))
        _HubItem(
          title: l10n.adminDeparturesTitle,
          subtitle: l10n.adminDeparturesSubtitle,
          icon: Icons.assignment_turned_in_outlined,
          color: AppColors.warning,
          onTap: () => _openScaffolded(
            title: l10n.adminDeparturesTitle,
            body: const MechanicWorkHub(embedded: true),
          ),
        ),
      if (RoleAccess.canViewBranches(_user))
        _HubItem(
          title: l10n.adminBranchesTitle,
          subtitle: l10n.adminBranchesHubSubtitle,
          icon: Icons.apartment_outlined,
          color: AppColors.textMuted,
          onTap: () => _open(const AdminBranchesScreen()),
        ),
    ];

    if (items.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            l10n.adminHubNoModules,
            textAlign: TextAlign.center,
            style: TextStyle(
              color: AppColors.textMuted,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        for (final item in items) ...[
          PremiumCard(
            onTap: item.onTap,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: item.color.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(item.icon, color: item.color),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        item.title,
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 15,
                          color: AppColors.text,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        item.subtitle,
                        style: TextStyle(
                          fontSize: 12.5,
                          color: AppColors.textMuted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded, color: AppColors.textLight),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
        ],
      ],
    );
  }
}

class _HubItem {
  final String title;
  final String subtitle;
  final IconData icon;
  final Color color;
  final VoidCallback onTap;

  _HubItem({
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.color,
    required this.onTap,
  });
}
