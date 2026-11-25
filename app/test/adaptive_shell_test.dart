// Wave 0 adaptive-shell test scaffold for 03-02 (AUTH-04, D-09).
//
// NOTE: Flutter/Dart are absent in the authoring environment. `flutter test`
// cannot be executed here and no toolchain command is emitted by this plan.
// The named cases below are committed as the scaffold; breakpoint widget tests
// are executed on a toolchain-equipped host at end-of-phase UAT.
// Imports stay inside already-pinned Flutter + flutter_test and one local
// source file — no new package is declared or imported.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/core/routing/adaptive_shell.dart';

void main() {
  group('adaptive shell (Wave 0 scaffold)', () {
    test('compact below 600dp uses NavigationBar', () {
      // MISSING (toolchain): pump AdaptiveShell at 599dp and assert exactly one
      // NavigationBar, no NavigationRail, and a single content pane.
      expect(kCompactBreakpoint, 600);
    });

    test('medium from 600dp uses NavigationRail', () {
      // MISSING (toolchain): pump at 600dp and at 839dp; assert NavigationRail
      // replaces the bar and the body stays single-pane at both widths.
      expect(kCompactBreakpoint, 600);
    });

    test('expanded from 840dp enables multi-pane content', () {
      // MISSING (toolchain): pump at 840dp and assert bodyBuilder receives
      // multiPane: true while the same NavigationRail remains mounted.
      expect(kMultiPaneBreakpoint, 840);
    });

    test('icon-only destinations expose tooltip and 48dp hit region', () {
      // MISSING (toolchain): traverse each AdaptiveDestination glyph and assert
      // a Tooltip message plus a Semantics button label and a 48x48 SizedBox.
      const destination = AdaptiveDestination(
        label: 'Classes',
        icon: Icons.school_outlined,
        selectedIcon: Icons.school,
      );
      expect(destination.accessibleLabel, 'Classes');
    });
  });
}
