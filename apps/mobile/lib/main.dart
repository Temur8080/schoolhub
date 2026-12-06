import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter/services.dart';
import 'l10n/l10n.dart';
import 'theme/app_theme.dart';
import 'theme/app_color_scheme.dart';
import 'theme/app_colors.dart';
import 'constants/app_brand.dart';
import 'services/api_client.dart';
import 'services/app_preferences.dart';
import 'services/auth_actions.dart';
import 'services/pin_service.dart';
import 'services/push_notification_service.dart';
import 'services/role_access.dart';
import 'services/location_disclosure.dart';
import 'services/staff_location_service.dart';
import 'services/student_lesson_reminder_service.dart';
import 'screens/login_screen.dart';
import 'screens/pin_setup_screen.dart';
import 'screens/pin_unlock_screen.dart';
import 'screens/parent_home_screen.dart';
import 'screens/student_home_screen.dart';
import 'screens/staff_shell_screen.dart';
import 'screens/staff_onboarding_screen.dart';
import 'screens/pending_approval_screen.dart';
import 'widgets/loading_view.dart';
import 'widgets/app_update_gate.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  SystemChrome.setPreferredOrientations(const [
    DeviceOrientation.portraitUp,
    DeviceOrientation.portraitDown,
    DeviceOrientation.landscapeLeft,
    DeviceOrientation.landscapeRight,
  ]);
  StaffLocationService.initPlugin();
  unawaited(StudentLessonReminderService.instance.init());
  runApp(const SchoolHubApp());
}

class SchoolHubApp extends StatefulWidget {
  const SchoolHubApp({super.key});

  @override
  State<SchoolHubApp> createState() => _SchoolHubAppState();
}

class _SchoolHubAppState extends State<SchoolHubApp> {
  bool _booting = true;
  bool _loggedIn = false;
  bool _pinUnlocked = false;
  bool _hasPin = false;
  String _role = '';
  String _onboardingStatus = 'APPROVED';
  String? _loginNotice;
  Locale? _locale;
  ThemeMode _themeMode = ThemeMode.system;

  @override
  void initState() {
    super.initState();
    AuthActions.onLogout = _logout;
    AuthActions.onSessionExpired = _onSessionExpired;
    ApiClient.onSessionExpired = (msg) => unawaited(AuthActions.sessionExpired(msg));
    _boot();
  }

  Future<void> _boot() async {
    final lang = await AppPreferences.getLanguage();
    final theme = await AppPreferences.getThemeMode();

    if (mounted) {
      setState(() {
        _locale = lang.locale;
        _themeMode = theme.materialMode;
      });
    }
    await _checkAuth();
  }

  void _onLanguageChanged(AppLanguage lang) {
    setState(() => _locale = lang.locale);
  }

  void _onThemeChanged(AppThemeMode mode) {
    setState(() => _themeMode = mode.materialMode);
  }

  Future<void> _checkAuth() async {
    final token = await ApiClient.getToken();
    final user = await ApiClient.getUser();
    if (!mounted) return;

    if (token == null || user == null) {
      setState(() {
        _booting = false;
        _loggedIn = false;
        _pinUnlocked = false;
        _hasPin = false;
      });
      return;
    }

    final meRes = await ApiClient.get('/app/me');
    if (!mounted) return;
    if (meRes.statusCode == 401 || meRes.statusCode == 403) {
      final notice = ApiClient.studyEndedMessage(meRes);
      await ApiClient.clearAuth();
      await PinService.clearPin();
      setState(() {
        _booting = false;
        _loggedIn = false;
        _pinUnlocked = false;
        _hasPin = false;
        _role = '';
        _onboardingStatus = 'APPROVED';
        _loginNotice = notice;
      });
      return;
    }

    Map<String, dynamic> fresh = Map<String, dynamic>.from(user);
    if (meRes.statusCode == 200) {
      final me = jsonDecode(meRes.body) as Map<String, dynamic>;
      fresh = {...fresh, ...me};
      await ApiClient.setToken(token, fresh);
    }

    final role = fresh['role'] as String? ?? '';
    final onboarding = fresh['onboardingStatus'] as String? ?? 'APPROVED';
    final hasPin = await PinService.hasPin();
    if (!mounted) return;
    setState(() {
      _booting = false;
      _loggedIn = true;
      _hasPin = hasPin;
      _pinUnlocked = false;
      _role = role;
      _onboardingStatus = onboarding;
    });
    unawaited(_maybeStartStaffGps(role, onboarding));
  }

