import 'dart:convert';
import '../../constants/app_brand.dart';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../l10n/l10n.dart';
import '../../services/api_client.dart';
import '../../services/app_preferences.dart';
import '../../services/app_update_service.dart';
import '../../services/biometric_service.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_spacing.dart';
import '../../widgets/face_id_verify_dialog.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/premium_scaffold.dart';
import '../../widgets/soft_action_icons.dart';
import '../../widgets/typed_input_formatters.dart';
import '../../widgets/staff_avatar.dart';
import 'staff_notifications_inbox_screen.dart';

class StaffProfilePersonalScreen extends StatefulWidget {
  const StaffProfilePersonalScreen({super.key});

  @override
  State<StaffProfilePersonalScreen> createState() =>
      _StaffProfilePersonalScreenState();
}

class _StaffProfilePersonalScreenState
    extends State<StaffProfilePersonalScreen> {
  Map<String, dynamic>? _user;
  Map<String, dynamic>? _onboarding;
  bool _loading = true;
  bool _saving = false;
  bool _photoSaving = false;
  String? _error;
  bool _canEdit = false;
  String? _photoBase64;

  final _firstName = TextEditingController();
  final _lastName = TextEditingController();
  final _middleName = TextEditingController();
  final _phone = TextEditingController(text: '+998');
  final _passportSeries = TextEditingController();
  final _passportNumber = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _firstName.dispose();
    _lastName.dispose();
    _middleName.dispose();
    _phone.dispose();
    _passportSeries.dispose();
    _passportNumber.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    final user = await ApiClient.refreshUser();
    Map<String, dynamic>? onboarding;
    if (RoleAccess.isStaff(user?['role'] as String?)) {
      final res = await ApiClient.get('/app/onboarding/status');
      if (res.statusCode == 200) {
        onboarding = jsonDecode(res.body) as Map<String, dynamic>;
      }
    }
    if (!mounted) return;

    final canEdit =
        user?['onboardingStatus'] == 'APPROVED' &&
        RoleAccess.isStaff(user?['role'] as String?);

    _fillFields(user, onboarding);
    setState(() {
      _user = user;
      _onboarding = onboarding;
      _canEdit = canEdit;
      _photoBase64 =
          user?['profilePhotoBase64'] as String? ??
          onboarding?['profilePhotoBase64'] as String?;
      _loading = false;
    });
  }

  void _fillFields(
    Map<String, dynamic>? user,
    Map<String, dynamic>? onboarding,
  ) {
    final rf = onboarding?['requiredFields'] as Map<String, dynamic>?;
    _firstName.text =
        user?['firstName'] as String? ?? rf?['firstName']?.toString() ?? '';
    _lastName.text =
        user?['lastName'] as String? ?? rf?['lastName']?.toString() ?? '';
    _middleName.text =
        user?['middleName'] as String? ?? rf?['middleName']?.toString() ?? '';
    _phone.text = formatUzPhone(
      user?['phone'] as String? ?? rf?['phone']?.toString() ?? '',
    );
    _passportSeries.text =
        user?['passportSeries'] as String? ??
        rf?['passportSeries']?.toString() ??
        '';
    _passportNumber.text =
        user?['passportNumber'] as String? ??
        rf?['passportNumber']?.toString() ??
        '';
  }

  Future<void> _savePhoto(String? photoBase64) async {
    final l10n = context.l10n;
    setState(() {
      _photoSaving = true;
      _error = null;
    });
    try {
      final res = await ApiClient.patch('/app/onboarding/profile-photo', {
        'profilePhotoBase64': photoBase64,
      });
      if (res.statusCode != 200 && res.statusCode != 201) {
        final body = jsonDecode(res.body);
        throw Exception(
          body['message']?.toString() ?? l10n.profilePhotoSaveFailed,
        );
      }
      await ApiClient.refreshUser();
      if (!mounted) return;
      setState(() => _photoBase64 = photoBase64);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            photoBase64 == null
                ? l10n.profilePhotoRemoved
                : l10n.onboardingFaceReady,
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _photoSaving = false);
    }
  }

  Future<void> _pickPhoto() async {
    if (!_canEdit || _photoSaving) return;
    final l10n = context.l10n;
    final action = await showModalBottomSheet<String>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.face_retouching_natural_rounded),
              title: Text(l10n.profilePickFaceAttendance),
              onTap: () => Navigator.pop(ctx, 'face'),
            ),
            if (_photoBase64 != null)
              ListTile(
                leading: const Icon(
                  Icons.delete_outline,
                  color: SoftActionColors.delete,
                ),
                title: Text(
                  l10n.profileRemovePhoto,
                  style: const TextStyle(color: SoftActionColors.delete),
                ),
                onTap: () => Navigator.pop(ctx, 'remove'),
              ),
          ],
        ),
      ),
    );
    if (action == null || !mounted) return;
    if (action == 'remove') {
      await _savePhoto(null);
      return;
    }
    if (action == 'face') {
      final photo = await showFaceIdVerifyDialog(
        context: context,
        checkLabel: context.l10n.onboardingFaceCheck,
      );
      if (photo != null) await _savePhoto(photo);
      return;
    }
  }

  Future<void> _save() async {
    final l10n = context.l10n;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final res = await ApiClient.patch('/app/onboarding/profile', {
        'firstName': _firstName.text.trim(),
        'lastName': _lastName.text.trim(),
        'middleName': _middleName.text.trim(),
        'phone': phonePayload(_phone.text),
        'passportSeries': _passportSeries.text.trim(),
        'passportNumber': _passportNumber.text.trim(),
      });
      if (res.statusCode != 200 && res.statusCode != 201) {
        final body = jsonDecode(res.body);
        throw Exception(
          body['message']?.toString() ?? l10n.fleetSaveFailed,
        );
      }
      await ApiClient.refreshUser();
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l10n.profileDataSaved)));
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _enrollBiometric(String type) async {
    final l10n = context.l10n;
    try {
      if (type == 'FACE_ID') {
        final photo = await showFaceIdVerifyDialog(
          context: context,
          checkLabel: l10n.onboardingFaceCheck,
        );
        if (photo == null) return;
        await _savePhoto(photo);
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(l10n.profileFaceSavedUnlock)),
        );
        _load();
        return;
      }

      final ok = await BiometricService.authenticate(
        reason: l10n.profileFingerprintEnrollReason,
      );
      if (!ok) return;
      final res = await ApiClient.post('/app/onboarding/enroll-biometric', {
        'type': type,
      });
      if (res.statusCode != 200 && res.statusCode != 201) {
        final body = jsonDecode(res.body);
        throw Exception(body['message']?.toString() ?? l10n.error);
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.profileFingerprintLinked)),
      );
      _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(BiometricService.friendlyError(e))),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.personalInfo,
      subtitle: _canEdit ? l10n.profileEditSubtitle : l10n.profileViewSubtitle,
      body: _loading
          ? Center(child: CircularProgressIndicator(color: AppColors.accent))
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
              children: [
                if (_error != null) ...[
                  PremiumAlert(message: _error!),
                  const SizedBox(height: 12),
                ],
                Center(
                  child: Column(
                    children: [
                      StaffAvatar(
                        photoBase64: _photoBase64,
                        name: _firstName.text.isNotEmpty
                            ? _firstName.text
                            : (_user?['firstName'] as String? ?? 'H'),
                        size: 96,
                        radius: 24,
                        showEditBadge: _canEdit,
                        onTap: _canEdit ? _pickPhoto : null,
                      ),
                      SizedBox(height: 8),
                      Text(
                        _canEdit
                            ? l10n.profilePhotoChangeHint
                            : l10n.profilePhotoLabel,
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.textMuted,
                        ),
                      ),
                      if (_photoSaving)
                        Padding(
                          padding: EdgeInsets.only(top: 8),
                          child: SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: AppColors.accent,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                PremiumCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _readRow(l10n.profileLogin, _user?['login'] as String? ?? '—'),
                      _readRow(
                        l10n.profileRoleLabel,
                        RoleAccess.roleLabel(_user?['role'] as String?),
                      ),
                      if (_user?['email'] != null)
                        _readRow('Email', _user!['email'] as String),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                PremiumCard(
                  child: Column(
                    children: [
                      _field(l10n.profileFieldFirstName, _firstName, enabled: _canEdit),
                      _field(l10n.profileFieldLastName, _lastName, enabled: _canEdit),
                      _field(l10n.profileFieldMiddleName, _middleName, enabled: _canEdit),
                      _field(
                        l10n.profileFieldPhone,
                        _phone,
                        enabled: _canEdit,
                        keyboard: TextInputType.phone,
                        formatters: [UzPhoneFormatter()],
                      ),
                      _field(
                        l10n.profileFieldPassportSeries,
                        _passportSeries,
                        enabled: _canEdit,
                      ),
                      _field(
                        l10n.profileFieldPassportNumber,
                        _passportNumber,
                        enabled: _canEdit,
                      ),
                    ],
                  ),
                ),
                if (!_canEdit)
                  Padding(
                    padding: EdgeInsets.only(top: 8),
                    child: Text(
                      l10n.profileEditApprovedOnly,
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ),
                if (_canEdit) ...[
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _saving ? null : _save,
                    style: FilledButton.styleFrom(
                      minimumSize: const Size.fromHeight(AppSpacing.controlHeight),
                      backgroundColor: AppColors.accent,
                    ),
                    child: Text(_saving ? l10n.fleetSaving : l10n.save),
                  ),
                ],
                if (_onboarding != null) ...[
                  const SizedBox(height: 20),
                  Text(
                    l10n.profileSecuritySection,
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                  ),
                  const SizedBox(height: 8),
                  PremiumCard(
                    child: Column(
                      children: [
                        _bioRow(
                          l10n,
                          l10n.profileFaceAttendance,
                          _onboarding!['faceIdEnrolled'] == true,
                          _onboarding!['faceIdEnrolled'] != true,
                          () => _enrollBiometric('FACE_ID'),
                        ),
                        Divider(height: 1, color: AppColors.border),
                        _bioRow(
                          l10n,
                          l10n.profileFingerprint,
                          _onboarding!['fingerprintEnrolled'] == true,
                          (_onboarding!['authAllowFingerprint'] == true) &&
                              _onboarding!['fingerprintEnrolled'] != true,
                          () => _enrollBiometric('FINGERPRINT'),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
    );
  }

  Widget _readRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          SizedBox(
            width: 72,
            child: Text(
              label,
              style: TextStyle(color: AppColors.textMuted, fontSize: 13),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
            ),
          ),
        ],
      ),
    );
  }

  Widget _field(
    String label,
    TextEditingController ctrl, {
    bool enabled = true,
    TextInputType? keyboard,
    List<TextInputFormatter>? formatters,
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextField(
        controller: ctrl,
        enabled: enabled,
        keyboardType: keyboard,
        inputFormatters: formatters,
        decoration: InputDecoration(
          labelText: label,
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
          filled: !enabled,
          fillColor: enabled ? null : AppColors.bg,
        ),
      ),
    );
  }

  Widget _bioRow(
    AppLocalizations l10n,
    String label,
    bool enrolled,
    bool canEnroll,
    VoidCallback onEnroll,
  ) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                Text(
                  enrolled ? l10n.profileEnrolled : l10n.profileNotEnrolled,
                  style: TextStyle(
                    fontSize: 12,
                    color: enrolled ? AppColors.success : AppColors.textMuted,
                  ),
                ),
              ],
            ),
          ),
          if (canEnroll)
            TextButton(onPressed: onEnroll, child: Text(l10n.profileConnectAction))
          else if (enrolled)
            Icon(
              Icons.check_circle_rounded,
              color: AppColors.success,
              size: 22,
            ),
        ],
      ),
    );
  }
}

