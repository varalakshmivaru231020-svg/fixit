import 'package:flutter/material.dart';

/// FixiT design tokens. Mirrors packages/design-tokens/src/tokens.css and index.ts exactly.
/// Layer 1: primitives ([FxPalette]). Layer 2: semantic aliases ([FxColors]).
/// Widgets consume semantic tokens only. Never write a raw hex colour in a widget.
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

/// Semantic colour tokens (light theme).
class FxColors {
  FxColors._();

  static const Color primary = FxPalette.blue900;
  static const Color primaryHover = FxPalette.blue800;
  static const Color primaryActive = FxPalette.navy950;
  static const Color white = FxPalette.white;
  static const Color onPrimary = FxPalette.white;
  static const Color secondary = FxPalette.blue500;
  static const Color secondaryHover = FxPalette.blue600;
  static const Color onSecondary = FxPalette.white;
  static const Color secondarySoft = FxPalette.blue50;
  static const Color accent = FxPalette.amber500;
  static const Color accentHover = FxPalette.amber600;
  static const Color onAccent = FxPalette.navy900;
  static const Color accentSoft = FxPalette.amber100;
  static const Color bg = FxPalette.gray50;
  static const Color surface = FxPalette.white;
  static const Color surfaceRaised = FxPalette.white;
  static const Color surfaceSunken = FxPalette.gray100;
  static const Color surfaceInverse = FxPalette.navy900;
  static const Color onInverse = FxPalette.gray50;
  static const Color text = FxPalette.navy900;
  static const Color textMuted = FxPalette.gray600;
  static const Color textSubtle = FxPalette.gray500;
  static const Color textDisabled = FxPalette.gray400;
  static const Color link = FxPalette.blue600;
  static const Color border = FxPalette.gray200;
  static const Color borderStrong = FxPalette.gray300;
  static const Color ring = FxPalette.blue500;
  static const Color success = FxPalette.green600;
  static const Color successText = FxPalette.green700;
  static const Color successSoft = FxPalette.green100;
  static const Color warning = FxPalette.amber500;
  static const Color warningText = FxPalette.orange700;
  static const Color warningSoft = FxPalette.amber100;
  static const Color danger = FxPalette.red600;
  static const Color dangerHover = FxPalette.red700;
  static const Color dangerText = FxPalette.red700;
  static const Color dangerSoft = FxPalette.red100;
  static const Color info = FxPalette.blue500;
  static const Color infoText = FxPalette.blue700;
  static const Color infoSoft = FxPalette.blue100;
  static const Color overlay = Color(0x8C0F172A); // rgb(15 23 42 / 0.55)

  /// Text colours used on top of [surfaceInverse] (dark navy cards).
  static const Color onInverseMuted = Color(0xFFB6C2D4);
  static const Color onInverseSubtle = Color(0xFF8B9BB4);
  static const Color inverseBorder = Color(0xFF263247);
}

/// Categorical chart palette from index.ts: ordered for max separation, all >= 3:1 on white.
class FxChart {
  FxChart._();
  static const List<Color> palette = <Color>[
    Color(0xFF0A2A6B),
    Color(0xFF2563EB),
    Color(0xFFF59E0B),
    Color(0xFF0E7490),
    Color(0xFF6D28D9),
    Color(0xFF16A34A),
    Color(0xFFC2410C),
  ];
}

/// Type scale (px). 12 is for captions only, never body.
class FxText {
  FxText._();
  static const double xs = 12;
  static const double sm = 14;
  static const double base = 16;
  static const double lg = 18;
  static const double xl = 20;
  static const double xl2 = 24;
  static const double xl3 = 30;
  static const double xl4 = 36;
  static const double xl5 = 48;
  static const double leadingTight = 1.2;
  static const double leadingSnug = 1.35;
  static const double leadingNormal = 1.5;
  static const double leadingRelaxed = 1.65;
  static const double trackingTight = -0.32; // -0.02em at 16px
  static const double trackingWide = 0.48; // 0.04em at 12px
}

/// Spacing scale (4px base).
class FxSpace {
  FxSpace._();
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
}

/// Radius tokens: inputs/buttons md, cards lg, modals xl, sheets 2xl.
class FxRadius {
  FxRadius._();
  static const double xs = 4;
  static const double sm = 6;
  static const double md = 10;
  static const double lg = 14;
  static const double xl = 20;
  static const double xl2 = 28;
  static const double full = 9999;

  static BorderRadius get input => BorderRadius.circular(md);
  static BorderRadius get card => BorderRadius.circular(lg);
  static BorderRadius get modal => BorderRadius.circular(xl);
  static BorderRadius get sheet => const BorderRadius.vertical(top: Radius.circular(xl2));
  static BorderRadius get pill => BorderRadius.circular(full);
}

/// Elevation tokens.
class FxShadow {
  FxShadow._();
  static const Color _ink = FxPalette.navy900;

  static List<BoxShadow> get xs => <BoxShadow>[
        BoxShadow(color: _ink.withValues(alpha: 0.05), offset: const Offset(0, 1), blurRadius: 2),
      ];
  static List<BoxShadow> get sm => <BoxShadow>[
        BoxShadow(color: _ink.withValues(alpha: 0.08), offset: const Offset(0, 1), blurRadius: 3),
        BoxShadow(color: _ink.withValues(alpha: 0.04), offset: const Offset(0, 1), blurRadius: 2),
      ];
  static List<BoxShadow> get md => <BoxShadow>[
        BoxShadow(color: _ink.withValues(alpha: 0.08), offset: const Offset(0, 4), blurRadius: 12),
        BoxShadow(color: _ink.withValues(alpha: 0.04), offset: const Offset(0, 2), blurRadius: 4),
      ];
  static List<BoxShadow> get lg => <BoxShadow>[
        BoxShadow(color: _ink.withValues(alpha: 0.12), offset: const Offset(0, 12), blurRadius: 32),
        BoxShadow(color: _ink.withValues(alpha: 0.05), offset: const Offset(0, 4), blurRadius: 8),
      ];
  static List<BoxShadow> get xl => <BoxShadow>[
        BoxShadow(color: _ink.withValues(alpha: 0.18), offset: const Offset(0, 24), blurRadius: 56),
      ];
}

/// Motion tokens. Animate opacity/transform only.
class FxMotion {
  FxMotion._();
  static const Duration fast = Duration(milliseconds: 120);
  static const Duration base = Duration(milliseconds: 180);
  static const Duration slow = Duration(milliseconds: 280);
  static const Curve standard = Cubic(0.2, 0, 0, 1);
  static const Curve emphasized = Cubic(0.3, 0, 0, 1);
  static const Curve exit = Cubic(0.4, 0, 1, 1);

  /// Honour reduced-motion: returns zero duration when the OS asks for it.
  static Duration respect(BuildContext context, Duration d) =>
      MediaQuery.of(context).disableAnimations ? Duration.zero : d;
}

/// Layout tokens.
class FxLayout {
  FxLayout._();
  static const double touchTarget = 44;
  static const double topbarHeight = 64;
  static const double containerMax = 1280;
}
