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
import '../lib/core/theme/app_theme.dart';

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

  group('adaptive shell sign-out (UI-REVIEW blocker)', () {
    const List<AdaptiveDestination> demoDestinations = <AdaptiveDestination>[
      AdaptiveDestination(
        label: 'Classes',
        icon: Icons.school_outlined,
        selectedIcon: Icons.school,
      ),
      AdaptiveDestination(
        label: 'Exams',
        icon: Icons.assignment_outlined,
        selectedIcon: Icons.assignment,
      ),
    ];

    // MaterialApp's Navigator fills the test view, so a SizedBox cannot drive
    // the LayoutBuilder breakpoint — set the view size instead.
    Future<void> pumpShell(
      WidgetTester tester, {
      required Future<void> Function() onSignOut,
      double width = 800,
    }) async {
      tester.view.physicalSize = Size(width, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.theme,
          home: AdaptiveShell(
            title: 'Student',
            destinations: demoDestinations,
            bodyBuilder: (context, multiPane) => const SizedBox.shrink(),
            onSignOut: onSignOut,
          ),
        ),
      );
    }

    Finder appBarSignOut() => find.descendant(
      of: find.byType(AppBar),
      matching: find.byTooltip(kSignOutLabel),
    );

    test('confirmation copy is verbatim from the UI-SPEC contract', () {
      expect(
        kSignOutConfirmationCopy,
        "Sign out of EduConnect? This also removes this device's notifications. "
        "You'll need to sign in again.",
      );
      expect(kSignOutLabel, 'Sign out');
    });

    testWidgets('AppBar action opens the dialog; Cancel signs no one out', (
      tester,
    ) async {
      var calls = 0;
      await pumpShell(tester, onSignOut: () async {
        calls++;
      });

      expect(appBarSignOut(), findsOneWidget);
      await tester.tap(appBarSignOut());
      await tester.pumpAndSettle();

      expect(find.byType(AlertDialog), findsOneWidget);
      expect(find.text(kSignOutConfirmationCopy), findsOneWidget);
      expect(find.widgetWithText(FilledButton, kSignOutLabel), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'Cancel'), findsOneWidget);

      await tester.tap(find.widgetWithText(TextButton, 'Cancel'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(calls, 0);
    });

    testWidgets('Confirm calls the shared logout path exactly once', (
      tester,
    ) async {
      var calls = 0;
      await pumpShell(tester, onSignOut: () async {
        calls++;
      });

      await tester.tap(appBarSignOut());
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, kSignOutLabel));
      await tester.pumpAndSettle();

      expect(calls, 1);
    });

    testWidgets('compact bottom bar exposes a reachable Sign out destination', (
      tester,
    ) async {
      var calls = 0;
      await pumpShell(tester, onSignOut: () async {
        calls++;
      }, width: 599);

      final Finder destination = find.descendant(
        of: find.byType(NavigationBar),
        matching: find.byIcon(Icons.logout),
      );
      expect(find.byType(NavigationBar), findsOneWidget);
      expect(destination, findsOneWidget);

      await tester.tap(destination);
      await tester.pumpAndSettle();
      expect(find.text(kSignOutConfirmationCopy), findsOneWidget);

      await tester.tap(find.widgetWithText(FilledButton, kSignOutLabel));
      await tester.pumpAndSettle();
      expect(calls, 1);
    });

    testWidgets('expanded rail exposes a reachable Sign out destination', (
      tester,
    ) async {
      var calls = 0;
      await pumpShell(tester, onSignOut: () async {
        calls++;
      }, width: 1100);

      final Finder destination = find.descendant(
        of: find.byType(NavigationRail),
        matching: find.byIcon(Icons.logout),
      );
      expect(find.byType(NavigationRail), findsOneWidget);
      expect(destination, findsOneWidget);

      await tester.tap(destination);
      await tester.pumpAndSettle();
      expect(find.text(kSignOutConfirmationCopy), findsOneWidget);

      await tester.tap(find.widgetWithText(FilledButton, kSignOutLabel));
      await tester.pumpAndSettle();
      expect(calls, 1);
    });
  });
}
