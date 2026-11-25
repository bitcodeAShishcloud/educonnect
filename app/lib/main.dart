// EduConnect bootstrap entry point.
// Firebase is initialized before the Riverpod scope so no widget can read auth
// state until the Firebase app exists. The Material 3 shell uses the approved
// token mapping in core/theme/app_theme.dart (D-09).
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/auth/auth_gate.dart';
import 'core/auth/claims_refresh_observer.dart';
import 'core/theme/app_theme.dart';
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
    return MaterialApp(
      title: 'EduConnect',
      useMaterial3: true,
      theme: AppTheme.theme,
      // The lifecycle observer sits above the auth gate so a role change is
      // picked up on foreground resume for the whole app lifetime (AUTH-03).
      home: const ClaimsRefreshObserver(child: AuthGate()),
    );
  }
}
