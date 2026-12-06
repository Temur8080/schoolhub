class RoleAccess {
  static const staffRoles = {
    'DIRECTOR',
    'DRIVER',
    'MECHANIC',
    'MARKETOLOG',
    'REGISTRAR',
    'CLASS_TEACHER',
    'ACCOUNTANT',
    'TEACHER',
    'HEAD_TEACHER',
    'MODERATOR',
  };

  static const platformAdminRoles = {'SUPER_ADMIN', 'SUPPORT'};

  static bool isStaff(String? role) =>
      role != null && staffRoles.contains(role);

  /// Staff roles that can optionally share background GPS (never required for app use).
  static bool supportsBgGps(String? role) {
    if (role == null || role.isEmpty) return false;
    if (platformAdminRoles.contains(role)) {
      return false;
    }
    return staffRoles.contains(role);
  }

  @Deprecated('Use supportsBgGps — background GPS is optional (App Store 5.1.5)')
  static bool requiresMandatoryBgGps(String? role) => supportsBgGps(role);

  static bool isPlatformAdmin(Map<String, dynamic>? user) {
    final role = user?['role'] as String? ?? '';
    return platformAdminRoles.contains(role);
  }

  static bool isOrgAdmin(Map<String, dynamic>? user) {
    final role = user?['role'] as String? ?? '';
    return role == 'DIRECTOR' || role == 'MODERATOR' || isPlatformAdmin(user);
  }

  static bool showPersonalAttendanceTab(Map<String, dynamic>? user) =>
      !isOrgAdmin(user);

  static List<String> permissionsOf(Map<String, dynamic>? user) {
    final raw = user?['permissions'];
    if (raw is! List) return const [];
    return raw.map((e) => e.toString()).toList();
  }

  static bool hasPerm(Map<String, dynamic>? user, String permission) {
    if (isPlatformAdmin(user)) return true;
    return permissionsOf(user).contains(permission);
  }

  static bool hasAnyPerm(Map<String, dynamic>? user, List<String> permissions) {
    if (isPlatformAdmin(user)) return true;
    final have = permissionsOf(user);
    return permissions.any(have.contains);
  }

  /// Rol YOKI huquq — ikkalasidan biri yetarli (web `canAccessNav` bilan bir xil).
  /// Qisman `permissions` ro‘yxati bo‘lsa ham rol defaulti yo‘qolmasin.
  static bool _roleOrPerm(
    Map<String, dynamic>? user, {
    required List<String> permissions,
    required List<String> defaultRoles,
  }) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    if (defaultRoles.contains(role)) return true;
    final have = permissionsOf(user);
    if (have.isEmpty) return false;
    return permissions.any(have.contains);
  }

  static bool canManageStaff(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['STAFF_MANAGE'],
        defaultRoles: const ['DIRECTOR'],
      );

  static bool canManageStudents(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['STUDENTS_MANAGE'],
        defaultRoles: const [
          'DIRECTOR',
          'MODERATOR',
          'REGISTRAR',
          'TEACHER',
          'CLASS_TEACHER',
          'HEAD_TEACHER',
          'MARKETOLOG',
        ],
      );

  /// To‘liq boshqaruv yoki o‘ziga bog‘langan o‘quvchilarni ko‘rish
  /// (sinf rahbari, o‘qituvchi, o‘quv ishlari bo‘yicha o‘rinbosar).
  static bool canViewStudents(Map<String, dynamic>? user) {
    if (canManageStudents(user)) return true;
    final role = user?['role'] as String? ?? '';
    if (role == 'CLASS_TEACHER' ||
        role == 'HEAD_TEACHER' ||
        role == 'TEACHER') {
      return true;
    }
    return canManageSchedule(user);
  }

  static bool canMutateStudents(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['STUDENTS_MANAGE'],
        defaultRoles: const ['DIRECTOR', 'REGISTRAR', 'CLASS_TEACHER', 'HEAD_TEACHER'],
      );

  /// Imtihonlar / baholash (yozish + natija)
  /// Boshqaruv (admin) tab — berilgan huquqlarga qarab (rol bloklanmaydi).
  static bool showAdminHub(Map<String, dynamic>? user) {
    if (isOrgAdmin(user)) return true;
    return canManageStudents(user) ||
        canManageGroups(user) ||
        canManageCrm(user) ||
        canManagePayments(user) ||
        canManageExpenses(user) ||
        canManageStaff(user) ||
        canViewBranches(user) ||
        canViewReports(user) ||
        canViewSchedule(user) ||
        canManageCameras(user) ||
        canCamerasView(user) ||
        canManageVehicles(user);
  }

  static bool canManageGroups(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['GROUPS_MANAGE'],
        defaultRoles: const [
          'DIRECTOR',
          'MODERATOR',
          'REGISTRAR',
          'CLASS_TEACHER',
          'HEAD_TEACHER',
        ],
      );

  static bool canMutateGroups(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['GROUPS_MANAGE'],
        defaultRoles: const ['DIRECTOR', 'MODERATOR'],
      );

  static bool canSendContract(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['GROUPS_MANAGE', 'STUDENTS_MANAGE'],
        defaultRoles: const ['DIRECTOR', 'MODERATOR', 'CLASS_TEACHER'],
      );

  static bool canViewSchedule(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['SCHEDULE_VIEW', 'SCHEDULE_MANAGE'],
        defaultRoles: const [
          'DIRECTOR',
          'MODERATOR',
          'REGISTRAR',
          'CLASS_TEACHER',
          'MECHANIC',
          'MARKETOLOG',
          'DRIVER',
          'TEACHER',
          'HEAD_TEACHER',
          'ACCOUNTANT',
        ],
      );

  static bool canManageSchedule(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['SCHEDULE_MANAGE'],
        defaultRoles: const [
          'DIRECTOR',
          'MODERATOR',
          'REGISTRAR',
          'CLASS_TEACHER',
          'HEAD_TEACHER',
        ],
      );

  /// Dars davomati (API: `/app/attendance/*`). O‘qituvchi — o‘z darslari, sinf rahbari — o‘z sinfi.
  static bool canViewLessonAttendance(Map<String, dynamic>? user) {
    const roles = [
      'DIRECTOR',
      'MODERATOR',
      'HEAD_TEACHER',
      'CLASS_TEACHER',
      'TEACHER',
      'REGISTRAR',
      'ACCOUNTANT',
    ];
    return roles.contains(user?['role']) || isPlatformAdmin(user);
  }

  static bool canManageCrm(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['CRM_MANAGE'],
        defaultRoles: const ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'MARKETOLOG'],
      );

  static bool canManagePayments(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['PAYMENTS_MANAGE'],
        defaultRoles: const [
          'DIRECTOR',
          'ACCOUNTANT',
          'REGISTRAR',
          'MODERATOR',
        ],
      );

  static bool canManageExpenses(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['EXPENSES_MANAGE'],
        defaultRoles: const [
          'DIRECTOR',
          'MODERATOR',
          'ACCOUNTANT',
          'MECHANIC',
          'REGISTRAR',
        ],
      );

  static bool canViewReports(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['REPORTS_VIEW'],
        defaultRoles: const [
          'DIRECTOR',
          'MODERATOR',
          'ACCOUNTANT',
          'MECHANIC',
          'MARKETOLOG',
        ],
      );

  static bool canViewBranches(Map<String, dynamic>? user) => isOrgAdmin(user);

  static bool canManageVehicles(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['VEHICLES_MANAGE'],
        defaultRoles: const ['DIRECTOR', 'MODERATOR', 'MECHANIC'],
      );

  static bool canMechanicDepartures(Map<String, dynamic>? user) =>
      canManageVehicles(user);

  static bool canManageCameras(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'DIRECTOR' || role == 'MODERATOR';
  }

  static bool isMechanic(Map<String, dynamic>? user) {
    final role = user?['role'] as String? ?? '';
    return role == 'MECHANIC';
  }

  static bool canFleet(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['FLEET_MANAGE', 'VEHICLES_MANAGE'],
        defaultRoles: const [
          'DIRECTOR',
          'MODERATOR',
          'DRIVER',
          'MECHANIC',
        ],
      );

  static bool canManageFuelLocations(Map<String, dynamic>? user) =>
      canManageVehicles(user);

  static bool hasMultipleBranches(List<dynamic> branches) {
    return branches.length > 1;
  }

  static bool canResolveFleetAlerts(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    return hasPerm(user, 'FLEET_MANAGE') && hasPerm(user, 'VEHICLES_MANAGE');
  }

  static bool canCamerasView(Map<String, dynamic>? user) => _roleOrPerm(
        user,
        permissions: const ['CAMERAS_VIEW'],
        defaultRoles: const ['DIRECTOR', 'MODERATOR'],
      );

  static bool canInAppNotifications(
    Map<String, dynamic>? user, [
    String? roleFallback,
  ]) {
    final role = (user?['role'] as String?) ?? roleFallback ?? '';
    return role == 'STUDENT' ||
        isStaff(role) ||
        platformAdminRoles.contains(role);
  }

  static String roleLabel(String? role, [dynamic l10n]) {
    if (l10n != null) {
      try {
        return (l10n as dynamic).roleLabel(role) as String;
      } catch (_) {}
    }
    const labels = {
      'SUPER_ADMIN': 'Platforma administratori',
      'SUPPORT': 'Texnik yordam',
      'DIRECTOR': 'Direktor',
      'DRIVER': 'Avtobus haydovchisi',
      'MECHANIC': 'Mexanik',
      'MARKETOLOG': 'Marketolog',
      'REGISTRAR': 'Qabul bo\'limi',
      'CLASS_TEACHER': 'Sinf rahbari',
      'ACCOUNTANT': 'Buxgalter',
      'TEACHER': 'O\'qituvchi',
      'HEAD_TEACHER': 'O\'quv ishlari bo\'yicha o\'rinbosar',
      'MODERATOR': 'Moderator',
      'STUDENT': 'O\'quvchi',
      'PARENT': 'Ota-ona',
    };
    if (role == null) return '';
    return labels[role] ?? role;
  }

  static bool canRateStaff(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'DIRECTOR' || role == 'MODERATOR';
  }

  static bool canDisciplineStudents(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'DIRECTOR' ||
        role == 'MODERATOR' ||
        role == 'CLASS_TEACHER' ||
        hasPerm(user, 'STUDENTS_MANAGE');
  }

  static bool canNotifyStudents(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'DRIVER' ||
        role == 'TEACHER' ||
        role == 'CLASS_TEACHER' ||
        role == 'DIRECTOR' ||
        role == 'MODERATOR' ||
        hasPerm(user, 'NOTIFICATIONS_SEND');
  }

  static bool canNotifyOrgStudents(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'DIRECTOR' ||
        role == 'MODERATOR' ||
        hasPerm(user, 'NOTIFICATIONS_SEND');
  }
}
