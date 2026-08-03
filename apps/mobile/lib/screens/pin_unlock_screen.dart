import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:local_auth/local_auth.dart';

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
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final ok = await BiometricService.authenticate(
        reason: 'Ilovaga kirishni tasdiqlang',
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
      _error = 'Noto\'g\'ri PIN-kod';
      _pin = '';
    });
  }

  Future<void> _forgotPin() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('PIN-kodni tiklash'),
        content: const Text(
          'PIN-kodni tiklash uchun tizimdan chiqib, login va parol bilan '
          'qayta kirishingiz kerak.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Bekor'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Chiqish'),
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
    return Scaffold(
      backgroundColor: AppColors.bg,
      body: SafeArea(
        child: Column(
          children: [
            const Spacer(flex: 2),
            const BrandLogo(size: 88, showShadow: true),
            const SizedBox(height: 20),
            Text(
              'PIN-kodni kiriting',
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
                'PIN-kod yodingizdan chiqdimi?',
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
