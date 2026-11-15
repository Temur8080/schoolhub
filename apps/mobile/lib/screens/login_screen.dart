import 'dart:convert';
import 'package:flutter/material.dart';
import '../l10n/l10n.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../constants/app_brand.dart';
import '../services/api_client.dart';
import '../services/app_preferences.dart';
import '../services/location_service.dart';
import '../widgets/brand_logo.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';

class LoginScreen extends StatefulWidget {
  final VoidCallback onLogin;
  final ValueChanged<AppLanguage>? onLanguageChanged;
  final ValueChanged<AppThemeMode>? onThemeChanged;
  final String? initialError;

  const LoginScreen({
    super.key,
    required this.onLogin,
    this.onLanguageChanged,
    this.onThemeChanged,
    this.initialError,
  });

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _loginController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _loading = false;
  String? _error;
  bool _mockGps = false;
  bool _obscure = true;
  bool? _apiReachable;
  AppLanguage _language = AppLanguage.uz;
  AppThemeMode _themeMode = AppThemeMode.system;

  @override
  void initState() {
    super.initState();
    _error = widget.initialError;
    _checkApi();
    _loadPrefs();
    // Fake GPS tekshiruvi login bosilganda — ochilishni sekinlashtirmaydi.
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

  Future<void> _cycleLanguage() async {
    final next =
        AppLanguage.values[(_language.index + 1) % AppLanguage.values.length];
    await AppPreferences.setLanguage(next);
    if (!mounted) return;
    setState(() => _language = next);
    widget.onLanguageChanged?.call(next);
  }

  Future<void> _cycleTheme() async {
    final next = AppThemeMode
        .values[(_themeMode.index + 1) % AppThemeMode.values.length];
    await AppPreferences.setThemeMode(next);
    if (!mounted) return;
    setState(() => _themeMode = next);
    widget.onThemeChanged?.call(next);
  }

  Future<void> _checkApi() async {
    final ok = await ApiClient.ping();
    if (mounted) setState(() => _apiReachable = ok);
  }

  Future<void> _scanMockGps() async {
    final mocked = await LocationService.isMockLocationActive();
    if (mounted) setState(() => _mockGps = mocked);
  }

  void _showForgotPassword() {
    final l10n = context.l10n;
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.forgotPasswordTitle),
        content: Text(l10n.forgotPasswordBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text(l10n.understood),
          ),
        ],
      ),
    );
  }

  Future<void> _finishLogin(Map<String, dynamic> result) async {
    await ApiClient.setToken(
      result['accessToken'] as String,
      result['user'] as Map<String, dynamic>,
    );
    final meRes = await ApiClient.get('/app/me');
    if (meRes.statusCode == 200) {
      final me = jsonDecode(meRes.body) as Map<String, dynamic>;
      final profile = me['studentProfile'] as Map<String, dynamic>?;
      final user = Map<String, dynamic>.from(
        result['user'] as Map<String, dynamic>,
      );
      user['onboardingStatus'] =
          me['onboardingStatus'] ?? user['onboardingStatus'];
      user['isActive'] = me['isActive'] ?? user['isActive'];
      user['permissions'] = me['permissions'] ?? user['permissions'];
      user['branchId'] = me['branchId'] ?? user['branchId'];
      user['organizationName'] =
          me['organizationName'] ?? user['organizationName'];
      user['position'] = me['position'] ?? user['position'];
      if (profile != null) user['studentId'] = profile['id'];
      await ApiClient.setToken(result['accessToken'] as String, user);
    }
    widget.onLogin();
  }

  Future<void> _submitPassword() async {
    await _scanMockGps();
    if (!mounted) return;
    if (_mockGps) {
      setState(() => _error = MockLocationException().toString());
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final result = await ApiClient.login(
        _loginController.text.trim(),
        _passwordController.text,
      );
      await _finishLogin(result);
    } catch (e) {
      setState(() =>
          _error = ApiClient.displayAuthError(
            e.toString().replaceFirst('Exception: ', ''),
          ));
      _checkApi();
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _loginController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      backgroundColor: AppColors.bg,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 24, 24, 20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 400),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      const Spacer(),
                      IconButton(
                        tooltip: _language.label,
                        onPressed: _cycleLanguage,
                        icon: Icon(
                          Icons.language_rounded,
                          color: AppColors.textMuted,
                        ),
                      ),
                      IconButton(
                        tooltip: _themeMode.label(l10n),
                        onPressed: _cycleTheme,
                        icon: Icon(switch (_themeMode) {
                          AppThemeMode.light => Icons.light_mode_rounded,
                          AppThemeMode.dark => Icons.dark_mode_rounded,
                          AppThemeMode.system => Icons.brightness_auto_rounded,
                        }, color: AppColors.textMuted),
                      ),
                    ],
                  ),
                  const Center(child: BrandLogo(size: 64, showShadow: false)),
                  const SizedBox(height: 16),
                  Text(
                    AppBrand.name,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 28,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                      letterSpacing: -0.7,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    l10n.brandTagline,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: AppColors.textMuted,
                      fontSize: 14,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                  const SizedBox(height: 28),
                  PremiumCard(
                    padding: const EdgeInsets.all(22),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          l10n.loginTitle,
                          style: TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w800,
                            color: AppColors.text,
                            letterSpacing: -0.3,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          l10n.fillLoginPassword,
                          style: TextStyle(
                            fontSize: 13,
                            color: AppColors.textMuted,
                          ),
                        ),
                        const SizedBox(height: 18),
                        if (_apiReachable == false) ...[
                          PremiumAlert(message: l10n.apiOffline),
                          const SizedBox(height: 12),
                        ],
                        if (_mockGps) ...[
                          PremiumAlert(message: l10n.mockGpsWarning),
                          const SizedBox(height: 12),
                        ],
                        if (_error != null) ...[
                          PremiumAlert(message: _error!),
                          const SizedBox(height: 12),
                        ],
                        TextField(
                          controller: _loginController,
                          decoration: InputDecoration(
                            labelText: l10n.loginHint,
                            prefixIcon: const Icon(
                              Icons.person_outline_rounded,
                            ),
                          ),
                          textInputAction: TextInputAction.next,
                          autocorrect: false,
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _passwordController,
                          obscureText: _obscure,
                          decoration: InputDecoration(
                            labelText: l10n.password,
                            prefixIcon: const Icon(Icons.lock_outline_rounded),
                            suffixIcon: IconButton(
                              icon: Icon(
                                // Yashirin holatda «ko‘rsatish» belgisi (web bilan bir xil)
                                _obscure
                                    ? Icons.visibility_rounded
                                    : Icons.visibility_off_rounded,
                              ),
                              onPressed: () =>
                                  setState(() => _obscure = !_obscure),
                            ),
                          ),
                          onSubmitted: (_) => _submitPassword(),
                        ),
                        const SizedBox(height: 18),
                        FilledButton(
                          onPressed: _loading || _mockGps
                              ? null
                              : _submitPassword,
                          child: _loading
                              ? const SizedBox(
                                  width: 22,
                                  height: 22,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2.4,
                                    color: Colors.white,
                                  ),
                                )
                              : Text(l10n.signIn),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  TextButton(
                    onPressed: _showForgotPassword,
                    child: Text(l10n.forgotPassword),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    AppBrand.domain,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: AppColors.textLight,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
