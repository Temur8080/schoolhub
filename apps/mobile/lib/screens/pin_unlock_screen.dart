import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:local_auth/local_auth.dart';

import '../l10n/l10n.dart';
import '../services/auth_actions.dart';
import '../services/biometric_service.dart';
import '../services/pin_service.dart';
import '../theme/app_colors.dart';
import '../widgets/brand_logo.dart';
import 'pin_keypad.dart';

class PinUnlockScreen extends StatefulWidget {
  final VoidCallback onUnlocked;

  const PinUnlockScreen({super.key, required this.onUnlocked});

  @override
  State<PinUnlockScreen> createState() => _PinUnlockScreenState();
}

class _PinUnlockScreenState extends State<PinUnlockScreen> {
  String _pin = '';
  String? _error;
  bool _busy = false;
  bool _canBiometric = false;
  IconData _bioIcon = Icons.fingerprint_rounded;

  @override
  void initState() {
    super.initState();
    _prepareBiometric();
  }

  Future<void> _prepareBiometric() async {
    final readiness = await BiometricService.checkReadiness();
    if (!mounted) return;
    if (readiness != BiometricReadiness.ready) {
      setState(() => _canBiometric = false);
      return;
    }

    IconData icon = Icons.fingerprint_rounded;
    try {
      final types = await LocalAuthentication().getAvailableBiometrics();
      if (types.contains(BiometricType.face) &&
          !types.contains(BiometricType.fingerprint) &&
          !types.contains(BiometricType.strong)) {
        icon = Icons.face_rounded;
      }
    } catch (_) {}

    setState(() {
      _canBiometric = true;
      _bioIcon = icon;
    });
    await Future<void>.delayed(const Duration(milliseconds: 350));
    if (mounted) await _tryBiometric();
  }

  Future<void> _tryBiometric() async {
    if (_busy || !_canBiometric) return;
    final l10n = context.l10n;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final ok = await BiometricService.authenticate(
        reason: l10n.pinBiometricReason,
      );
      if (!mounted) return;
      if (ok) {
        widget.onUnlocked();
        return;
      }
    } catch (_) {
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _onDigit(String d) {
    if (_busy) return;
    if (_pin.length >= PinService.pinLength) return;
    HapticFeedback.selectionClick();
    setState(() {
      _error = null;
      _pin += d;
    });
    if (_pin.length == PinService.pinLength) {
      _verify();
    }
  }

  void _onBackspace() {
    if (_busy || _pin.isEmpty) return;
    setState(() {
      _error = null;
      _pin = _pin.substring(0, _pin.length - 1);
    });
  }

  Future<void> _verify() async {
    final l10n = context.l10n;
    setState(() => _busy = true);
    final ok = await PinService.verifyPin(_pin);
    if (!mounted) return;
    if (ok) {
      widget.onUnlocked();
      return;
    }
    HapticFeedback.heavyImpact();
    setState(() {
      _busy = false;
      _error = l10n.pinWrong;
      _pin = '';
    });
  }

  Future<void> _forgotPin() async {
    final l10n = context.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.pinResetTitle),
        content: Text(l10n.pinResetBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.logout),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await AuthActions.logout();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      backgroundColor: AppColors.bg,
      body: SafeArea(
        child: Column(
          children: [
            const Spacer(flex: 2),
            const BrandLogo(size: 88, showShadow: true),
            const SizedBox(height: 20),
            Text(
              l10n.pinEnterTitle,
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                color: AppColors.textMuted,
              ),
            ),
            const SizedBox(height: 22),
            PinDots(
              filled: _pin.length,
              length: PinService.pinLength,
              error: _error != null,
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(
                _error!,
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: AppColors.danger,
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
            const Spacer(flex: 1),
            PinKeypad(
              onDigit: _onDigit,
              onBackspace: _onBackspace,
              onBiometric: _canBiometric ? _tryBiometric : null,
              biometricIcon: _bioIcon,
              enabled: !_busy,
            ),
            TextButton(
              onPressed: _busy ? null : _forgotPin,
              child: Text(
                l10n.pinForgotPrompt,
                style: TextStyle(
                  color: AppColors.textMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            const Spacer(flex: 1),
          ],
        ),
      ),
    );
  }
}
