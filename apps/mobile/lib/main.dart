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
import 'services/role_access.dart';
import 'services/staff_location_service.dart';
import 'services/student_lesson_reminder_service.dart';
import 'screens/login_screen.dart';
import 'screens/pin_setup_screen.dart';
import 'screens/pin_unlock_screen.dart';
import 'screens/student_home_screen.dart';
import 'screens/staff_shell_screen.dart';
import 'screens/staff_onboarding_screen.dart';
import 'screens/pending_approval_screen.dart';
import 'screens/staff_gps_required_screen.dart';
import 'widgets/loading_view.dart';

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
  runApp(const AvtomaktabApp());
}

class AvtomaktabApp extends StatefulWidget {
  const AvtomaktabApp({super.key});

  @override
  State<AvtomaktabApp> createState() => _AvtomaktabAppState();
}

class _AvtomaktabAppState extends State<AvtomaktabApp> {
  bool _booting = true;
  bool _loggedIn = false;
  bool _pinUnlocked = false;
  bool _hasPin = false;
  String _role = '';
  String _onboardingStatus = 'APPROVED';
  bool _staffGpsReady = false;
  bool _staffGpsChecking = false;
  String? _loginNotice;
  Locale? _locale;
  ThemeMode _themeMode = ThemeMode.system;

  @override
  void initState() {
    super.initState();
    AuthActions.onLogout = _logout;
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
        _staffGpsReady = false;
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
      _staffGpsReady = false;
      _staffGpsChecking =
          RoleAccess.requiresMandatoryBgGps(role) && onboarding == 'APPROVED';
    });
    if (RoleAccess.requiresMandatoryBgGps(role) && onboarding == 'APPROVED') {
      unawaited(_ensureStaffGpsGate());
    } else {
      unawaited(StaffLocationService.stop());
    }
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
      _staffGpsReady = false;
      _staffGpsChecking =
          RoleAccess.requiresMandatoryBgGps(role) && onboarding == 'APPROVED';
    });
    if (RoleAccess.requiresMandatoryBgGps(role) && onboarding == 'APPROVED') {
      unawaited(_ensureStaffGpsGate());
    } else {
      unawaited(StaffLocationService.stop());
    }
  }

  void _onPinReady() {
    setState(() {
      _hasPin = true;
      _pinUnlocked = true;
    });
  }

  void _onPinUnlocked() {
    setState(() => _pinUnlocked = true);
  }

  Future<void> _ensureStaffGpsGate() async {
    if (!mounted) return;
    setState(() => _staffGpsChecking = true);
    StaffGpsReadyStatus status;
    try {
      status = await StaffLocationService.requireAndStart()
          .timeout(const Duration(seconds: 12), onTimeout: () {
        return StaffGpsReadyStatus.failed;
      });
    } catch (_) {
      status = StaffGpsReadyStatus.failed;
    }
    if (!mounted) return;
    setState(() {
      _staffGpsReady = status.isReady;
      _staffGpsChecking = false;
    });
  }

  Future<void> _logout() async {
    setState(() {
      _loggedIn = false;
      _pinUnlocked = false;
      _hasPin = false;
      _role = '';
      _onboardingStatus = 'APPROVED';
      _staffGpsReady = false;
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
          setState(() {
            _onboardingStatus = 'APPROVED';
            _staffGpsReady = false;
            _staffGpsChecking = RoleAccess.requiresMandatoryBgGps(_role);
          });
          if (RoleAccess.requiresMandatoryBgGps(_role)) {
            unawaited(_ensureStaffGpsGate());
          }
        },
      );
    }
    if (RoleAccess.requiresMandatoryBgGps(_role) && !_staffGpsReady) {
      if (_staffGpsChecking) {
        return const SplashView();
      }
      return StaffGpsRequiredScreen(
        onReady: () => setState(() => _staffGpsReady = true),
      );
    }
    return StaffShellScreen(
      role: _role,
      onLanguageChanged: _onLanguageChanged,
      onThemeChanged: _onThemeChanged,
      onGpsLost: RoleAccess.requiresMandatoryBgGps(_role)
          ? () => setState(() => _staffGpsReady = false)
          : null,
    );
  }

  Widget _homeForRole() {
    if (_role == 'STUDENT') {
      return StudentHomeScreen(
        onLanguageChanged: _onLanguageChanged,
        onThemeChanged: _onThemeChanged,
      );
    }
    if (RoleAccess.isStaff(_role)) return _staffFlow();
    return StaffShellScreen(
      role: _role,
      onLanguageChanged: _onLanguageChanged,
      onThemeChanged: _onThemeChanged,
    );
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
            systemNavigationBarColor: scheme.bg,
            systemNavigationBarDividerColor: scheme.border,
            systemNavigationBarIconBrightness: isDark
                ? Brightness.light
                : Brightness.dark,
          ),
          child: child ?? const SizedBox.shrink(),
        );
      },
      home: _booting ? const SplashView() : _authHome(),
      routes: {
        '/login': (_) => LoginScreen(
          onLogin: _onLogin,
          onLanguageChanged: _onLanguageChanged,
          onThemeChanged: _onThemeChanged,
          initialError: _loginNotice,
        ),
      },
    );
  }
}
