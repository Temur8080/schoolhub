import 'package:flutter/material.dart';

import '../theme/app_colors.dart';

class PinDots extends StatelessWidget {
  final int filled;
  final int length;
  final bool error;

  const PinDots({
    super.key,
    required this.filled,
    this.length = 4,
    this.error = false,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: List.generate(length, (i) {
        final on = i < filled;
        return AnimatedContainer(
          duration: const Duration(milliseconds: 120),
          margin: const EdgeInsets.symmetric(horizontal: 8),
          width: 14,
          height: 14,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: error
                ? AppColors.danger
                : on
                    ? AppColors.text
                    : Colors.transparent,
            border: Border.all(
              color: error
                  ? AppColors.danger
                  : on
                      ? AppColors.text
                      : AppColors.border,
              width: 1.6,
            ),
          ),
        );
      }),
    );
  }
}

class PinKeypad extends StatelessWidget {
  final ValueChanged<String> onDigit;
  final VoidCallback onBackspace;
  final VoidCallback? onBiometric;
  final IconData? biometricIcon;
  final bool enabled;

  const PinKeypad({
    super.key,
    required this.onDigit,
    required this.onBackspace,
    this.onBiometric,
    this.biometricIcon,
    this.enabled = true,
  });

  @override
  Widget build(BuildContext context) {
    final keys = <List<Widget>>[
      [_digit('1'), _digit('2'), _digit('3')],
      [_digit('4'), _digit('5'), _digit('6')],
      [_digit('7'), _digit('8'), _digit('9')],
      [
        onBiometric != null
            ? _action(
                icon: biometricIcon ?? Icons.fingerprint_rounded,
                onTap: onBiometric!,
              )
            : const SizedBox(width: 78, height: 58),
        _digit('0'),
        _action(
          icon: Icons.backspace_outlined,
          onTap: onBackspace,
        ),
      ],
    ];

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 36),
      child: Column(
        children: [
          for (final row in keys) ...[
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: row,
            ),
            const SizedBox(height: 12),
          ],
        ],
      ),
    );
  }

  Widget _digit(String value) {
    return _KeyButton(
      onTap: enabled ? () => onDigit(value) : null,
      child: Text(
        value,
        style: TextStyle(
          fontSize: 28,
          fontWeight: FontWeight.w700,
          color: AppColors.text,
        ),
      ),
    );
  }

  Widget _action({required IconData icon, required VoidCallback onTap}) {
    return _KeyButton(
      onTap: enabled ? onTap : null,
      child: Icon(icon, size: 26, color: AppColors.text),
    );
  }
}

class _KeyButton extends StatelessWidget {
  final Widget child;
  final VoidCallback? onTap;

  const _KeyButton({required this.child, this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: SizedBox(
          width: 78,
          height: 58,
          child: Center(child: child),
        ),
      ),
    );
  }
}
