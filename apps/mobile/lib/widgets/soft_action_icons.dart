import 'package:flutter/material.dart';

class SoftEditIconButton extends StatelessWidget {
  final VoidCallback? onPressed;
  final String? tooltip;
  final double size;
  final EdgeInsetsGeometry padding;

  const SoftEditIconButton({
    super.key,
    this.onPressed,
    this.tooltip,
    this.size = 18,
    this.padding = const EdgeInsets.all(8),
  });

  @override
  Widget build(BuildContext context) {
    return _SoftActionIconButton(
      icon: Icons.edit_outlined,
      onPressed: onPressed,
      tooltip: tooltip,
      size: size,
      padding: padding,
      foreground: const Color(0xFF5B8AEF),
      background: const Color(0xFFEEF4FF),
    );
  }
}

class SoftDeleteIconButton extends StatelessWidget {
  final VoidCallback? onPressed;
  final String? tooltip;
  final double size;
  final EdgeInsetsGeometry padding;

  const SoftDeleteIconButton({
    super.key,
    this.onPressed,
    this.tooltip,
    this.size = 18,
    this.padding = const EdgeInsets.all(8),
  });

  @override
  Widget build(BuildContext context) {
    return _SoftActionIconButton(
      icon: Icons.delete_outline_rounded,
      onPressed: onPressed,
      tooltip: tooltip,
      size: size,
      padding: padding,
      foreground: const Color(0xFFE57373),
      background: const Color(0xFFFFF1F2),
    );
  }
}

class _SoftActionIconButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback? onPressed;
  final String? tooltip;
  final double size;
  final EdgeInsetsGeometry padding;
  final Color foreground;
  final Color background;

  const _SoftActionIconButton({
    required this.icon,
    required this.foreground,
    required this.background,
    this.onPressed,
    this.tooltip,
    this.size = 18,
    this.padding = const EdgeInsets.all(8),
  });

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null;
    final child = Material(
      color: enabled ? background : background.withValues(alpha: 0.45),
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        onTap: onPressed,
        borderRadius: BorderRadius.circular(10),
        child: Padding(
          padding: padding,
          child: Icon(
            icon,
            size: size,
            color: enabled ? foreground : foreground.withValues(alpha: 0.45),
          ),
        ),
      ),
    );
    if (tooltip == null || tooltip!.isEmpty) return child;
    return Tooltip(message: tooltip!, child: child);
  }
}

abstract final class SoftActionColors {
  static const Color edit = Color(0xFF5B8AEF);
  static const Color delete = Color(0xFFE57373);
}
