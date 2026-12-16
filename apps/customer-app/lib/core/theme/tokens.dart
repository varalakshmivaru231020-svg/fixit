import 'package:flutter/material.dart';

/// FixiT design tokens, mirrored 1:1 from packages/design-tokens/src/tokens.css.
/// Components consume semantic tokens ([FxSemanticColors]) only; primitives live here
/// so the semantic palette can be built for light and dark.
class FxPalette {
  FxPalette._();

  static const Color navy950 = Color(0xFF0B1326);
  static const Color navy900 = Color(0xFF0F172A);
  static const Color navy800 = Color(0xFF1E293B);
  static const Color navy700 = Color(0xFF334155);
  static const Color blue900 = Color(0xFF0A2A6B);
  static const Color blue800 = Color(0xFF0E3A8F);
  static const Color blue700 = Color(0xFF1446B8);
  static const Color blue600 = Color(0xFF1D4ED8);
  static const Color blue500 = Color(0xFF2563EB);
  static const Color blue400 = Color(0xFF3B82F6);
  static const Color blue100 = Color(0xFFDBEAFE);
  static const Color blue50 = Color(0xFFEFF6FF);
  static const Color amber600 = Color(0xFFD97706);
  static const Color amber500 = Color(0xFFF59E0B);
  static const Color amber400 = Color(0xFFFBBF24);
  static const Color amber100 = Color(0xFFFEF3C7);
  static const Color amber50 = Color(0xFFFFFBEB);
  static const Color gray900 = Color(0xFF111827);
  static const Color gray700 = Color(0xFF374151);
  static const Color gray600 = Color(0xFF4B5563);
  static const Color gray500 = Color(0xFF6B7280);
  static const Color gray400 = Color(0xFF9CA3AF);
  static const Color gray300 = Color(0xFFD1D5DB);
  static const Color gray200 = Color(0xFFE5E7EB);
  static const Color gray100 = Color(0xFFF3F4F6);
  static const Color gray50 = Color(0xFFF9FAFB);
  static const Color white = Color(0xFFFFFFFF);
  static const Color green700 = Color(0xFF15803D);
  static const Color green600 = Color(0xFF16A34A);
  static const Color green100 = Color(0xFFDCFCE7);
  static const Color red700 = Color(0xFFB91C1C);
  static const Color red600 = Color(0xFFDC2626);
  static const Color red100 = Color(0xFFFEE2E2);
  static const Color orange700 = Color(0xFFC2410C);
  static const Color orange100 = Color(0xFFFFEDD5);
  static const Color purple700 = Color(0xFF6D28D9);
  static const Color purple100 = Color(0xFFEDE9FE);
  static const Color cyan700 = Color(0xFF0E7490);
  static const Color cyan100 = Color(0xFFCFFAFE);
}

/// Brand constants from packages/design-tokens/src/index.ts.
class FxColors {
  FxColors._();

  static const Color deepBlue = FxPalette.blue900;
  static const Color brightBlue = FxPalette.blue500;
  static const Color accent = FxPalette.amber500;
  static const Color navy = FxPalette.navy900;
  static const Color white = FxPalette.white;
  static const Color lightGrey = FxPalette.gray50;

  static const Color statusSuccess = Color(0xFF16A34A);
  static const Color statusWarning = Color(0xFFF59E0B);
  static const Color statusDanger = Color(0xFFDC2626);
  static const Color statusInfo = Color(0xFF2563EB);
  static const Color statusNeutral = Color(0xFF6B7280);

  static const List<Color> chartPalette = <Color>[
    Color(0xFF0A2A6B),
    Color(0xFF2563EB),
    Color(0xFFF59E0B),
    Color(0xFF0E7490),
    Color(0xFF6D28D9),
    Color(0xFF16A34A),
    Color(0xFFC2410C),
  ];
}

