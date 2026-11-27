// Material 3 token mapping from the approved Phase 3 UI-SPEC (D-09).
// 60/30/10 split: white dominant, #E8F0FE secondary, #0D47A1 accent.
// The accent is reserved for the Sign In fill, selected nav indicator/icon,
// focused field border, primary dialog action and progress indicator — never
// for body text or decoration. Only weights 400 and 600 are declared.
import 'package:flutter/material.dart';

class AppTheme {
  static const Color accent = Color(0xFF0D47A1);
  static const Color container = Color(0xFFE8F0FE);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color destructive = Color(0xFFB3261E);

  // Spacing scale — 8-point multiples only (4/8/16/24/32/48/64 dp).
  static const double spaceXs = 4;
  static const double spaceSm = 8;
  static const double spaceMd = 16;
  static const double spaceLg = 24;
  static const double spaceXl = 32;
  static const double space2Xl = 48;
  static const double space3Xl = 64;

  // Approved type scale (04-UI-SPEC.md): only 400/600 weights and
  // 16/14/20/28px sizes. Several screens reference the M3 roles
  // `headlineSmall` and `bodyMedium`, which were never mapped here and fell
  // back to 24/400 and 14/400 — outside the declared scale. Map those roles
  // onto the approved tokens so every rendered surface stays in-scale without
  // giving any screen a second, divergent type system.
  static const TextStyle _bodyToken = TextStyle(
    fontSize: 16,
    fontWeight: FontWeight.w400,
    height: 1.5,
  );
  static const TextStyle _labelToken = TextStyle(
    fontSize: 14,
    fontWeight: FontWeight.w600,
    height: 1.4,
  );
  static const TextStyle _headingToken = TextStyle(
    fontSize: 20,
    fontWeight: FontWeight.w600,
    height: 1.3,
  );
  static const TextStyle _displayToken = TextStyle(
    fontSize: 28,
    fontWeight: FontWeight.w600,
    height: 1.2,
  );

  static ThemeData get theme {
    final colorScheme = ColorScheme.fromSeed(
      seedColor: accent,
      primary: accent,
      onPrimary: surface,
      primaryContainer: container,
      secondaryContainer: container,
      surface: surface,
      error: destructive,
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: surface,
      textTheme: const TextTheme(
        bodyLarge: _bodyToken,
        // Unmapped M3 roles used by Phase 4 screens resolve to the same
        // approved tokens: body copy is 16/400, titles are 20/600.
        bodyMedium: _bodyToken,
        labelLarge: _labelToken,
        titleLarge: _headingToken,
        headlineSmall: _headingToken,
        displaySmall: _displayToken,
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: accent,
          foregroundColor: surface,
          minimumSize: const Size(48, 48),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        // Material 3 defaults TextButton to a 40dp hit region. Contract line 45
        // requires >=48x48dp for every tappable element, including secondary
        // text actions; widget-level styles may still override foregroundColor.
        style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: container,
        indicatorColor: container,
        iconTheme: WidgetStateProperty.resolveWith<IconThemeData>((states) {
          if (states.contains(WidgetState.selected)) {
            return const IconThemeData(color: accent);
          }
          return const IconThemeData(color: Colors.black87);
        }),
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(color: accent),
    );
  }
}
