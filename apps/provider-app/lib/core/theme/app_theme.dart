import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'tokens.dart';

/// Builds the FixiT Material theme from design tokens.
class FxTheme {
  FxTheme._();

  static ThemeData light() {
    final TextTheme body = GoogleFonts.interTextTheme();
    final TextTheme display = GoogleFonts.plusJakartaSansTextTheme();

    final TextTheme textTheme = body.copyWith(
      displayLarge: display.displayLarge?.copyWith(fontSize: FxText.xl5, fontWeight: FontWeight.w800, height: FxText.leadingTight, color: FxColors.text, letterSpacing: -0.96),
      displayMedium: display.displayMedium?.copyWith(fontSize: FxText.xl4, fontWeight: FontWeight.w800, height: FxText.leadingTight, color: FxColors.text, letterSpacing: -0.72),
      displaySmall: display.displaySmall?.copyWith(fontSize: FxText.xl3, fontWeight: FontWeight.w700, height: FxText.leadingTight, color: FxColors.text, letterSpacing: -0.6),
      headlineLarge: display.headlineLarge?.copyWith(fontSize: FxText.xl2, fontWeight: FontWeight.w700, height: FxText.leadingSnug, color: FxColors.text, letterSpacing: -0.48),
      headlineMedium: display.headlineMedium?.copyWith(fontSize: FxText.xl, fontWeight: FontWeight.w700, height: FxText.leadingSnug, color: FxColors.text),
      headlineSmall: display.headlineSmall?.copyWith(fontSize: FxText.lg, fontWeight: FontWeight.w700, height: FxText.leadingSnug, color: FxColors.text),
      titleLarge: display.titleLarge?.copyWith(fontSize: FxText.lg, fontWeight: FontWeight.w600, height: FxText.leadingSnug, color: FxColors.text),
      titleMedium: display.titleMedium?.copyWith(fontSize: FxText.base, fontWeight: FontWeight.w600, height: FxText.leadingSnug, color: FxColors.text),
      titleSmall: display.titleSmall?.copyWith(fontSize: FxText.sm, fontWeight: FontWeight.w600, height: FxText.leadingSnug, color: FxColors.text),
      bodyLarge: body.bodyLarge?.copyWith(fontSize: FxText.base, fontWeight: FontWeight.w400, height: FxText.leadingNormal, color: FxColors.text),
      bodyMedium: body.bodyMedium?.copyWith(fontSize: FxText.sm, fontWeight: FontWeight.w400, height: FxText.leadingNormal, color: FxColors.text),
      bodySmall: body.bodySmall?.copyWith(fontSize: FxText.xs, fontWeight: FontWeight.w400, height: FxText.leadingNormal, color: FxColors.textMuted),
      labelLarge: body.labelLarge?.copyWith(fontSize: FxText.base, fontWeight: FontWeight.w600, height: FxText.leadingSnug, color: FxColors.text),
      labelMedium: body.labelMedium?.copyWith(fontSize: FxText.sm, fontWeight: FontWeight.w500, height: FxText.leadingSnug, color: FxColors.text),
      labelSmall: body.labelSmall?.copyWith(fontSize: FxText.xs, fontWeight: FontWeight.w600, height: FxText.leadingSnug, color: FxColors.textMuted, letterSpacing: FxText.trackingWide),
    );

    const ColorScheme scheme = ColorScheme(
      brightness: Brightness.light,
      primary: FxColors.primary,
      onPrimary: FxColors.onPrimary,
      primaryContainer: FxColors.secondarySoft,
      onPrimaryContainer: FxColors.infoText,
      secondary: FxColors.secondary,
      onSecondary: FxColors.onSecondary,
      secondaryContainer: FxColors.secondarySoft,
      onSecondaryContainer: FxColors.infoText,
      tertiary: FxColors.accent,
      onTertiary: FxColors.onAccent,
      tertiaryContainer: FxColors.accentSoft,
      onTertiaryContainer: FxColors.warningText,
      error: FxColors.danger,
      onError: FxColors.white,
      errorContainer: FxColors.dangerSoft,
      onErrorContainer: FxColors.dangerText,
      surface: FxColors.surface,
      onSurface: FxColors.text,
      onSurfaceVariant: FxColors.textMuted,
      surfaceContainerHighest: FxColors.surfaceSunken,
      outline: FxColors.border,
      outlineVariant: FxColors.borderStrong,
      shadow: FxPalette.navy900,
      scrim: FxColors.overlay,
      inverseSurface: FxColors.surfaceInverse,
      onInverseSurface: FxColors.onInverse,
      inversePrimary: FxPalette.blue400,
      surfaceTint: Colors.transparent,
    );

    final OutlineInputBorder inputBorder = OutlineInputBorder(
      borderRadius: FxRadius.input,
      borderSide: const BorderSide(color: FxColors.border, width: 1),
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: FxColors.bg,
      textTheme: textTheme,
      fontFamily: textTheme.bodyLarge?.fontFamily,
      splashFactory: InkSparkle.splashFactory,
      visualDensity: VisualDensity.standard,
      dividerTheme: const DividerThemeData(color: FxColors.border, thickness: 1, space: 1),
      appBarTheme: AppBarTheme(
        backgroundColor: FxColors.bg,
        foregroundColor: FxColors.text,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        toolbarHeight: FxLayout.topbarHeight,
        titleTextStyle: textTheme.headlineMedium,
        iconTheme: const IconThemeData(color: FxColors.text, size: 22),
      ),
      cardTheme: CardThemeData(
        color: FxColors.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(borderRadius: FxRadius.card, side: const BorderSide(color: FxColors.border)),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: FxColors.surface,
        contentPadding: const EdgeInsets.symmetric(horizontal: FxSpace.s4, vertical: FxSpace.s3),
        border: inputBorder,
        enabledBorder: inputBorder,
        focusedBorder: inputBorder.copyWith(borderSide: const BorderSide(color: FxColors.ring, width: 2)),
        errorBorder: inputBorder.copyWith(borderSide: const BorderSide(color: FxColors.danger, width: 1)),
        focusedErrorBorder: inputBorder.copyWith(borderSide: const BorderSide(color: FxColors.danger, width: 2)),
        disabledBorder: inputBorder.copyWith(borderSide: const BorderSide(color: FxColors.border)),
        hintStyle: textTheme.bodyLarge?.copyWith(color: FxColors.textSubtle),
        labelStyle: textTheme.labelMedium?.copyWith(color: FxColors.textMuted),
        errorStyle: textTheme.bodySmall?.copyWith(color: FxColors.dangerText),
        helperStyle: textTheme.bodySmall,
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: FxColors.surfaceInverse,
        contentTextStyle: textTheme.bodyMedium?.copyWith(color: FxColors.onInverse),
        shape: RoundedRectangleBorder(borderRadius: FxRadius.input),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: FxColors.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: FxRadius.sheet),
        showDragHandle: true,
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: FxColors.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: FxRadius.modal),
        titleTextStyle: textTheme.headlineSmall,
        contentTextStyle: textTheme.bodyLarge?.copyWith(color: FxColors.textMuted),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: FxColors.surfaceSunken,
        selectedColor: FxColors.secondarySoft,
        side: const BorderSide(color: FxColors.border),
        labelStyle: textTheme.labelMedium,
        shape: RoundedRectangleBorder(borderRadius: FxRadius.pill),
        padding: const EdgeInsets.symmetric(horizontal: FxSpace.s3, vertical: FxSpace.s2),
      ),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith((Set<WidgetState> s) => s.contains(WidgetState.selected) ? FxColors.white : FxColors.textDisabled),
        trackColor: WidgetStateProperty.resolveWith((Set<WidgetState> s) => s.contains(WidgetState.selected) ? FxColors.success : FxColors.borderStrong),
        trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
      ),
      checkboxTheme: CheckboxThemeData(
        fillColor: WidgetStateProperty.resolveWith((Set<WidgetState> s) => s.contains(WidgetState.selected) ? FxColors.primary : Colors.transparent),
        side: const BorderSide(color: FxColors.borderStrong, width: 1.5),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(FxRadius.sm)),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: FxColors.primary,
        unselectedLabelColor: FxColors.textMuted,
        indicatorColor: FxColors.primary,
        labelStyle: textTheme.labelLarge,
        unselectedLabelStyle: textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w500),
        dividerColor: FxColors.border,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: FxColors.surface,
        indicatorColor: FxColors.secondarySoft,
        surfaceTintColor: Colors.transparent,
        height: 64,
        labelTextStyle: WidgetStateProperty.resolveWith((Set<WidgetState> s) => textTheme.labelSmall?.copyWith(
              color: s.contains(WidgetState.selected) ? FxColors.primary : FxColors.textMuted,
              letterSpacing: 0,
            )),
        iconTheme: WidgetStateProperty.resolveWith((Set<WidgetState> s) => IconThemeData(
              color: s.contains(WidgetState.selected) ? FxColors.primary : FxColors.textMuted,
              size: 22,
            )),
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(color: FxColors.secondary, linearTrackColor: FxColors.surfaceSunken),
      listTileTheme: ListTileThemeData(
        shape: RoundedRectangleBorder(borderRadius: FxRadius.card),
        minVerticalPadding: FxSpace.s3,
        titleTextStyle: textTheme.titleMedium,
        subtitleTextStyle: textTheme.bodyMedium?.copyWith(color: FxColors.textMuted),
      ),
    );
  }
}
