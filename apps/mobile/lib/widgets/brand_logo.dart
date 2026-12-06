import 'package:flutter/material.dart';
import '../constants/app_brand.dart';
import '../theme/app_colors.dart';

class BrandLogo extends StatelessWidget {
  final double size;
  final bool showShadow;

  final bool? dark;

  const BrandLogo({
    super.key,
    this.size = 72,
    this.showShadow = false,
    this.dark,
  });

  @override
  Widget build(BuildContext context) {
    final isDark =
        dark ?? Theme.of(context).brightness == Brightness.dark;
    final asset = isDark ? AppBrand.logoDarkAsset : AppBrand.logoAsset;

    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(size * 0.22),
        boxShadow: showShadow
            ? [
                BoxShadow(
                  color: Colors.black.withValues(alpha: isDark ? 0.35 : 0.18),
                  blurRadius: 16,
                  offset: const Offset(0, 6),
                ),
              ]
            : null,
      ),
      clipBehavior: Clip.antiAlias,
      child: Image.asset(
        asset,
        fit: BoxFit.contain,
        errorBuilder: (_, _, _) => Container(
          color: AppColors.accentSoft,
          alignment: Alignment.center,
          child: Text(
            'A',
            style: TextStyle(
              fontSize: size * 0.42,
              fontWeight: FontWeight.w800,
              color: AppColors.accent,
            ),
          ),
        ),
      ),
    );
  }
}