/// Semantic colour roles (the `--color-*` variables) with light and dark values.
@immutable
class FxSemanticColors extends ThemeExtension<FxSemanticColors> {
  const FxSemanticColors({
    required this.primary,
    required this.primaryHover,
    required this.primaryActive,
    required this.onPrimary,
    required this.secondary,
    required this.secondaryHover,
    required this.onSecondary,
    required this.secondarySoft,
    required this.accent,
    required this.accentHover,
    required this.onAccent,
    required this.accentSoft,
    required this.bg,
    required this.surface,
    required this.surfaceRaised,
    required this.surfaceSunken,
    required this.surfaceInverse,
    required this.onInverse,
    required this.text,
    required this.textMuted,
    required this.textSubtle,
    required this.textDisabled,
    required this.link,
    required this.border,
    required this.borderStrong,
    required this.ring,
    required this.success,
    required this.successText,
    required this.successSoft,
    required this.warning,
    required this.warningText,
    required this.warningSoft,
    required this.danger,
    required this.dangerHover,
    required this.dangerText,
    required this.dangerSoft,
    required this.info,
    required this.infoText,
    required this.infoSoft,
    required this.purpleText,
    required this.purpleSoft,
    required this.overlay,
  });

  final Color primary;
  final Color primaryHover;
  final Color primaryActive;
  final Color onPrimary;
  final Color secondary;
  final Color secondaryHover;
  final Color onSecondary;
  final Color secondarySoft;
  final Color accent;
  final Color accentHover;
  final Color onAccent;
  final Color accentSoft;
  final Color bg;
  final Color surface;
  final Color surfaceRaised;
  final Color surfaceSunken;
  final Color surfaceInverse;
  final Color onInverse;
  final Color text;
  final Color textMuted;
  final Color textSubtle;
  final Color textDisabled;
  final Color link;
  final Color border;
  final Color borderStrong;
  final Color ring;
  final Color success;
  final Color successText;
  final Color successSoft;
  final Color warning;
  final Color warningText;
  final Color warningSoft;
  final Color danger;
  final Color dangerHover;
  final Color dangerText;
  final Color dangerSoft;
  final Color info;
  final Color infoText;
  final Color infoSoft;
  final Color purpleText;
  final Color purpleSoft;
  final Color overlay;

  static const FxSemanticColors light = FxSemanticColors(
    primary: FxPalette.blue900,
    primaryHover: FxPalette.blue800,
    primaryActive: FxPalette.navy950,
    onPrimary: FxPalette.white,
    secondary: FxPalette.blue500,
    secondaryHover: FxPalette.blue600,
    onSecondary: FxPalette.white,
    secondarySoft: FxPalette.blue50,
    accent: FxPalette.amber500,
    accentHover: FxPalette.amber600,
    onAccent: FxPalette.navy900,
    accentSoft: FxPalette.amber100,
    bg: FxPalette.gray50,
    surface: FxPalette.white,
    surfaceRaised: FxPalette.white,
    surfaceSunken: FxPalette.gray100,
    surfaceInverse: FxPalette.navy900,
    onInverse: FxPalette.gray50,
    text: FxPalette.navy900,
    textMuted: FxPalette.gray600,
    textSubtle: FxPalette.gray500,
    textDisabled: FxPalette.gray400,
    link: FxPalette.blue600,
    border: FxPalette.gray200,
    borderStrong: FxPalette.gray300,
    ring: FxPalette.blue500,
    success: FxPalette.green600,
    successText: FxPalette.green700,
    successSoft: FxPalette.green100,
    warning: FxPalette.amber500,
    warningText: FxPalette.orange700,
    warningSoft: FxPalette.amber100,
    danger: FxPalette.red600,
    dangerHover: FxPalette.red700,
    dangerText: FxPalette.red700,
    dangerSoft: FxPalette.red100,
    info: FxPalette.blue500,
    infoText: FxPalette.blue700,
    infoSoft: FxPalette.blue100,
    purpleText: FxPalette.purple700,
    purpleSoft: FxPalette.purple100,
    overlay: Color(0x8C0F172A),
  );

