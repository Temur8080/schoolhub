import 'package:flutter/material.dart';
import '../theme/app_color_scheme.dart';
import 'brand_logo.dart';

class LoadingView extends StatelessWidget {
  final String? message;

  const LoadingView({super.key, this.message});

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          SizedBox(
            width: 28,
            height: 28,
            child: CircularProgressIndicator(
              strokeWidth: 2.4,
              color: colors.accent,
            ),
          ),
          if (message != null) ...[
            const SizedBox(height: 14),
            Text(
              message!,
              style: TextStyle(
                color: colors.textMuted,
                fontSize: 13.5,
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class SplashView extends StatelessWidget {
  const SplashView({super.key});

  static const double _logoSize = 96;
  static const double _ringGap = 12;
  static const double _stroke = 3;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final outer = _logoSize + (_ringGap + _stroke) * 2;

    return ColoredBox(
      color: colors.bg,
      child: Center(
        child: SizedBox(
          width: outer,
          height: outer,
          child: Stack(
            alignment: Alignment.center,
            children: [
              SizedBox(
                width: outer,
                height: outer,
                child: CircularProgressIndicator(
                  strokeWidth: _stroke,
                  color: colors.accent,
                  backgroundColor: colors.accent.withValues(alpha: 0.14),
                ),
              ),
              const BrandLogo(size: _logoSize, showShadow: false),
            ],
          ),
        ),
      ),
    );
  }
}
