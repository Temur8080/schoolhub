import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../l10n/l10n.dart';

enum AppLanguage {
  uz('uz', 'O\'zbek'),
  ru('ru', 'Русский'),
  en('en', 'English');

  final String code;
  final String label;
  const AppLanguage(this.code, this.label);

  static AppLanguage fromCode(String? code) {
    return AppLanguage.values.firstWhere(
      (l) => l.code == code,
      orElse: () => AppLanguage.uz,
    );
  }

  Locale get locale => Locale(code);
}

enum AppThemeMode {
  system('system'),
  light('light'),
  dark('dark');

  final String code;
  const AppThemeMode(this.code);

  String label(AppLocalizations? l10n) {
    if (l10n == null) {
      switch (this) {
        case AppThemeMode.system:
          return 'Tizim bo\'yicha';
        case AppThemeMode.light:
          return 'Kunduzgi';
        case AppThemeMode.dark:
          return 'Kechki';
      }
    }
    switch (this) {
      case AppThemeMode.system:
        return l10n.themeSystem;
      case AppThemeMode.light:
        return l10n.themeLight;
      case AppThemeMode.dark:
        return l10n.themeDark;
    }
  }

  static AppThemeMode fromCode(String? code) {
    return AppThemeMode.values.firstWhere(
      (m) => m.code == code,
      orElse: () => AppThemeMode.system,
    );
  }

  ThemeMode get materialMode {
    switch (this) {
      case AppThemeMode.light:
        return ThemeMode.light;
      case AppThemeMode.dark:
        return ThemeMode.dark;
      case AppThemeMode.system:
        return ThemeMode.system;
    }
  }
}

class AppPreferences {
  static const _langKey = 'app_language';
  static const _themeKey = 'app_theme_mode';
  static const _notifyFleetKey = 'notify_fleet';
  static const _notifyAttendanceKey = 'notify_attendance';
  static const _notifyTasksKey = 'notify_tasks';
  static const _staffBgGpsKey = 'staff_bg_gps_enabled';
  static const _activeBranchKey = 'avtomaktab.activeBranchId';

  static Future<AppLanguage> getLanguage() async {
    final prefs = await SharedPreferences.getInstance();
    return AppLanguage.fromCode(prefs.getString(_langKey));
  }

  static Future<void> setLanguage(AppLanguage lang) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_langKey, lang.code);
  }

  static Future<AppThemeMode> getThemeMode() async {
    final prefs = await SharedPreferences.getInstance();
    return AppThemeMode.fromCode(prefs.getString(_themeKey));
  }

  static Future<void> setThemeMode(AppThemeMode mode) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_themeKey, mode.code);
  }

  static Future<bool> notifyFleet() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_notifyFleetKey) ?? true;
  }

  static Future<void> setNotifyFleet(bool v) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_notifyFleetKey, v);
  }

  static Future<bool> notifyAttendance() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_notifyAttendanceKey) ?? true;
  }

  static Future<void> setNotifyAttendance(bool v) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_notifyAttendanceKey, v);
  }

  static Future<bool> notifyTasks() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_notifyTasksKey) ?? true;
  }

  static Future<void> setNotifyTasks(bool v) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_notifyTasksKey, v);
  }

  static const _updateBannerDismissedKey = 'update_banner_dismissed_build';

  /// Foydalanuvchi yopib qo‘ygan eng oxirgi build raqami (0 = hali yopilmagan).
  static Future<int> updateBannerDismissedBuild() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getInt(_updateBannerDismissedKey) ?? 0;
  }

  static Future<void> setUpdateBannerDismissedBuild(int build) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt(_updateBannerDismissedKey, build);
  }

  static Future<bool> staffBgGpsEnabled() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_staffBgGpsKey) ?? true;
  }

  static Future<void> setStaffBgGpsEnabled(bool v) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_staffBgGpsKey, v);
  }

  static Future<String?> getActiveBranchId() async {
    final prefs = await SharedPreferences.getInstance();
    final v = prefs.getString(_activeBranchKey);
    if (v == null || v.isEmpty) return null;
    return v;
  }

  static Future<void> setActiveBranchId(String? id) async {
    final prefs = await SharedPreferences.getInstance();
    if (id == null || id.isEmpty) {
      await prefs.remove(_activeBranchKey);
    } else {
      await prefs.setString(_activeBranchKey, id);
    }
  }

  static Future<String> notificationsSummary(AppLocalizations l10n) async {
    final fleet = await notifyFleet();
    final attendance = await notifyAttendance();
    final tasks = await notifyTasks();
    return l10n.notificationsSummary(
      fleet: fleet,
      attendance: attendance,
      tasks: tasks,
    );
  }
}
