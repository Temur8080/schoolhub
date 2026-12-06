import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'app_color_scheme.dart';
import 'app_spacing.dart';

abstract final class AppTheme {
  static ThemeData light() => _build(AppColorScheme.light, Brightness.light);

  static ThemeData dark() => _build(AppColorScheme.dark, Brightness.dark);

  static TextStyle _jakarta({
    required double fontSize,
    FontWeight fontWeight = FontWeight.w400,
    Color? color,
    double? letterSpacing,
    double? height,
  }) {
    return GoogleFonts.plusJakartaSans(
      fontSize: fontSize,
      fontWeight: fontWeight,
      color: color,
      letterSpacing: letterSpacing,
      height: height,
    );
  }

  static ThemeData _build(AppColorScheme scheme, Brightness brightness) {
    final baseText = GoogleFonts.plusJakartaSansTextTheme(
      brightness == Brightness.dark
          ? ThemeData.dark().textTheme
          : ThemeData.light().textTheme,
    );

    final textTheme = baseText.copyWith(
      headlineLarge: _jakarta(
        fontSize: 30,
        fontWeight: FontWeight.w700,
        color: scheme.text,
        letterSpacing: -0.9,
        height: 1.1,
      ),
      headlineMedium: _jakarta(
        fontSize: 22,
        fontWeight: FontWeight.w700,
        color: scheme.text,
        letterSpacing: -0.4,
        height: 1.2,
      ),
      titleLarge: _jakarta(
        fontSize: 18,
        fontWeight: FontWeight.w600,
        color: scheme.text,
        letterSpacing: -0.25,
      ),
      titleMedium: _jakarta(
        fontSize: 15,
        fontWeight: FontWeight.w600,
        color: scheme.text,
      ),
      bodyLarge: _jakarta(
        fontSize: 15,
        color: scheme.text,
        height: 1.45,
      ),
      bodyMedium: _jakarta(
        fontSize: 13.5,
        color: scheme.textMuted,
        height: 1.45,
      ),
      labelLarge: _jakarta(
        fontSize: 14,
        fontWeight: FontWeight.w700,
        letterSpacing: 0.1,
      ),
    );

    final radius = BorderRadius.circular(AppSpacing.radius);
    final radiusSm = BorderRadius.circular(AppSpacing.radiusSm);

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      extensions: [scheme],
      fontFamily: GoogleFonts.plusJakartaSans().fontFamily,
      colorScheme: ColorScheme.fromSeed(
        seedColor: scheme.accent,
        brightness: brightness,
        primary: scheme.accent,
        secondary: scheme.sky,
        surface: scheme.surface,
        error: scheme.danger,
      ).copyWith(
        onPrimary: Colors.white,
        onSecondary: Colors.white,
        onSurface: scheme.text,
        onSurfaceVariant: scheme.textMuted,
        onError: Colors.white,
        outline: scheme.border,
        outlineVariant: scheme.border,
        surfaceContainerHighest: scheme.primarySoft,
      ),
      scaffoldBackgroundColor: scheme.bg,
      dividerColor: scheme.border,
      textTheme: textTheme,
      iconTheme: IconThemeData(color: scheme.textMuted, size: 22),
      appBarTheme: AppBarTheme(
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        backgroundColor: scheme.bg,
        foregroundColor: scheme.text,
        titleTextStyle: _jakarta(
          fontSize: 20,
          fontWeight: FontWeight.w700,
          color: scheme.text,
          letterSpacing: -0.3,
        ),
        iconTheme: IconThemeData(color: scheme.text, size: 22),
      ),
      cardTheme: CardThemeData(
        color: scheme.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: radius),
        margin: EdgeInsets.zero,
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: scheme.accent,
          foregroundColor: Colors.white,
          elevation: 0,
          minimumSize: const Size(0, AppSpacing.controlHeight),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          shape: RoundedRectangleBorder(borderRadius: radiusSm),
          textStyle: _jakarta(fontWeight: FontWeight.w700, fontSize: AppSpacing.controlFontSize),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: scheme.accent,
          foregroundColor: Colors.white,
          elevation: 0,
          shadowColor: Colors.transparent,
          minimumSize: const Size(0, AppSpacing.controlHeight),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          shape: RoundedRectangleBorder(borderRadius: radiusSm),
          textStyle: _jakarta(fontWeight: FontWeight.w700, fontSize: AppSpacing.controlFontSize),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: scheme.text,
          side: BorderSide(color: scheme.border),
          minimumSize: const Size(0, AppSpacing.controlHeight),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          shape: RoundedRectangleBorder(borderRadius: radiusSm),
          textStyle: _jakarta(fontWeight: FontWeight.w700, fontSize: AppSpacing.controlFontSize),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: scheme.accent,
          minimumSize: const Size(0, AppSpacing.controlHeight),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          shape: RoundedRectangleBorder(borderRadius: radiusSm),
          textStyle: _jakarta(fontWeight: FontWeight.w700, fontSize: AppSpacing.controlFontSize),
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(
          fixedSize: const Size.square(AppSpacing.controlHeight),
          minimumSize: const Size.square(AppSpacing.controlHeight),
          iconSize: AppSpacing.controlIconSize,
          padding: EdgeInsets.zero,
          shape: RoundedRectangleBorder(borderRadius: radiusSm),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: scheme.surface,
        border: OutlineInputBorder(
          borderRadius: radiusSm,
          borderSide: BorderSide(color: scheme.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: radiusSm,
          borderSide: BorderSide(color: scheme.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: radiusSm,
          borderSide: BorderSide(color: scheme.accent, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: radiusSm,
          borderSide: BorderSide(color: scheme.danger),
        ),
        // 12 + matn + 12 ≈ controlHeight (44)
        constraints: const BoxConstraints(minHeight: AppSpacing.controlHeight),
        prefixIconConstraints: const BoxConstraints(
          minWidth: AppSpacing.controlHeight,
          minHeight: AppSpacing.controlHeight,
        ),
        suffixIconConstraints: const BoxConstraints(
          minWidth: AppSpacing.controlHeight,
          minHeight: AppSpacing.controlHeight,
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 12,
        ),
        labelStyle: TextStyle(
          color: scheme.textMuted,
          fontWeight: FontWeight.w600,
        ),
        hintStyle: TextStyle(color: scheme.textLight),
      ),
      navigationBarTheme: NavigationBarThemeData(
        height: 64,
        backgroundColor: scheme.surface,
        indicatorColor: scheme.accentSoft,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return _jakarta(
            fontSize: 11,
            fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
            color: selected ? scheme.accent : scheme.textLight,
          );
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return IconThemeData(
            size: 22,
            color: selected ? scheme.accent : scheme.textLight,
          );
        }),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: scheme.surface,
        surfaceTintColor: Colors.transparent,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: scheme.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: radius),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: brightness == Brightness.dark
            ? const Color(0xFF1E293B)
            : scheme.primaryDark,
        contentTextStyle: _jakarta(
          fontSize: 14,
          color: Colors.white,
          fontWeight: FontWeight.w600,
        ),
        actionTextColor: scheme.sky,
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.selected)) return scheme.accent;
            return scheme.textMuted;
          }),
          backgroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.selected)) return scheme.accentSoft;
            return scheme.surface;
          }),
          side: WidgetStatePropertyAll(BorderSide(color: scheme.border)),
        ),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: scheme.primarySoft,
        selectedColor: scheme.accentSoft,
        disabledColor: scheme.border,
        labelStyle: TextStyle(color: scheme.text, fontWeight: FontWeight.w600),
        secondaryLabelStyle: TextStyle(color: scheme.accent),
        side: BorderSide(color: scheme.border),
        shape: RoundedRectangleBorder(borderRadius: radiusSm),
      ),
      listTileTheme: ListTileThemeData(
        iconColor: scheme.textMuted,
        textColor: scheme.text,
        tileColor: Colors.transparent,
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: scheme.surface,
        surfaceTintColor: Colors.transparent,
        textStyle: TextStyle(color: scheme.text),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: scheme.accent,
        foregroundColor: Colors.white,
        elevation: 2,
      ),
      dropdownMenuTheme: DropdownMenuThemeData(
        menuStyle: MenuStyle(
          backgroundColor: WidgetStatePropertyAll(scheme.surface),
          surfaceTintColor: const WidgetStatePropertyAll(Colors.transparent),
        ),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(color: scheme.accent),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith((s) {
          if (s.contains(WidgetState.selected)) return Colors.white;
          return scheme.textLight;
        }),
        trackColor: WidgetStateProperty.resolveWith((s) {
          if (s.contains(WidgetState.selected)) return scheme.accent;
          return scheme.border;
        }),
      ),
      dividerTheme: DividerThemeData(
        color: scheme.border,
        thickness: 1,
        space: 1,
      ),
    );
  }
}
