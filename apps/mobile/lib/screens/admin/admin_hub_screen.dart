import 'package:flutter/material.dart';

import '../../services/api_client.dart';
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
import 'admin_payments_screen.dart';
import 'admin_reports_screen.dart';
import 'admin_schedules_screen.dart';
import 'admin_staff_attendance_screen.dart';
import 'admin_staff_screen.dart';
import 'admin_students_screen.dart';
import '../cameras_screen.dart';
import '../fleet_map_screen.dart';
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
    _load();
  }

  Future<void> _load() async {
    final user = await ApiClient.getUser();
    if (!mounted) return;
    setState(() {
      _user = user;
      _loading = false;
    });
  }

  void _open(Widget screen) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));
  }

  void _openScaffolded({required String title, required Widget body}) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          backgroundColor: AppColors.bg,
          appBar: AppBar(
            title: Text(title),
            backgroundColor: AppColors.surface,
            foregroundColor: AppColors.text,
          ),
          body: body,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    final items = <_HubItem>[
      if (RoleAccess.canViewStudents(_user))
        _HubItem(
          title: 'O\'quvchilar',
          subtitle: RoleAccess.canMutateStudents(_user)
              ? 'Ro\'yxat, qo\'shish, tahrir'
              : 'Ro\'yxatni ko\'rish',
          icon: Icons.school_outlined,
          color: AppColors.accent,
          onTap: () => _open(const AdminStudentsScreen()),
        ),
      if (RoleAccess.canManageGroups(_user))
        _HubItem(
          title: 'Guruhlar',
          subtitle: 'Guruhlar va rahbarlar',
          icon: Icons.groups_outlined,
          color: AppColors.sky,
          onTap: () => _open(const AdminGroupsScreen()),
        ),
      if (RoleAccess.canManageSchedule(_user))
        _HubItem(
          title: 'Jadval',
          subtitle: 'Amaliy va nazariy darslar',
          icon: Icons.calendar_month_outlined,
          color: AppColors.primary,
          onTap: () => _open(const AdminSchedulesScreen()),
        ),
      if (RoleAccess.canManageStaff(_user))
        _HubItem(
          title: 'Hodimlar',
          subtitle: 'Ro\'yxat, tasdiqlash, payroll',
          icon: Icons.badge_outlined,
          color: AppColors.primaryDark,
          onTap: () => _open(const AdminStaffScreen()),
        ),
      if (RoleAccess.canManageStaff(_user))
        _HubItem(
          title: 'Keldi / Ketdi',
          subtitle: 'Hodimlar davomati',
          icon: Icons.fact_check_outlined,
          color: AppColors.success,
          onTap: () => _open(const AdminStaffAttendanceScreen()),
        ),
      if (RoleAccess.canManageCrm(_user))
        _HubItem(
          title: 'CRM',
          subtitle: 'Lidlar va konversiya',
          icon: Icons.handshake_outlined,
          color: const Color(0xFF7C3AED),
          onTap: () => _open(const AdminCrmScreen()),
        ),
      if (RoleAccess.canManagePayments(_user))
        _HubItem(
          title: 'To\'lovlar',
          subtitle: 'Qarzdorlar va to\'lovlar',
          icon: Icons.payments_outlined,
          color: AppColors.success,
          onTap: () => _open(const AdminPaymentsScreen()),
        ),
      if (RoleAccess.canViewReports(_user))
        _HubItem(
          title: 'Hisobotlar',
          subtitle: 'KPI, yuklama, GPS',
          icon: Icons.insights_outlined,
          color: AppColors.accent,
          onTap: () => _open(const AdminReportsScreen()),
        ),
      if (RoleAccess.canFleet(_user)) ...[
        _HubItem(
          title: 'Jonli xarita',
          subtitle: 'GPS, hodimlar, o‘quvchilar, poligon',
          icon: Icons.map_rounded,
          color: AppColors.success,
          onTap: () => _openScaffolded(
            title: 'Jonli xarita',
            body: const FleetMapScreen(tabMode: true),
          ),
        ),
        _HubItem(
          title: 'Xarita boshqaruvi',
          subtitle: 'Mashina, marshrut, poligon',
          icon: Icons.garage_outlined,
          color: AppColors.sky,
          onTap: () => _open(const AdminFleetAdminScreen()),
        ),
      ],
      if (RoleAccess.canCamerasView(_user)) ...[
        _HubItem(
          title: 'Kameralar',
          subtitle: 'Jonli ko‘rish',
          icon: Icons.videocam_outlined,
          color: AppColors.danger,
          onTap: () => _openScaffolded(
            title: context.l10n.camerasTitle,
            body: const CamerasScreen(showHeader: false),
          ),
        ),
        _HubItem(
          title: 'Kamera admin',
          subtitle: 'Agentlar va xonalar',
          icon: Icons.settings_input_antenna_outlined,
          color: const Color(0xFFBE123C),
          onTap: () => _open(const AdminCamerasAdminScreen()),
        ),
      ],
      if (RoleAccess.canMechanicDepartures(_user))
        _HubItem(
          title: 'Chiqish',
          subtitle: 'Chiqish tekshiruvi va amaliyot',
          icon: Icons.assignment_turned_in_outlined,
          color: AppColors.warning,
          onTap: () => _openScaffolded(
            title: context.l10n.mechanicTabDepartures,
            body: const MechanicWorkHub(embedded: true),
          ),
        ),
      if (RoleAccess.canManageBranches(_user))
        _HubItem(
          title: 'Filiallar',
          subtitle: 'Filiallar ro\'yxati',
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
            'Bu rol uchun boshqaruv modullari yo\'q',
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
        Text(
          'Tashkilot boshqaruvi',
          style: TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w800,
            color: AppColors.text,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          RoleAccess.roleLabel(_user?['role'] as String?),
          style: TextStyle(fontSize: 13, color: AppColors.textMuted),
        ),
        const SizedBox(height: 16),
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
