import 'dart:convert';
import 'package:flutter/material.dart';
import '../l10n/l10n.dart';
import '../theme/app_colors.dart';
import '../services/api_client.dart';
import '../services/auth_actions.dart';
import '../widgets/face_id_verify_dialog.dart';
import '../widgets/premium_scaffold.dart';
import '../widgets/premium_card.dart';
import '../widgets/staff_avatar.dart';

class StaffOnboardingScreen extends StatefulWidget {
  final VoidCallback onComplete;

  const StaffOnboardingScreen({super.key, required this.onComplete});

  @override
  State<StaffOnboardingScreen> createState() => _StaffOnboardingScreenState();
}

class _StaffOnboardingScreenState extends State<StaffOnboardingScreen> {
  bool _loading = false;
  bool _statusLoaded = false;
  bool _needsReLogin = false;
  String? _error;

  final _firstName = TextEditingController();
  final _lastName = TextEditingController();
  final _middleName = TextEditingController();
  final _phone = TextEditingController(text: '+998');
  final _passportSeries = TextEditingController();
  final _passportNumber = TextEditingController();
  String? _photoBase64;

  @override
  void initState() {
    super.initState();
    _loadStatus();
  }

  Future<void> _loadStatus() async {
    try {
      final res = await ApiClient.get('/app/onboarding/status');
      if (!mounted) return;
      if (res.statusCode == 200) {
        final d = jsonDecode(res.body) as Map<String, dynamic>;
        setState(() {
          _statusLoaded = true;
          _needsReLogin = false;
          final rf = d['requiredFields'] as Map<String, dynamic>?;
          if (rf != null) {
            _firstName.text = rf['firstName']?.toString() ?? '';
            _lastName.text = rf['lastName']?.toString() ?? '';
            _middleName.text = rf['middleName']?.toString() ?? '';
            if (rf['phone'] != null &&
                !rf['phone'].toString().startsWith('+99890')) {
              _phone.text = rf['phone'].toString();
            }
            _passportSeries.text = rf['passportSeries']?.toString() ?? '';
            _passportNumber.text = rf['passportNumber']?.toString() ?? '';
          }
          _photoBase64 = d['profilePhotoBase64'] as String?;
        });
      } else if (res.statusCode == 401) {
        setState(() {
          _statusLoaded = true;
          _needsReLogin = true;
          _error = context.l10n.onboardingSessionExpired;
        });
      } else if (res.statusCode == 403) {
        setState(() {
          _statusLoaded = true;
          _needsReLogin = false;
          _error = context.l10n.onboardingNoPermission;
        });
      } else {
        setState(() {
          _statusLoaded = true;
          _needsReLogin = false;
          _error = context.l10n.onboardingServerError(
            res.statusCode,
            ApiClient.connectionHint,
          );
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _statusLoaded = true;
        _needsReLogin = true;
        _error = context.l10n.onboardingConnectionFailed(
          ApiClient.connectionHint,
          e.toString().replaceFirst('Exception: ', ''),
        );
      });
    }
  }

  Future<void> _captureFace() async {
    final l10n = context.l10n;
    final photo = await showFaceIdVerifyDialog(
      context: context,
      checkLabel: l10n.onboardingFaceCheck,
      requireDeviceUnlock: false,
      confirmLabel: l10n.onboardingFaceSave,
    );
    if (photo != null && mounted) {
      setState(() => _photoBase64 = photo);
    }
  }

  Future<void> _submitProfile() async {
    if (!_statusLoaded) {
      setState(() => _error = context.l10n.onboardingLoadingData);
      return;
    }
    final l10n = context.l10n;
    if (_photoBase64 == null || _photoBase64!.trim().isEmpty) {
      setState(() => _error = l10n.onboardingFaceRequired);
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ApiClient.post('/app/onboarding/profile', {
        'firstName': _firstName.text.trim(),
        'lastName': _lastName.text.trim(),
        'middleName': _middleName.text.trim(),
        'phone': _phone.text.trim(),
        'passportSeries': _passportSeries.text.trim(),
        'passportNumber': _passportNumber.text.trim(),
        'profilePhotoBase64': _photoBase64,
      });
      if (res.statusCode != 200 && res.statusCode != 201) {
        final body = jsonDecode(res.body);
        throw Exception(body['message']?.toString() ?? l10n.error);
      }
      widget.onComplete();
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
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

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final hasFace = _photoBase64 != null && _photoBase64!.isNotEmpty;

    return PremiumScaffold(
      title: l10n.onboardingTitle,
      subtitle: l10n.onboardingSubtitle,
      body: ListView(
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
        children: [
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  PremiumAlert(message: _error!),
                  if (_needsReLogin) ...[
                    const SizedBox(height: 10),
                    OutlinedButton.icon(
                      onPressed: () => AuthActions.logout(),
                      icon: const Icon(Icons.logout_rounded),
                      label: Text(l10n.onboardingReLogin),
                    ),
                  ],
                ],
              ),
            ),
          Center(
            child: Column(
              children: [
                StaffAvatar(
                  photoBase64: _photoBase64,
                  name: _firstName.text.isNotEmpty ? _firstName.text : 'H',
                  size: 96,
                  radius: 48,
                  showEditBadge: true,
                  onTap: _captureFace,
                ),
                const SizedBox(height: 12),
                Text(
                  hasFace ? l10n.onboardingFaceReady : l10n.onboardingFaceHint,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: hasFace ? AppColors.success : AppColors.textMuted,
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    FilledButton.icon(
                      onPressed: _loading ? null : _captureFace,
                      icon: const Icon(Icons.face_retouching_natural_rounded),
                      label: Text(
                        hasFace
                            ? l10n.onboardingRetakeFace
                            : l10n.onboardingCaptureFace,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          SectionTitle(title: l10n.onboardingPersonalInfo),
          TextField(
            controller: _firstName,
            decoration: InputDecoration(
              labelText: l10n.onboardingFirstName,
              prefixIcon: const Icon(Icons.person_outline_rounded),
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _lastName,
            decoration: InputDecoration(
              labelText: l10n.onboardingLastName,
              prefixIcon: const Icon(Icons.person_outline_rounded),
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _middleName,
            decoration: InputDecoration(
              labelText: l10n.onboardingMiddleName,
              prefixIcon: const Icon(Icons.person_outline_rounded),
            ),
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _phone,
            decoration: InputDecoration(
              labelText: l10n.onboardingPhone,
              prefixIcon: const Icon(Icons.phone_iphone_rounded),
            ),
            keyboardType: TextInputType.phone,
          ),
          const SizedBox(height: 24),
          SectionTitle(title: l10n.onboardingPassportInfo),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _passportSeries,
                  decoration: InputDecoration(
                    labelText: l10n.onboardingPassportSeries,
                    hintText: 'AA',
                  ),
                  textCapitalization: TextCapitalization.characters,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                flex: 2,
                child: TextField(
                  controller: _passportNumber,
                  decoration: InputDecoration(
                    labelText: l10n.onboardingPassportNumber,
                    hintText: '1234567',
                  ),
                  keyboardType: TextInputType.number,
                ),
              ),
            ],
          ),
          const SizedBox(height: 32),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: _loading || !_statusLoaded ? null : _submitProfile,
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.success,
                foregroundColor: AppColors.onColor(AppColors.success),
              ),
              child: Text(
                _loading ? l10n.onboardingSubmitting : l10n.onboardingSubmit,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
