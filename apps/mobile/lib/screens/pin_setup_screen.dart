import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../services/pin_service.dart';
import '../theme/app_colors.dart';
import '../widgets/brand_logo.dart';
import 'pin_keypad.dart';

class PinSetupScreen extends StatefulWidget {
  final VoidCallback onComplete;

  const PinSetupScreen({super.key, required this.onComplete});

  @override
  State<PinSetupScreen> createState() => _PinSetupScreenState();
}

class _PinSetupScreenState extends State<PinSetupScreen> {
  String _first = '';
  String _confirm = '';
  bool _confirming = false;
  String? _error;
  bool _saving = false;

  String get _active => _confirming ? _confirm : _first;

  void _onDigit(String d) {
    if (_saving) return;
    HapticFeedback.selectionClick();
    setState(() {
      _error = null;
      if (_confirming) {
        if (_confirm.length >= PinService.pinLength) return;
        _confirm += d;
      } else {
        if (_first.length >= PinService.pinLength) return;
        _first += d;
      }
    });
    if (_active.length == PinService.pinLength) {
      _afterFullPin();
    }
  }

  void _onBackspace() {
    if (_saving) return;
    setState(() {
      _error = null;
      if (_confirming) {
        if (_confirm.isEmpty) return;
        _confirm = _confirm.substring(0, _confirm.length - 1);
      } else {
        if (_first.isEmpty) return;
        _first = _first.substring(0, _first.length - 1);
      }
    });
  }

  Future<void> _afterFullPin() async {
    if (!_confirming) {
      await Future<void>.delayed(const Duration(milliseconds: 120));
      if (!mounted) return;
      setState(() {
        _confirming = true;
        _confirm = '';
      });
      return;
    }

    if (_confirm != _first) {
      HapticFeedback.heavyImpact();
      setState(() {
        _error = 'PIN-kodlar mos kelmadi. Qayta kiriting.';
        _confirming = false;
        _first = '';
        _confirm = '';
      });
      return;
    }

    setState(() => _saving = true);
    try {
      await PinService.setPin(_first);
      if (!mounted) return;
      widget.onComplete();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = e.toString().replaceFirst('Exception: ', '');
        _confirming = false;
        _first = '';
        _confirm = '';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final title = _confirming
        ? 'PIN-kodni tasdiqlang'
        : 'PIN-kod o\'rnating';
    final subtitle = _confirming
        ? 'Xavfsizlik uchun PIN-kodni qayta kiriting'
        : 'Keyingi kirishlar uchun 4 xonali PIN yarating';

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: SafeArea(
        child: Column(
          children: [
            const Spacer(flex: 2),
            const BrandLogo(size: 88, showShadow: true),
            const SizedBox(height: 20),
            Text(
              title,
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                color: AppColors.textMuted,
              ),
            ),
            const SizedBox(height: 8),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 40),
              child: Text(
                subtitle,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 13,
                  color: AppColors.textLight,
                ),
              ),
            ),
            const SizedBox(height: 22),
            PinDots(
              filled: _active.length,
              length: PinService.pinLength,
              error: _error != null,
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 32),
                child: Text(
                  _error!,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: AppColors.danger,
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
            const Spacer(flex: 1),
            PinKeypad(
              onDigit: _onDigit,
              onBackspace: _onBackspace,
              enabled: !_saving,
            ),
            const Spacer(flex: 1),
          ],
        ),
      ),
    );
  }
}