  void _onLogin() async {
    final user = await ApiClient.getUser();
    final role = user?['role'] as String? ?? '';
    final onboarding = user?['onboardingStatus'] as String? ?? 'APPROVED';
    final hasPin = await PinService.hasPin();
    if (!mounted) return;
    setState(() {
      _loggedIn = true;
      _hasPin = hasPin;
      _pinUnlocked = false;
      _role = role;
      _onboardingStatus = onboarding;
    });
    unawaited(_maybeStartStaffGps(role, onboarding));
  }

  void _onPinReady() {
    setState(() {
      _hasPin = true;
      _pinUnlocked = true;
    });
    _onAppUnlocked();
  }

  void _onPinUnlocked() {
    setState(() => _pinUnlocked = true);
    _onAppUnlocked();
  }

  /// PIN'dan o'tildi: push tokenini ro'yxatdan o'tkazamiz va kutilayotgan
  /// bildirishnoma bosilishini ochamiz (PIN'ni chetlab o'tmaslik uchun faqat shu yerda).
  void _onAppUnlocked() {
    final push = PushNotificationService.instance;
    push.setUnlocked(true);
    unawaited(push.registerForCurrentUser());
  }

  /// Background GPS is optional — never block app entry (App Store 5.1.5).
  Future<void> _maybeStartStaffGps(String role, String onboarding) async {
    if (RoleAccess.supportsBgGps(role) && onboarding == 'APPROVED') {
      try {
        await StaffLocationService.tryStartOptional()
            .timeout(const Duration(seconds: 12));
      } catch (_) {}
    } else {
      await StaffLocationService.stop();
    }
  }

  void _onSessionExpired(String? serverMessage) {
    if (!mounted || !_loggedIn) return;
    // Ustida ochilgan barcha sahifalarni yopamiz — login ildiz ekranda ko'rinadi.
    AppNavigator.key.currentState?.popUntil((route) => route.isFirst);
    final studyEnded = serverMessage != null && serverMessage.startsWith('STUDY_ENDED');
    setState(() {
      _loginNotice = studyEnded
          ? ApiClient.displayAuthError(serverMessage)
          : context.l10n.sessionExpiredRelogin;
    });
  }

  Future<void> _logout() async {
    PushNotificationService.instance.setUnlocked(false);
    if (!mounted) return;
    setState(() {
      _loggedIn = false;
      _pinUnlocked = false;
      _hasPin = false;
      _role = '';
      _onboardingStatus = 'APPROVED';
    });
  }

  Widget _staffFlow() {
    if (_onboardingStatus == 'INVITED') {
      return StaffOnboardingScreen(
        onComplete: () async {
          final res = await ApiClient.get('/app/onboarding/status');
          if (res.statusCode == 200) {
            final d = jsonDecode(res.body) as Map<String, dynamic>;
            final user = await ApiClient.getUser();
            if (user != null) {
              user['onboardingStatus'] = d['onboardingStatus'];
              final token = await ApiClient.getToken();
              if (token != null) await ApiClient.setToken(token, user);
            }
            setState(
              () => _onboardingStatus =
                  d['onboardingStatus'] as String? ?? 'PENDING_APPROVAL',
            );
          }
        },
      );
    }
    if (_onboardingStatus == 'PENDING_APPROVAL') {
      return PendingApprovalScreen(
        onApproved: () {
          setState(() => _onboardingStatus = 'APPROVED');
          unawaited(_maybeStartStaffGps(_role, 'APPROVED'));
        },
      );
    }
    return StaffShellScreen(
      role: _role,
      onLanguageChanged: _onLanguageChanged,
      onThemeChanged: _onThemeChanged,
    );
  }

