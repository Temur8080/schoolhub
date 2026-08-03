import 'package:flutter/material.dart';

import '../theme/app_colors.dart';

enum StaffIdentityVariant { surface, hero }


class StaffIdentityCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final StaffIdentityVariant variant;
  final VoidCallback? onTap;

  const StaffIdentityCard({
    super.key,
    required this.child,
    this.padding = EdgeInsets.zero,
    this.variant = StaffIdentityVariant.surface,
    this.onTap,
  });

  static const double radius = 22;


  static const List<Color> heroColors = [
    Color(0xFF3B82F6),
    Color(0xFF2563EB),
    Color(0xFF1E40AF),
  ];

  @override
  Widget build(BuildContext context) {
    final isHero = variant == StaffIdentityVariant.hero;

    final card = Container(
      width: double.infinity,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        gradient: isHero
            ? const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: heroColors,
              )
            : null,
        color: isHero ? null : AppColors.surface,
        border: isHero
            ? null
            : Border.all(color: AppColors.border.withValues(alpha: 0.9)),
        boxShadow: isHero
            ? [
                BoxShadow(
                  color: heroColors[1].withValues(alpha: 0.32),
                  blurRadius: 22,
                  offset: const Offset(0, 10),
                ),
              ]
            : AppColors.cardShadow,
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(radius),
        child: isHero
            ? Stack(
                children: [
                  Positioned(left: -28, top: -36, child: _blob(130, 0.12)),
                  Positioned(right: -24, top: -20, child: _blob(110, 0.10)),
                  Positioned(right: 36, bottom: -48, child: _blob(120, 0.08)),
                  Padding(padding: padding, child: child),
                ],
              )
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Container(
                    height: 3,
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        colors: [
                          AppColors.accent,
                          AppColors.accent.withValues(alpha: 0.55),
                        ],
                      ),
                    ),
                  ),
                  Padding(padding: padding, child: child),
                ],
              ),
      ),
    );

    if (onTap == null) return card;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(radius),
        child: card,
      ),
    );
  }

  static Widget _blob(double size, double alpha) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: Colors.white.withValues(alpha: alpha),
      ),
    );
  }
}


class HeroGlassPanel extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;

  const HeroGlassPanel({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(12),
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: padding,
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Colors.white.withValues(alpha: 0.16)),
      ),
      child: child,
    );
  }
}


class HeroGlassBadge extends StatelessWidget {
  final String label;

  const HeroGlassBadge({super.key, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: const Color(0xFF0B1220).withValues(alpha: 0.28),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        label,
        style: const TextStyle(
          color: Colors.white,
          fontSize: 12,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}


class HeroGlassIconButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback? onTap;

  const HeroGlassIconButton({super.key, required this.icon, this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white.withValues(alpha: 0.18),
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(11),
          child: Icon(icon, size: 18, color: Colors.white),
        ),
      ),
    );
  }
}


class SoftAccentBadge extends StatelessWidget {
  final String label;
  final EdgeInsetsGeometry padding;

  const SoftAccentBadge({
    super.key,
    required this.label,
    this.padding = const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: AppColors.primarySoft,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: AppColors.accent,
          fontSize: 12,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class SoftAccentIconButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback? onTap;
  final double size;

  const SoftAccentIconButton({
    super.key,
    required this.icon,
    this.onTap,
    this.size = 18,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: AppColors.primarySoft,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Icon(icon, size: size, color: AppColors.accent),
        ),
      ),
    );
  }
}
