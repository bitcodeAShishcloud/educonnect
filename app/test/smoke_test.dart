// Phase 1 scaffold smoke test: the bootstrap entry point must be importable
// without generated Firebase platform config.
import 'package:educonnect/main.dart' as app;
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('scaffold entry point is importable', () {
    expect(app.main, isA<Function>());
  });
}
