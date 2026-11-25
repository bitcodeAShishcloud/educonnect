// EduConnect bootstrap entry point.
// Firebase is initialized before the Riverpod scope so no widget can read auth
// state until the Firebase app exists. The Material 3 shell is defined here;
// the approved token mapping lives in core/theme/app_theme.dart (plan 03-01 T3).
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/auth/auth_gate.dart';
import 'firebase_options.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
  runApp(const ProviderScope(child: EduConnectApp()));
}

class EduConnectApp extends StatelessWidget {
  const EduConnectApp({super.key});

  @override
  Widget build(BuildContext context) {
    // Inline tokens mirror the approved UI-SPEC; Task 3 extracts these into
    // AppTheme.theme so there is a single source of truth for the palette.
    final colorScheme = ColorScheme.fromSeed(
      seedColor: const Color(0xFF0D47A1),
      primary: const Color(0xFF0D47A1),
      surface: const Color(0xFFFFFFFF),
      error: const Color(0xFFB3261E),
    );

    return MaterialApp(
      title: 'EduConnect',
      useMaterial3: true,
      theme: ThemeData(useMaterial3: true, colorScheme: colorScheme),
      home: const AuthGate(),
    );
  }
}
