import 'package:flutter/cupertino.dart' show CupertinoPageTransitionsBuilder;
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'tokens.dart';

/// Builds Material 3 themes from the FixiT tokens. Headings use Plus Jakarta Sans,
/// body uses Inter. Minimum tap target is 44dp everywhere.
class AppTheme {
  AppTheme._();

  static ThemeData light() => _build(FxSemanticColors.light, Brightness.light);
  static ThemeData dark() => _build(FxSemanticColors.dark, Brightness.dark);

  static TextTheme textTheme(FxSemanticColors c) {
    final TextStyle display = GoogleFonts.plusJakartaSans(color: c.text);
    final TextStyle body = GoogleFonts.inter(color: c.text);
    TextStyle d(double size, FontWeight w) => display.merge(FxTextStyles.display(size, weight: w));
    TextStyle b(double size, FontWeight w, {double height = FxTextStyles.leadingNormal}) =>
        body.merge(FxTextStyles.body(size, weight: w, height: height));

    return TextTheme(
      displayLarge: d(FxTextStyles.xxxxxl, FxTextStyles.bold),
      displayMedium: d(FxTextStyles.xxxxl, FxTextStyles.bold),
      displaySmall: d(FxTextStyles.xxxl, FxTextStyles.bold),
      headlineLarge: d(FxTextStyles.xxxl, FxTextStyles.bold),
      headlineMedium: d(FxTextStyles.xxl, FxTextStyles.bold),
      headlineSmall: d(FxTextStyles.xl, FxTextStyles.bold),
      titleLarge: d(FxTextStyles.lg, FxTextStyles.semibold),
      titleMedium: b(FxTextStyles.base, FxTextStyles.semibold, height: FxTextStyles.leadingSnug),
      titleSmall: b(FxTextStyles.sm, FxTextStyles.semibold, height: FxTextStyles.leadingSnug),
      bodyLarge: b(FxTextStyles.base, FxTextStyles.regular),
      bodyMedium: b(FxTextStyles.sm, FxTextStyles.regular),
      bodySmall: b(FxTextStyles.xs, FxTextStyles.regular, height: FxTextStyles.leadingSnug)
          .copyWith(color: c.textMuted),
      labelLarge: b(FxTextStyles.base, FxTextStyles.semibold, height: FxTextStyles.leadingSnug),
      labelMedium: b(FxTextStyles.sm, FxTextStyles.medium, height: FxTextStyles.leadingSnug),
      labelSmall: body.merge(FxTextStyles.caption()).copyWith(color: c.textMuted),
    );
  }