  static const FxSemanticColors dark = FxSemanticColors(
    primary: FxPalette.blue500,
    primaryHover: FxPalette.blue400,
    primaryActive: FxPalette.navy950,
    onPrimary: FxPalette.white,
    secondary: FxPalette.blue500,
    secondaryHover: FxPalette.blue600,
    onSecondary: FxPalette.white,
    secondarySoft: Color(0xFF14243F),
    accent: FxPalette.amber500,
    accentHover: FxPalette.amber600,
    onAccent: FxPalette.navy900,
    accentSoft: Color(0xFF3A2A08),
    bg: FxPalette.navy950,
    surface: FxPalette.navy900,
    surfaceRaised: FxPalette.navy800,
    surfaceSunken: Color(0xFF0B1120),
    surfaceInverse: FxPalette.navy900,
    onInverse: FxPalette.gray50,
    text: FxPalette.gray50,
    textMuted: Color(0xFFB6C2D4),
    textSubtle: Color(0xFF8B9BB4),
    textDisabled: Color(0xFF5B6B85),
    link: Color(0xFF93C5FD),
    border: Color(0xFF263247),
    borderStrong: Color(0xFF334155),
    ring: FxPalette.blue500,
    success: FxPalette.green600,
    successText: Color(0xFF4ADE80),
    successSoft: Color(0xFF0C2A17),
    warning: FxPalette.amber500,
    warningText: Color(0xFFFDBA74),
    warningSoft: Color(0xFF3A2607),
    danger: FxPalette.red600,
    dangerHover: FxPalette.red700,
    dangerText: Color(0xFFFCA5A5),
    dangerSoft: Color(0xFF3B1111),
    info: FxPalette.blue500,
    infoText: Color(0xFF93C5FD),
    infoSoft: Color(0xFF14243F),
    purpleText: Color(0xFFC4B5FD),
    purpleSoft: Color(0xFF2E1065),
    overlay: Color(0xA6000000),
  );

  @override
  FxSemanticColors copyWith() => this;

  @override
  FxSemanticColors lerp(ThemeExtension<FxSemanticColors>? other, double t) {
    if (other is! FxSemanticColors) return this;
    return t < 0.5 ? this : other;
  }
}

extension FxThemeContext on BuildContext {
  /// Semantic colours for the current theme, falling back to light outside the app theme (tests).
  FxSemanticColors get fx =>
      Theme.of(this).extension<FxSemanticColors>() ?? FxSemanticColors.light;
}

/// 4px spacing scale (`--space-*`).
class FxSpacing {
  FxSpacing._();
  static const double s0 = 0;
  static const double s1 = 4;
  static const double s2 = 8;
  static const double s3 = 12;
  static const double s4 = 16;
  static const double s5 = 20;
  static const double s6 = 24;
  static const double s8 = 32;
  static const double s10 = 40;
  static const double s12 = 48;
  static const double s16 = 64;
  static const double s20 = 80;
  static const double s24 = 96;

  /// Minimum tap target (`--touch-target`).
  static const double touchTarget = 44;
}

/// Corner radii (`--radius-*`). Inputs/buttons md, cards lg, modals xl, sheets 2xl.
class FxRadius {
  FxRadius._();
  static const double xs = 4;
  static const double sm = 6;
  static const double md = 10;
  static const double lg = 14;
  static const double xl = 20;
  static const double xxl = 28;
  static const double full = 9999;

  static BorderRadius get input => BorderRadius.circular(md);
  static BorderRadius get card => BorderRadius.circular(lg);
  static BorderRadius get modal => BorderRadius.circular(xl);
  static BorderRadius get sheet =>
      const BorderRadius.vertical(top: Radius.circular(xxl));
  static BorderRadius get pill => BorderRadius.circular(full);
}

/// Elevation (`--shadow-*`), rgb(15 23 42) based.
class FxShadows {
  FxShadows._();
  static const Color _ink = FxPalette.navy900;

