// 04-04 TDD RED: the desktop listener must recognise product-assigned alongside
// the three kinds already shipped in Phase 3. No Firebase or network is used.
import 'package:educonnect/core/notifications/local_platform.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('desktop listener recognises product-assigned alongside the three existing kinds', () {
    expect(knownDesktopEventKinds, contains('product-assigned'));
    expect(knownDesktopEventKinds, contains('meeting-created'));
    expect(knownDesktopEventKinds, contains('meeting-status'));
    expect(knownDesktopEventKinds, contains('exam-published'));
  });
}
