import 'package:flutter/material.dart';
import '../theme/app_colors.dart';

class StaffScreenHeader extends StatelessWidget {
  final String title;
  final String subtitle;
  final String? userInitial;
  final VoidCallback? onProfileTap;
  final Widget? trailing;

  final Widget? avatarSlot;

  const StaffScreenHeader({
    super.key,
    required this.title,
    required this.subtitle,
    this.userInitial,
    this.onProfileTap,
    this.trailing,
    this.avatarSlot,
  });

  @override
  Widget build(BuildContext context) {
    final right =
        avatarSlot ??
        (userInitial != null
            ? GestureDetector(
                onTap: onProfileTap,
                child: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: AppColors.accentSoft,
                    shape: BoxShape.circle,
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    userInitial!.toUpperCase(),
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w800,
                      color: AppColors.accent,
                    ),
                  ),
                ),
              )
            : null);

    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 10, 16, 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w800,
                    color: AppColors.text,
                    letterSpacing: -0.7,
                    height: 1.1,
                  ),
                ),
                if (subtitle.isNotEmpty) ...[
                  const SizedBox(height: 3),
                  Text(
                    subtitle,
                    style: TextStyle(
                      fontSize: 13,
                      color: AppColors.textMuted,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ],
              ],
            ),
          ),
          ?trailing,
          if (trailing != null && right != null) const SizedBox(width: 8),
          ?right,
        ],
      ),
    );
  }
}

class CheckInCircleButton extends StatelessWidget {
  final String label;
  final String timeText;
  final IconData icon;
  final Color color;
  final bool enabled;
  final VoidCallback? onPressed;

  const CheckInCircleButton({
    super.key,
    required this.label,
    required this.timeText,
    required this.icon,
    required this.color,
    this.enabled = true,
    this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        GestureDetector(
          onTap: enabled ? onPressed : null,
          child: Container(
            width: 180,
            height: 180,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: enabled
                  ? color.withValues(alpha: 0.08)
                  : AppColors.border.withValues(alpha: 0.3),
              border: Border.all(
                color: enabled ? color : AppColors.border,
                width: 3,
              ),
              boxShadow: enabled
                  ? [
                      BoxShadow(
                        color: color.withValues(alpha: 0.2),
                        blurRadius: 24,
                        spreadRadius: 2,
                      ),
                    ]
                  : null,
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  icon,
                  size: 36,
                  color: enabled ? color : AppColors.textLight,
                ),
                const SizedBox(height: 8),
                Text(
                  label,
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: enabled ? color : AppColors.textMuted,
                  ),
                ),
                SizedBox(height: 4),
                Text(
                  timeText,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: enabled ? AppColors.textMuted : AppColors.textLight,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