  static final List<BoxShadow> xs = <BoxShadow>[
    BoxShadow(color: _ink.withValues(alpha: 0.05), offset: const Offset(0, 1), blurRadius: 2),
  ];
  static final List<BoxShadow> sm = <BoxShadow>[
    BoxShadow(color: _ink.withValues(alpha: 0.08), offset: const Offset(0, 1), blurRadius: 3),
    BoxShadow(color: _ink.withValues(alpha: 0.04), offset: const Offset(0, 1), blurRadius: 2),
  ];
  static final List<BoxShadow> md = <BoxShadow>[
    BoxShadow(color: _ink.withValues(alpha: 0.08), offset: const Offset(0, 4), blurRadius: 12),
    BoxShadow(color: _ink.withValues(alpha: 0.04), offset: const Offset(0, 2), blurRadius: 4),
  ];
  static final List<BoxShadow> lg = <BoxShadow>[
    BoxShadow(color: _ink.withValues(alpha: 0.12), offset: const Offset(0, 12), blurRadius: 32),
    BoxShadow(color: _ink.withValues(alpha: 0.05), offset: const Offset(0, 4), blurRadius: 8),
  ];
  static final List<BoxShadow> xl = <BoxShadow>[
    BoxShadow(color: _ink.withValues(alpha: 0.18), offset: const Offset(0, 24), blurRadius: 56),
  ];
  static final List<BoxShadow> focus = <BoxShadow>[
    BoxShadow(color: FxPalette.blue500.withValues(alpha: 0.35), spreadRadius: 3),
  ];
}

/// Motion (`--duration-*`, `--ease-*`). Animate opacity/transform only.
class FxMotion {
  FxMotion._();
  static const Duration fast = Duration(milliseconds: 120);
  static const Duration base = Duration(milliseconds: 180);
  static const Duration slow = Duration(milliseconds: 280);
  static const Curve easeStandard = Cubic(0.2, 0, 0, 1);
  static const Curve easeEmphasized = Cubic(0.3, 0, 0, 1);
  static const Curve easeExit = Cubic(0.4, 0, 1, 1);

  /// Returns [Duration.zero] when the OS asks for reduced motion.
  static Duration of(BuildContext context, Duration duration) =>
      MediaQuery.disableAnimationsOf(context) ? Duration.zero : duration;
}

/// Type scale (`--text-*`, `--leading-*`, `--tracking-*`). Sizes in logical px.
/// Font families are applied by the theme (Plus Jakarta Sans display, Inter body).
class FxTextStyles {
  FxTextStyles._();

  static const double xs = 12;
  static const double sm = 14;
  static const double base = 16;
  static const double lg = 18;
  static const double xl = 20;
  static const double xxl = 24;
  static const double xxxl = 30;
  static const double xxxxl = 36;
  static const double xxxxxl = 48;

  static const double leadingTight = 1.2;
  static const double leadingSnug = 1.35;
  static const double leadingNormal = 1.5;
  static const double leadingRelaxed = 1.65;

  static const double trackingTight = -0.02;
  static const double trackingWide = 0.04;

  static const FontWeight regular = FontWeight.w400;
  static const FontWeight medium = FontWeight.w500;
  static const FontWeight semibold = FontWeight.w600;
  static const FontWeight bold = FontWeight.w700;

  /// letterSpacing in Flutter is absolute, so em tracking is multiplied by size.
  static double tracking(double em, double size) => em * size;

  static TextStyle display(double size, {FontWeight weight = bold}) => TextStyle(
        fontSize: size,
        fontWeight: weight,
        height: leadingTight,
        letterSpacing: tracking(trackingTight, size),
      );

  static TextStyle body(double size, {FontWeight weight = regular, double height = leadingNormal}) =>
      TextStyle(fontSize: size, fontWeight: weight, height: height);

  static TextStyle caption({FontWeight weight = medium}) => TextStyle(
        fontSize: xs,
        fontWeight: weight,
        height: leadingSnug,
        letterSpacing: tracking(trackingWide, xs),
      );
}
