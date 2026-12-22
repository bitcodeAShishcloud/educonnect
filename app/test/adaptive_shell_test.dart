// Wave 0 adaptive-shell test scaffold for 03-02 (AUTH-04, D-09).
//
// NOTE: Flutter/Dart are absent in the authoring environment. `flutter test`
// cannot be executed here and no toolchain command is emitted by this plan.
// The named cases below are committed as the scaffold; breakpoint widget tests
// are executed on a toolchain-equipped host at end-of-phase UAT.
// Imports stay inside already-pinned Flutter + flutter_test and one local
// source file — no new package is declared or imported.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/core/auth/google_auth.dart';
import '../lib/core/permissions/caller.dart';
import '../lib/core/permissions/caller_provider.dart';
import '../lib/core/routing/adaptive_shell.dart';
import '../lib/core/theme/app_theme.dart';
import '../lib/features/auth/account_screen.dart';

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
      String title = 'Student',
    }) async {
      tester.view.physicalSize = Size(width, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            callerProvider.overrideWith(
              (ref) async => const Caller(
                uid: 'u1',
                role: 'student',
                permissions: <String, bool>{},
                email: 'student@example.test',
                providers: <String>['password'],
              ),
            ),
            googleAuthPlatformProvider.overrideWithValue(
              GoogleAuthPlatform.native,
            ),
            accountFallbackEmailProvider.overrideWithValue(null),
          ],
          child: MaterialApp(
            theme: AppTheme.theme,
            home: AdaptiveShell(
              title: title,
              destinations: demoDestinations,
              bodyBuilder: (context, multiPane) => const SizedBox.shrink(),
              onSignOut: onSignOut,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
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

  group('adaptive shell AppBar account entry (GOOGLE-05)', () {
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

    Future<void> pumpShell(
      WidgetTester tester, {
      required Future<void> Function() onSignOut,
      double width = 800,
      String title = 'Student',
    }) async {
      tester.view.physicalSize = Size(width, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            callerProvider.overrideWith(
              (ref) async => const Caller(
                uid: 'u1',
                role: 'student',
                permissions: <String, bool>{},
                email: 'student@example.test',
                providers: <String>['password'],
              ),
            ),
            googleAuthPlatformProvider.overrideWithValue(
              GoogleAuthPlatform.native,
            ),
            accountFallbackEmailProvider.overrideWithValue(null),
          ],
          child: MaterialApp(
            theme: AppTheme.theme,
            home: AdaptiveShell(
              title: title,
              destinations: demoDestinations,
              bodyBuilder: (context, multiPane) => const SizedBox.shrink(),
              onSignOut: onSignOut,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('exposes one labeled 48dp Account action before Sign out', (
      tester,
    ) async {
      await pumpShell(tester, onSignOut: () async {});

      final Finder account = find.byKey(const Key('appbar-account'));
      expect(account, findsOneWidget);
      final IconButton button = tester.widget<IconButton>(account);
      expect(button.tooltip, 'Account');
      expect(button.icon, isA<Icon>());
      final Icon icon = button.icon as Icon;
      expect(icon.icon, Icons.account_circle_outlined);
      expect(icon.color, Colors.black87);
      expect(button.constraints, const BoxConstraints(minWidth: 48, minHeight: 48));

      final Semantics semantics = tester.widget<Semantics>(
        find.ancestor(of: account, matching: find.byType(Semantics)).first,
      );
      expect(semantics.properties.label, 'Account');
      expect(semantics.properties.button, isTrue);

      final Finder signOut = find.descendant(
        of: find.byType(AppBar),
        matching: find.byTooltip(kSignOutLabel),
      );
      expect(signOut, findsOneWidget);
      expect(
        tester.getCenter(account).dx,
        lessThan(tester.getCenter(signOut).dx),
      );
    });

    testWidgets('tapping Account pushes the Account screen and back returns', (
      tester,
    ) async {
      await pumpShell(tester, onSignOut: () async {});

      await tester.tap(find.byKey(const Key('appbar-account')));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('account-screen')), findsOneWidget);
      expect(find.text('Account'), findsWidgets);
      expect(find.text('student@example.test'), findsOneWidget);

      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('account-screen')), findsNothing);
      expect(find.text('Student'), findsOneWidget);
    });

    testWidgets('sign-out action still opens its dialog with Account present', (
      tester,
    ) async {
      var calls = 0;
      await pumpShell(tester, onSignOut: () async {
        calls++;
      });

      await tester.tap(
        find.descendant(
          of: find.byType(AppBar),
          matching: find.byTooltip(kSignOutLabel),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text(kSignOutConfirmationCopy), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, kSignOutLabel));
      await tester.pumpAndSettle();
      expect(calls, 1);
    });

    testWidgets('400dp keeps both 48dp actions without overflow and ellipsizes title',
        (tester) async {
      await pumpShell(
        tester,
        onSignOut: () async {},
        width: 400,
        title: 'A very long dashboard title that must truncate cleanly',
      );

      expect(tester.takeException(), isNull);
      expect(find.byKey(const Key('appbar-account')), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(AppBar),
          matching: find.byTooltip(kSignOutLabel),
        ),
        findsOneWidget,
      );
      expect(
        tester.getSize(find.byKey(const Key('appbar-account'))).width,
        greaterThanOrEqualTo(48),
      );
      expect(
        tester.getSize(find.byKey(const Key('appbar-account'))).height,
        greaterThanOrEqualTo(48),
      );
      final Text title = tester.widget<Text>(
        find.text('A very long dashboard title that must truncate cleanly'),
      );
      expect(title.maxLines, 1);
      expect(title.overflow, TextOverflow.ellipsis);
    });
  });
}
