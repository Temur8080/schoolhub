class RoleAccess {
  static const staffRoles = {
    'DIRECTOR',
    'INSTRUCTOR',
    'MECHANIC',
    'REGISTRAR',
    'GROUP_LEADER',
    'ACCOUNTANT',
    'THEORY_TEACHER',
    'MODERATOR',
  };

  static const platformAdminRoles = {'SUPER_ADMIN', 'SUPPORT'};

  static bool isStaff(String? role) =>
      role != null && staffRoles.contains(role);

  static bool requiresMandatoryBgGps(String? role) {
    if (role == null || role.isEmpty) return false;
    if (platformAdminRoles.contains(role)) {
      return false;
    }
    return staffRoles.contains(role);
  }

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

  static bool _roleOrPerm(
    Map<String, dynamic>? user,
    List<String> roles,
    String permission,
  ) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    if (roles.contains(role)) return true;
    return hasPerm(user, permission);
  }

  static bool canManageStaff(Map<String, dynamic>? user) =>
      _roleOrPerm(user, const ['DIRECTOR'], 'STAFF_MANAGE');

  static bool canManageStudents(Map<String, dynamic>? user) =>
      _roleOrPerm(user, const [
        'DIRECTOR',
        'MODERATOR',
        'REGISTRAR',
        'THEORY_TEACHER',
        'GROUP_LEADER',
        'MECHANIC',
      ], 'STUDENTS_MANAGE');

  static bool canViewStudents(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'DIRECTOR' ||
        role == 'MODERATOR' ||
        role == 'REGISTRAR' ||
        role == 'GROUP_LEADER' ||
        role == 'MECHANIC' ||
        role == 'THEORY_TEACHER' ||
        hasPerm(user, 'STUDENTS_MANAGE');
  }

  static bool canMutateStudents(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'DIRECTOR' ||
        role == 'REGISTRAR' ||
        role == 'GROUP_LEADER';
  }

  static bool showAdminHub(Map<String, dynamic>? user) {
    if (isOrgAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    if (role == 'INSTRUCTOR' || role == 'MECHANIC') return false;
    return canManageStudents(user) ||
        canManageGroups(user) ||
        canManageCrm(user) ||
        canManagePayments(user) ||
        canManageStaff(user) ||
        canViewBranches(user) ||
        canViewReports(user) ||
        canViewSchedule(user) ||
        canManageCameras(user);
  }

  static bool canManageGroups(Map<String, dynamic>? user) => _roleOrPerm(
    user,
    const ['DIRECTOR', 'MODERATOR', 'REGISTRAR', 'GROUP_LEADER'],
    'GROUPS_MANAGE',
  );

  static bool canMutateGroups(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'DIRECTOR' || role == 'MODERATOR';
  }

  static bool canViewSchedule(Map<String, dynamic>? user) =>
      _roleOrPerm(user, const [
        'DIRECTOR',
        'MODERATOR',
        'REGISTRAR',
        'GROUP_LEADER',
        'MECHANIC',
        'INSTRUCTOR',
        'THEORY_TEACHER',
        'ACCOUNTANT',
      ], 'SCHEDULE_VIEW') ||
      canManageSchedule(user);

  static bool canManageSchedule(Map<String, dynamic>? user) =>
      _roleOrPerm(user, const [
        'DIRECTOR',
        'MODERATOR',
        'REGISTRAR',
        'GROUP_LEADER',
        'MECHANIC',
      ], 'SCHEDULE_MANAGE');

  static bool canManageCrm(Map<String, dynamic>? user) => _roleOrPerm(
    user,
    const ['DIRECTOR', 'MODERATOR', 'REGISTRAR'],
    'CRM_MANAGE',
  );

  static bool canManagePayments(Map<String, dynamic>? user) =>
      _roleOrPerm(user, const ['DIRECTOR', 'ACCOUNTANT'], 'PAYMENTS_MANAGE');

  static bool canViewReports(Map<String, dynamic>? user) => _roleOrPerm(
    user,
    const ['DIRECTOR', 'MODERATOR', 'ACCOUNTANT', 'MECHANIC'],
    'REPORTS_VIEW',
  );

  static bool canViewBranches(Map<String, dynamic>? user) => isOrgAdmin(user);

  static bool canManageVehicles(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    if (role == 'DIRECTOR' || role == 'MODERATOR' || role == 'MECHANIC') {
      return true;
    }
    return hasPerm(user, 'VEHICLES_MANAGE');
  }

  static bool canMechanicDepartures(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    if (role == 'DIRECTOR' || role == 'MODERATOR' || role == 'MECHANIC') {
      return true;
    }
    return hasPerm(user, 'VEHICLES_MANAGE');
  }

  static bool canManageCameras(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'DIRECTOR' || role == 'MODERATOR';
  }

  static bool isMechanic(Map<String, dynamic>? user) {
    final role = user?['role'] as String? ?? '';
    return role == 'MECHANIC';
  }

  static bool canFleet(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    if (role == 'DIRECTOR' ||
        role == 'MODERATOR' ||
        role == 'INSTRUCTOR' ||
        role == 'MECHANIC') {
      return true;
    }
    return hasPerm(user, 'FLEET_MANAGE');
  }

  static bool canManageFuelLocations(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'DIRECTOR' || role == 'MODERATOR' || role == 'MECHANIC';
  }

  static bool hasMultipleBranches(List<dynamic> branches) {
    return branches.length > 1;
  }

  static bool canResolveFleetAlerts(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    if (role == 'DIRECTOR' || role == 'MODERATOR' || role == 'MECHANIC') {
      return true;
    }
    return hasPerm(user, 'FLEET_MANAGE') && hasPerm(user, 'VEHICLES_MANAGE');
  }

  static bool canCamerasView(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    if (role == 'DIRECTOR' || role == 'MODERATOR') return true;
    return hasPerm(user, 'CAMERAS_VIEW');
  }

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
      'INSTRUCTOR': 'Instruktor',
      'MECHANIC': 'Mexanik',
      'REGISTRAR': 'Registrator',
      'GROUP_LEADER': 'Guruh rahbari',
      'ACCOUNTANT': 'Buxgalter',
      'THEORY_TEACHER': 'Nazariy o\'qituvchi',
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
    return role == 'DIRECTOR' || role == 'MODERATOR' || role == 'GROUP_LEADER';
  }

  static bool canNotifyStudents(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'INSTRUCTOR' ||
        role == 'THEORY_TEACHER' ||
        role == 'GROUP_LEADER' ||
        role == 'DIRECTOR' ||
        role == 'MODERATOR';
  }

  static bool canNotifyOrgStudents(Map<String, dynamic>? user) {
    if (isPlatformAdmin(user)) return true;
    final role = user?['role'] as String? ?? '';
    return role == 'DIRECTOR' || role == 'MODERATOR';
  }
}
