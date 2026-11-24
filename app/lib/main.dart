// EduConnect bootstrap entry point (Phase 1 scaffold).
// Firebase initialization, Riverpod wiring and the Material 3 app shell are
// deliberately deferred to Phase 3. Keeping this file free of Firebase calls
// lets it compile before any generated platform config exists.
import 'package:flutter/widgets.dart';

void main() {
  runApp(const SizedBox.shrink());
}
