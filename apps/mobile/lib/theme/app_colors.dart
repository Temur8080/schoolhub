import 'package:flutter/material.dart';
import 'app_color_scheme.dart';

abstract final class AppColors {
  static AppColorScheme _scheme = AppColorScheme.light;

  static void bind(AppColorScheme scheme) {
    _scheme = scheme;
  }

  static Color get primary => _scheme.primary;
  static Color get accent => _scheme.accent;
  static Color get success => _scheme.success;
  static Color get warning => _scheme.warning;
  static Color get danger => _scheme.danger;
  static Color get bg => _scheme.bg;
  static Color get surface => _scheme.surface;
  static Color get border => _scheme.border;
  static Color get text => _scheme.text;
  static Color get textMuted => _scheme.textMuted;
  static Color get textLight => _scheme.textLight;
  static Color get primarySoft => _scheme.primarySoft;
  static Color get successSoft => _scheme.successSoft;
  static Color get dangerSoft => _scheme.dangerSoft;
  static Color get warningSoft => _scheme.warningSoft;
  static Color get accentSoft => _scheme.accentSoft;
  static Color get sky => _scheme.sky;
  static Color get primaryDark => _scheme.primaryDark;
  static LinearGradient get gradient => _scheme.gradient;
  static LinearGradient get accentGradient => _scheme.accentGradient;
  static LinearGradient get gradientSoft => _scheme.gradientSoft;
  static List<BoxShadow> get cardShadow => _scheme.cardShadow;

  static Color onColor(Color background) {
    return ThemeData.estimateBrightnessForColor(background) == Brightness.dark
        ? Colors.white
        : primaryDark;
  }
}
