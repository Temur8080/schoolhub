import 'package:flutter/material.dart';

import '../theme/app_colors.dart';

enum ScoreBand { yomon, yaxshi, alo }

class ScoreScale {
  static ScoreBand band(num rating) {
    if (rating <= 4) return ScoreBand.yomon;
    if (rating < 8) return ScoreBand.yaxshi;
    return ScoreBand.alo;
  }

  static Color color(num rating) {
    switch (band(rating)) {
      case ScoreBand.yomon:
        return AppColors.danger;
      case ScoreBand.yaxshi:
        return AppColors.warning;
      case ScoreBand.alo:
        return AppColors.success;
    }
  }

  static String label(ScoreBand value, {required String yomon, required String yaxshi, required String alo}) {
    switch (value) {
      case ScoreBand.yomon:
        return yomon;
      case ScoreBand.yaxshi:
        return yaxshi;
      case ScoreBand.alo:
        return alo;
    }
  }
}

class ScorePicker extends StatelessWidget {
  final int value;
  final ValueChanged<int> onChanged;

  const ScorePicker({super.key, required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 6,
      runSpacing: 6,
      alignment: WrapAlignment.center,
      children: [
        for (var n = 1; n <= 10; n++)
          InkWell(
            onTap: () => onChanged(n),
            borderRadius: BorderRadius.circular(10),
            child: Container(
              width: 36,
              height: 36,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: n == value
                    ? ScoreScale.color(n)
                    : ScoreScale.color(n).withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                  color: ScoreScale.color(n).withValues(alpha: n == value ? 1 : 0.35),
                ),
              ),
              child: Text(
                '$n',
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  color: n == value ? Colors.white : ScoreScale.color(n),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
