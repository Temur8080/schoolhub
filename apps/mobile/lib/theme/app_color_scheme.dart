import 'package:flutter/material.dart';

@immutable
class AppColorScheme extends ThemeExtension<AppColorScheme> {
  final Color primary;
  final Color accent;
  final Color success;
  final Color warning;
  final Color danger;
  final Color bg;
  final Color surface;
  final Color border;
  final Color text;
  final Color textMuted;
  final Color textLight;
  final Color primarySoft;
  final Color successSoft;
  final Color dangerSoft;
  final Color warningSoft;
  final Color accentSoft;
  final Color sky;
  final Color primaryDark;
  final LinearGradient gradient;
  final LinearGradient accentGradient;
  final LinearGradient gradientSoft;
  final List<BoxShadow> cardShadow;

  const AppColorScheme({
    required this.primary,
    required this.accent,
    required this.success,
    required this.warning,
    required this.danger,
    required this.bg,
    required this.surface,
    required this.border,
    required this.text,
    required this.textMuted,
    required this.textLight,
    required this.primarySoft,
    required this.successSoft,
    required this.dangerSoft,
    required this.warningSoft,
    required this.accentSoft,
    required this.sky,
    required this.primaryDark,
    required this.gradient,
    required this.accentGradient,
    required this.gradientSoft,
    required this.cardShadow,
  });

  static const light = AppColorScheme(
    primary: Color(0xFF0F172A),
    accent: Color(0xFF2563EB),
    success: Color(0xFF10B981),
    warning: Color(0xFFF59E0B),
    danger: Color(0xFFEF4444),
    bg: Color(0xFFF4F6FB),
    surface: Color(0xFFFFFFFF),
    border: Color(0xFFE8EDF5),
    text: Color(0xFF0F172A),
    textMuted: Color(0xFF64748B),
    textLight: Color(0xFF94A3B8),
    primarySoft: Color(0xFFEFF6FF),
    successSoft: Color(0xFFDCFCE7),
    dangerSoft: Color(0xFFFEE2E2),
    warningSoft: Color(0xFFFEF3C7),
    accentSoft: Color(0xFFDBEAFE),
    sky: Color(0xFF0EA5E9),
    primaryDark: Color(0xFF0B1220),
    gradient: LinearGradient(
      colors: [Color(0xFF2563EB), Color(0xFF1E40AF)],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    ),
    accentGradient: LinearGradient(
      colors: [Color(0xFF3B82F6), Color(0xFF2563EB)],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    ),
    gradientSoft: LinearGradient(
      colors: [Color(0xFFEFF6FF), Color(0xFFF4F6FB)],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    ),
    cardShadow: [
      BoxShadow(color: Color(0x140F172A), blurRadius: 30, offset: Offset(0, 8)),
      BoxShadow(color: Color(0x0A0F172A), blurRadius: 2, offset: Offset(0, 1)),
    ],
  );

  static const dark = AppColorScheme(
    primary: Color(0xFFF8FAFC),
    accent: Color(0xFF3B82F6),
    success: Color(0xFF34D399),
    warning: Color(0xFFFBBF24),
    danger: Color(0xFFF87171),
    bg: Color(0xFF0B1220),
    surface: Color(0xFF111827),
    border: Color(0xFF1E293B),
    text: Color(0xFFF8FAFC),
    textMuted: Color(0xFF94A3B8),
    textLight: Color(0xFF64748B),
    primarySoft: Color(0xFF1E293B),
    successSoft: Color(0xFF064E3B),
    dangerSoft: Color(0xFF450A0A),
    warningSoft: Color(0xFF451A03),
    accentSoft: Color(0xFF1E3A8A),
    sky: Color(0xFF38BDF8),
    primaryDark: Color(0xFF020617),
    gradient: LinearGradient(
      colors: [Color(0xFF1E3A8A), Color(0xFF0B1220)],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    ),
    accentGradient: LinearGradient(
      colors: [Color(0xFF60A5FA), Color(0xFF2563EB)],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    ),
    gradientSoft: LinearGradient(
      colors: [Color(0xFF111827), Color(0xFF0B1220)],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    ),
    cardShadow: [
      BoxShadow(color: Color(0x44000000), blurRadius: 14, offset: Offset(0, 4)),
    ],
  );