class StaffProfileNotificationsScreen extends StatelessWidget {
  const StaffProfileNotificationsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return const StaffNotificationsInboxScreen();
  }
}

class StaffProfileLanguageScreen extends StatefulWidget {
  final ValueChanged<AppLanguage>? onChanged;

  const StaffProfileLanguageScreen({super.key, this.onChanged});

  @override
  State<StaffProfileLanguageScreen> createState() =>
      _StaffProfileLanguageScreenState();
}

class _StaffProfileLanguageScreenState
    extends State<StaffProfileLanguageScreen> {
  AppLanguage _selected = AppLanguage.uz;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final lang = await AppPreferences.getLanguage();
    if (!mounted) return;
    setState(() {
      _selected = lang;
      _loading = false;
    });
  }

  Future<void> _pick(AppLanguage lang) async {
    await AppPreferences.setLanguage(lang);
    setState(() => _selected = lang);
    widget.onChanged?.call(lang);
    if (!mounted) return;
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text('${context.l10n.language}: ${lang.label}')));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.language,
      subtitle: l10n.language,
      body: _loading
          ? Center(child: CircularProgressIndicator(color: AppColors.accent))
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
              children: [
                PremiumCard(
                  padding: EdgeInsets.zero,
                  child: Column(
                    children: [
                      for (var i = 0; i < AppLanguage.values.length; i++) ...[
                        if (i > 0)
                          Divider(
                            height: 1,
                            indent: 16,
                            color: AppColors.border,
                          ),
                        ListTile(
                          title: Text(
                            AppLanguage.values[i].label,
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                          trailing: _selected == AppLanguage.values[i]
                              ? Icon(
                                  Icons.check_circle_rounded,
                                  color: AppColors.accent,
                                )
                              : Icon(
                                  Icons.circle_outlined,
                                  color: AppColors.textLight,
                                  size: 20,
                                ),
                          onTap: () => _pick(AppLanguage.values[i]),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
    );
  }
}

class StaffProfileThemeScreen extends StatefulWidget {
  final ValueChanged<AppThemeMode>? onChanged;

  const StaffProfileThemeScreen({super.key, this.onChanged});

  @override
  State<StaffProfileThemeScreen> createState() =>
      _StaffProfileThemeScreenState();
}

class _StaffProfileThemeScreenState extends State<StaffProfileThemeScreen> {
  AppThemeMode _selected = AppThemeMode.system;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final mode = await AppPreferences.getThemeMode();
    if (!mounted) return;
    setState(() {
      _selected = mode;
      _loading = false;
    });
  }

  Future<void> _pick(AppThemeMode mode) async {
    await AppPreferences.setThemeMode(mode);
    if (!mounted) return;
    setState(() => _selected = mode);
    widget.onChanged?.call(mode);
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text('${context.l10n.theme}: ${mode.label(context.l10n)}')));
  }

  IconData _iconFor(AppThemeMode mode) {
    switch (mode) {
      case AppThemeMode.light:
        return Icons.light_mode_rounded;
      case AppThemeMode.dark:
        return Icons.dark_mode_rounded;
      case AppThemeMode.system:
        return Icons.brightness_auto_rounded;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.theme,
      subtitle: l10n.theme,
      body: _loading
          ? Center(child: CircularProgressIndicator(color: AppColors.accent))
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
              children: [
                PremiumCard(
                  padding: EdgeInsets.zero,
                  child: Column(
                    children: [
                      for (var i = 0; i < AppThemeMode.values.length; i++) ...[
                        if (i > 0)
                          Divider(
                            height: 1,
                            indent: 16,
                            color: AppColors.border,
                          ),
                        ListTile(
                          leading: Icon(
                            _iconFor(AppThemeMode.values[i]),
                            color: AppColors.accent,
                          ),
                          title: Text(
                            AppThemeMode.values[i].label(l10n),
                            style: TextStyle(
                              fontWeight: FontWeight.w600,
                              color: AppColors.text,
                            ),
                          ),
                          subtitle: Text(
                            l10n.themeDescription(AppThemeMode.values[i]),
                            style: TextStyle(
                              fontSize: 12,
                              color: AppColors.textMuted,
                            ),
                          ),
                          trailing: _selected == AppThemeMode.values[i]
                              ? Icon(
                                  Icons.check_circle_rounded,
                                  color: AppColors.accent,
                                )
                              : Icon(
                                  Icons.circle_outlined,
                                  color: AppColors.textLight,
                                  size: 20,
                                ),
                          onTap: () => _pick(AppThemeMode.values[i]),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
    );
  }
}

class StaffProfileHelpScreen extends StatefulWidget {
  const StaffProfileHelpScreen({super.key});

  @override
  State<StaffProfileHelpScreen> createState() => _StaffProfileHelpScreenState();
}

class _StaffProfileHelpScreenState extends State<StaffProfileHelpScreen> {
  AppVersionInfo? _version;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _loadVersion();
  }

  Future<void> _loadVersion() async {
    final v = await AppUpdateService.check();
    if (mounted) setState(() => _version = v);
  }

  Future<void> _openStore() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final ok = await AppUpdateService.openStore(_version);
      if (!ok && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(context.l10n.appUpdateFailed)),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  List<(String, String)> _faq(AppLocalizations l10n) => [
        (l10n.helpFaq1Title, l10n.helpFaq1Body),
        (l10n.helpFaq2Title, l10n.helpFaq2Body),
        (l10n.helpFaq3Title, l10n.helpFaq3Body),
      ];

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final versionLabel = _version == null
        ? '…'
        : '${_version!.version} (${_version!.build})';
    return PremiumScaffold(
      title: l10n.help,
      subtitle: l10n.helpFaqSubtitle,
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          for (final item in _faq(l10n))
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: PremiumCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      item.$1,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 14,
                      ),
                    ),
                    SizedBox(height: 6),
                    Text(
                      item.$2,
                      style: TextStyle(
                        fontSize: 13,
                        color: AppColors.textMuted,
                        height: 1.45,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          PremiumCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.helpSupport,
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                ),
                SizedBox(height: 8),
                _contactRow(Icons.phone_rounded, '+998 71 000 00 00'),
                const SizedBox(height: 6),
                _contactRow(Icons.email_outlined, AppBrand.supportEmail),
                const SizedBox(height: 12),
                Text(
                  l10n.helpAppVersion(versionLabel),
                  style: TextStyle(
                    fontSize: 12,
                    color: AppColors.textMuted.withValues(alpha: 0.9),
                  ),
                ),
                if (_version?.updateAvailable == true) ...[
                  const SizedBox(height: 4),
                  Text(
                    l10n.appUpdateAvailable(
                      '${_version!.latestVersion} (${_version!.latestBuild})',
                    ),
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: AppColors.success,
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                    onPressed: _busy ? null : _openStore,
                    icon: _busy
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Icon(Icons.system_update_rounded, size: 18),
                    label: Text(
                      _version?.updateAvailable == true
                          ? l10n.appUpdateOpenStore
                          : l10n.appUpdate,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _contactRow(IconData icon, String text) {
    return Row(
      children: [
        Icon(icon, size: 18, color: AppColors.accent),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500),
          ),
        ),
      ],
    );
  }
}
