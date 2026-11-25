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
        bodyLarge: TextStyle(
          fontSize: 16,
          fontWeight: FontWeight.w400,
          height: 1.5,
        ),
        labelLarge: TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w600,
          height: 1.4,
        ),
        titleLarge: TextStyle(
          fontSize: 20,
          fontWeight: FontWeight.w600,
          height: 1.3,
        ),
        displaySmall: TextStyle(
          fontSize: 28,
          fontWeight: FontWeight.w600,
          height: 1.2,
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: accent,
          foregroundColor: surface,
          minimumSize: const Size(48, 48),
        ),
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
