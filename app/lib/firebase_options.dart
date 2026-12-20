// PLACEHOLDER Firebase configuration — Phase 1 scaffold only.
// Regenerate this file with `flutterfire configure` against the developer's
// OWN Firebase project. Never commit real API keys, sender IDs, app IDs or
// project IDs: this checkout must contain only demo/PLACEHOLDER values.
// Real generated output stays local and untracked.
import 'package:firebase_core/firebase_core.dart' show FirebaseOptions;
import 'package:flutter/foundation.dart'
    show defaultTargetPlatform, kIsWeb, TargetPlatform;

class DefaultFirebaseOptions {
  static FirebaseOptions get currentPlatform {
    if (kIsWeb) return web;
    switch (defaultTargetPlatform) {
      case TargetPlatform.android:
        return android;
      case TargetPlatform.iOS:
        return ios;
      case TargetPlatform.macOS:
        return macos;
      case TargetPlatform.windows:
        return windows;
      case TargetPlatform.linux:
        return linux;
      default:
        throw UnsupportedError(
          'DefaultFirebaseOptions are not configured for $defaultTargetPlatform.',
        );
    }
  }

  static const FirebaseOptions web = FirebaseOptions(
    apiKey: 'AIzaSyDrpxs4SikDBBXf82xDKdOdsEkUt_2cJTg',
    appId: '1:724363891337:web:1a4f88139e3927ed6dec58',
    messagingSenderId: '724363891337',
    projectId: 'teaching-1200',
    authDomain: 'teaching-1200.firebaseapp.com',
    storageBucket: 'teaching-1200.firebasestorage.app',
  );

  static const FirebaseOptions android = FirebaseOptions(
    apiKey: 'PLACEHOLDER_ANDROID_API_KEY',
    appId: 'PLACEHOLDER_ANDROID_APP_ID',
    messagingSenderId: 'PLACEHOLDER_SENDER_ID',
    projectId: 'demo-educonnect',
    storageBucket: 'PLACEHOLDER_ANDROID_STORAGE_BUCKET',
  );

  static const FirebaseOptions ios = FirebaseOptions(
    apiKey: 'PLACEHOLDER_IOS_API_KEY',
    appId: 'PLACEHOLDER_IOS_APP_ID',
    messagingSenderId: 'PLACEHOLDER_SENDER_ID',
    projectId: 'demo-educonnect',
    storageBucket: 'PLACEHOLDER_IOS_STORAGE_BUCKET',
  );

  static const FirebaseOptions macos = FirebaseOptions(
    apiKey: 'PLACEHOLDER_MACOS_API_KEY',
    appId: 'PLACEHOLDER_MACOS_APP_ID',
    messagingSenderId: 'PLACEHOLDER_SENDER_ID',
    projectId: 'demo-educonnect',
    storageBucket: 'PLACEHOLDER_MACOS_STORAGE_BUCKET',
  );

  static const FirebaseOptions windows = FirebaseOptions(
    apiKey: 'PLACEHOLDER_WINDOWS_API_KEY',
    appId: 'PLACEHOLDER_WINDOWS_APP_ID',
    messagingSenderId: 'PLACEHOLDER_SENDER_ID',
    projectId: 'demo-educonnect',
    storageBucket: 'PLACEHOLDER_WINDOWS_STORAGE_BUCKET',
  );

  static const FirebaseOptions linux = FirebaseOptions(
    apiKey: 'PLACEHOLDER_LINUX_API_KEY',
    appId: 'PLACEHOLDER_LINUX_APP_ID',
    messagingSenderId: 'PLACEHOLDER_SENDER_ID',
    projectId: 'demo-educonnect',
    storageBucket: 'PLACEHOLDER_LINUX_STORAGE_BUCKET',
  );
}