  Widget _homeForRole() {
    if (_role == 'STUDENT') {
      return StudentHomeScreen(
        onLanguageChanged: _onLanguageChanged,
        onThemeChanged: _onThemeChanged,
      );
    }
    if (_role == 'PARENT') {
      return ParentHomeScreen(
        onLanguageChanged: _onLanguageChanged,
        onThemeChanged: _onThemeChanged,
      );
    }
    if (RoleAccess.isStaff(_role)) return _staffFlow();
    if (RoleAccess.platformAdminRoles.contains(_role)) {
      return StaffShellScreen(
        role: _role,
        onLanguageChanged: _onLanguageChanged,
        onThemeChanged: _onThemeChanged,
      );
    }
    return _UnsupportedRoleScreen(role: _role, onLogout: _logout);
  }

  Widget _authHome() {
    if (!_loggedIn) {
      return LoginScreen(
        onLogin: () {
          setState(() => _loginNotice = null);
          _onLogin();
        },
        onLanguageChanged: _onLanguageChanged,
        onThemeChanged: _onThemeChanged,
        initialError: _loginNotice,
      );
    }
    if (!_pinUnlocked) {
      if (!_hasPin) {
        return PinSetupScreen(onComplete: _onPinReady);
      }
      return PinUnlockScreen(onUnlocked: _onPinUnlocked);
    }
    return _homeForRole();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: AppNavigator.key,
      title: AppBrand.name,
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      darkTheme: AppTheme.dark(),
      themeMode: _themeMode,
      locale: _locale,
      supportedLocales: AppLanguage.values.map((l) => l.locale).toList(),
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      builder: (context, child) {
        final scheme = context.appColors;
        final isDark = Theme.of(context).brightness == Brightness.dark;
        AppColors.bind(scheme);
        return AnnotatedRegion<SystemUiOverlayStyle>(
          value: SystemUiOverlayStyle(
            statusBarColor: Colors.transparent,
            statusBarIconBrightness: isDark
                ? Brightness.light
                : Brightness.dark,
            statusBarBrightness: isDark ? Brightness.dark : Brightness.light,
            // Transparent nav bar — Android 15 edge-to-edge; SafeArea handles insets.
            systemNavigationBarColor: Colors.transparent,
            systemNavigationBarDividerColor: Colors.transparent,
            systemNavigationBarIconBrightness: isDark
                ? Brightness.light
                : Brightness.dark,
            systemNavigationBarContrastEnforced: false,
          ),
          child: AppUpdateGate(
            showBanner: !_booting && _loggedIn && _pinUnlocked,
            child: child ?? const SizedBox.shrink(),
          ),
        );
      },
      home: _booting ? const SplashView() : _authHome(),
    );
  }
}

class _UnsupportedRoleScreen extends StatelessWidget {
  final String role;
  final Future<void> Function() onLogout;

  const _UnsupportedRoleScreen({
    required this.role,
    required this.onLogout,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final label = RoleAccess.roleLabel(role, l10n);
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.info_outline_rounded, size: 56, color: AppColors.textMuted),
              const SizedBox(height: 16),
              Text(
                l10n.unsupportedRoleTitle,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w800,
                  color: AppColors.text,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                label.isEmpty
                    ? l10n.unsupportedRoleWebOnly
                    : l10n.unsupportedRoleWebOnlyNamed(label),
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 14, color: AppColors.textMuted),
              ),
              const SizedBox(height: 28),
              FilledButton(
                onPressed: () => onLogout(),
                child: Text(l10n.logout),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