  static ThemeData _build(FxSemanticColors c, Brightness brightness) {
    final ColorScheme scheme = ColorScheme(
      brightness: brightness,
      primary: c.primary,
      onPrimary: c.onPrimary,
      primaryContainer: c.secondarySoft,
      onPrimaryContainer: c.infoText,
      secondary: c.secondary,
      onSecondary: c.onSecondary,
      secondaryContainer: c.secondarySoft,
      onSecondaryContainer: c.infoText,
      tertiary: c.accent,
      onTertiary: c.onAccent,
      tertiaryContainer: c.accentSoft,
      onTertiaryContainer: c.onAccent,
      error: c.danger,
      onError: FxPalette.white,
      errorContainer: c.dangerSoft,
      onErrorContainer: c.dangerText,
      surface: c.surface,
      onSurface: c.text,
      surfaceContainerHighest: c.surfaceSunken,
      surfaceContainerLow: c.bg,
      onSurfaceVariant: c.textMuted,
      outline: c.border,
      outlineVariant: c.borderStrong,
      shadow: FxPalette.navy900,
      scrim: c.overlay,
      inverseSurface: c.surfaceInverse,
      onInverseSurface: c.onInverse,
      inversePrimary: FxPalette.blue400,
    );

    final TextTheme text = textTheme(c);
    final RoundedRectangleBorder inputShape = RoundedRectangleBorder(borderRadius: FxRadius.input);
    const Size minTap = Size(FxSpacing.touchTarget, FxSpacing.touchTarget);

    ButtonStyle baseButton(Color bg, Color fg, {BorderSide? side}) => ButtonStyle(
          minimumSize: const WidgetStatePropertyAll<Size>(minTap),
          padding: const WidgetStatePropertyAll<EdgeInsets>(
            EdgeInsets.symmetric(horizontal: FxSpacing.s4, vertical: FxSpacing.s3),
          ),
          shape: WidgetStatePropertyAll<OutlinedBorder>(inputShape),
          textStyle: WidgetStatePropertyAll<TextStyle?>(text.labelLarge),
          backgroundColor: WidgetStateProperty.resolveWith<Color>(
            (Set<WidgetState> s) => s.contains(WidgetState.disabled) ? bg.withValues(alpha: 0.5) : bg,
          ),
          foregroundColor: WidgetStatePropertyAll<Color>(fg),
          side: side == null ? null : WidgetStatePropertyAll<BorderSide>(side),
          elevation: const WidgetStatePropertyAll<double>(0),
          animationDuration: FxMotion.base,
        );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: c.bg,
      canvasColor: c.surface,
      dividerColor: c.border,
      splashFactory: InkSparkle.splashFactory,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      visualDensity: VisualDensity.standard,
      textTheme: text,
      fontFamily: GoogleFonts.inter().fontFamily,
      extensions: <ThemeExtension<dynamic>>[c],
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: <TargetPlatform, PageTransitionsBuilder>{
          TargetPlatform.android: FadeUpwardsPageTransitionsBuilder(),
          TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
        },
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: c.surface,
        foregroundColor: c.text,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: text.titleLarge,
        shape: Border(bottom: BorderSide(color: c.border)),
        iconTheme: IconThemeData(color: c.text, size: 22),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: c.surface,
        contentPadding: const EdgeInsets.symmetric(horizontal: FxSpacing.s4, vertical: FxSpacing.s3),
        hintStyle: text.bodyLarge?.copyWith(color: c.textSubtle),
        labelStyle: text.labelMedium?.copyWith(color: c.textMuted),
        helperStyle: text.bodySmall,
        errorStyle: text.bodySmall?.copyWith(color: c.dangerText),
        border: OutlineInputBorder(borderRadius: FxRadius.input, borderSide: BorderSide(color: c.border)),
        enabledBorder: OutlineInputBorder(borderRadius: FxRadius.input, borderSide: BorderSide(color: c.border)),
        focusedBorder: OutlineInputBorder(borderRadius: FxRadius.input, borderSide: BorderSide(color: c.ring, width: 2)),
        errorBorder: OutlineInputBorder(borderRadius: FxRadius.input, borderSide: BorderSide(color: c.danger)),
        focusedErrorBorder: OutlineInputBorder(borderRadius: FxRadius.input, borderSide: BorderSide(color: c.danger, width: 2)),
        disabledBorder: OutlineInputBorder(borderRadius: FxRadius.input, borderSide: BorderSide(color: c.border.withValues(alpha: 0.6))),
      ),
      filledButtonTheme: FilledButtonThemeData(style: baseButton(c.primary, c.onPrimary)),
      elevatedButtonTheme: ElevatedButtonThemeData(style: baseButton(c.primary, c.onPrimary)),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: baseButton(Colors.transparent, c.text, side: BorderSide(color: c.borderStrong)),
      ),
      textButtonTheme: TextButtonThemeData(style: baseButton(Colors.transparent, c.link)),
      iconButtonTheme: IconButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll<Size>(minTap),
          foregroundColor: WidgetStatePropertyAll<Color>(c.text),
        ),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: c.surface,
        selectedColor: c.primary,
        disabledColor: c.surfaceSunken,
        side: BorderSide(color: c.border),
        shape: RoundedRectangleBorder(borderRadius: FxRadius.pill),
        labelStyle: text.labelMedium?.copyWith(color: c.text),
        secondaryLabelStyle: text.labelMedium?.copyWith(color: c.onPrimary),
        padding: const EdgeInsets.symmetric(horizontal: FxSpacing.s3, vertical: FxSpacing.s2),
        showCheckmark: false,
      ),
      cardTheme: CardThemeData(
        color: c.surface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(borderRadius: FxRadius.card, side: BorderSide(color: c.border)),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: c.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: FxRadius.modal),
        titleTextStyle: text.headlineSmall,
        contentTextStyle: text.bodyLarge?.copyWith(color: c.textMuted),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: c.surface,
        surfaceTintColor: Colors.transparent,
        modalBackgroundColor: c.surface,
        showDragHandle: true,
        dragHandleColor: c.borderStrong,
        shape: RoundedRectangleBorder(borderRadius: FxRadius.sheet),
        clipBehavior: Clip.antiAlias,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: c.surface,
        surfaceTintColor: Colors.transparent,
        indicatorColor: c.secondarySoft,
        height: 64,
        elevation: 0,
        labelTextStyle: WidgetStateProperty.resolveWith<TextStyle?>(
          (Set<WidgetState> s) => text.labelSmall?.copyWith(
            color: s.contains(WidgetState.selected) ? c.primary : c.textMuted,
            fontWeight: FxTextStyles.semibold,
          ),
        ),
        iconTheme: WidgetStateProperty.resolveWith<IconThemeData>(
          (Set<WidgetState> s) => IconThemeData(
            size: 22,
            color: s.contains(WidgetState.selected) ? c.primary : c.textMuted,
          ),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: c.surfaceInverse,
        contentTextStyle: text.bodyMedium?.copyWith(color: c.onInverse),
        shape: RoundedRectangleBorder(borderRadius: FxRadius.input),
        actionTextColor: FxPalette.amber400,
      ),
      dividerTheme: DividerThemeData(color: c.border, thickness: 1, space: 1),
      listTileTheme: ListTileThemeData(
        minVerticalPadding: FxSpacing.s3,
        iconColor: c.textMuted,
        titleTextStyle: text.bodyLarge?.copyWith(fontWeight: FxTextStyles.medium),
        subtitleTextStyle: text.bodyMedium?.copyWith(color: c.textMuted),
        shape: RoundedRectangleBorder(borderRadius: FxRadius.input),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(color: c.secondary, linearTrackColor: c.surfaceSunken),
      checkboxTheme: CheckboxThemeData(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(FxRadius.xs)),
        side: BorderSide(color: c.borderStrong, width: 1.5),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: c.primary,
        unselectedLabelColor: c.textMuted,
        indicatorColor: c.primary,
        labelStyle: text.labelLarge,
        unselectedLabelStyle: text.labelLarge?.copyWith(fontWeight: FxTextStyles.medium),
        dividerColor: c.border,
      ),
    );
  }
}