  @override
  AppColorScheme copyWith({
    Color? primary,
    Color? accent,
    Color? success,
    Color? warning,
    Color? danger,
    Color? bg,
    Color? surface,
    Color? border,
    Color? text,
    Color? textMuted,
    Color? textLight,
    Color? primarySoft,
    Color? successSoft,
    Color? dangerSoft,
    Color? warningSoft,
    Color? accentSoft,
    Color? sky,
    Color? primaryDark,
    LinearGradient? gradient,
    LinearGradient? accentGradient,
    LinearGradient? gradientSoft,
    List<BoxShadow>? cardShadow,
  }) {
    return AppColorScheme(
      primary: primary ?? this.primary,
      accent: accent ?? this.accent,
      success: success ?? this.success,
      warning: warning ?? this.warning,
      danger: danger ?? this.danger,
      bg: bg ?? this.bg,
      surface: surface ?? this.surface,
      border: border ?? this.border,
      text: text ?? this.text,
      textMuted: textMuted ?? this.textMuted,
      textLight: textLight ?? this.textLight,
      primarySoft: primarySoft ?? this.primarySoft,
      successSoft: successSoft ?? this.successSoft,
      dangerSoft: dangerSoft ?? this.dangerSoft,
      warningSoft: warningSoft ?? this.warningSoft,
      accentSoft: accentSoft ?? this.accentSoft,
      sky: sky ?? this.sky,
      primaryDark: primaryDark ?? this.primaryDark,
      gradient: gradient ?? this.gradient,
      accentGradient: accentGradient ?? this.accentGradient,
      gradientSoft: gradientSoft ?? this.gradientSoft,
      cardShadow: cardShadow ?? this.cardShadow,
    );
  }

  @override
  AppColorScheme lerp(ThemeExtension<AppColorScheme>? other, double t) {
    if (other is! AppColorScheme) return this;
    return AppColorScheme(
      primary: Color.lerp(primary, other.primary, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      success: Color.lerp(success, other.success, t)!,
      warning: Color.lerp(warning, other.warning, t)!,
      danger: Color.lerp(danger, other.danger, t)!,
      bg: Color.lerp(bg, other.bg, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      border: Color.lerp(border, other.border, t)!,
      text: Color.lerp(text, other.text, t)!,
      textMuted: Color.lerp(textMuted, other.textMuted, t)!,
      textLight: Color.lerp(textLight, other.textLight, t)!,
      primarySoft: Color.lerp(primarySoft, other.primarySoft, t)!,
      successSoft: Color.lerp(successSoft, other.successSoft, t)!,
      dangerSoft: Color.lerp(dangerSoft, other.dangerSoft, t)!,
      warningSoft: Color.lerp(warningSoft, other.warningSoft, t)!,
      accentSoft: Color.lerp(accentSoft, other.accentSoft, t)!,
      sky: Color.lerp(sky, other.sky, t)!,
      primaryDark: Color.lerp(primaryDark, other.primaryDark, t)!,
      gradient: LinearGradient.lerp(gradient, other.gradient, t)!,
      accentGradient: LinearGradient.lerp(
        accentGradient,
        other.accentGradient,
        t,
      )!,
      gradientSoft: LinearGradient.lerp(gradientSoft, other.gradientSoft, t)!,
      cardShadow: BoxShadow.lerpList(cardShadow, other.cardShadow, t)!,
    );
  }
}

extension AppColorSchemeContext on BuildContext {
  AppColorScheme get appColors =>
      Theme.of(this).extension<AppColorScheme>() ?? AppColorScheme.light;
}
