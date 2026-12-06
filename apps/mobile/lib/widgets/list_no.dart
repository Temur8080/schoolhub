import 'package:flutter/material.dart';

import '../theme/app_colors.dart';

/// Ro‘yxat qatori tartib raqami.
class ListNo extends StatelessWidget {
  const ListNo(this.number, {super.key});

  /// 1 dan boshlanadi.
  final int number;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 28,
      child: Text(
        '$number',
        style: TextStyle(
          fontWeight: FontWeight.w800,
          fontSize: 13,
          color: AppColors.textMuted,
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
      ),
    );
  }
}
