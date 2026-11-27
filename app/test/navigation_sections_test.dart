// 04-02 navigation sections: the role-section selection seam and its rendering.
// No Firebase, network or credentials are involved - only the shell callback,
// the section provider and the three dashboard bodies.
import 'package:educonnect/core/routing/adaptive_shell.dart';
import 'package:educonnect/core/routing/section_provider.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const List<AdaptiveDestination> demoDestinations = <AdaptiveDestination>[
    AdaptiveDestination(
      label: 'Users',
      icon: Icons.people_outline,
      selectedIcon: Icons.people,
    ),
    AdaptiveDestination(
      label: 'Classes',
      icon: Icons.class_outlined,
      selectedIcon: Icons.class_,
    ),
    AdaptiveDestination(
      label: 'Products',
      icon: Icons.inventory_2_outlined,
      selectedIcon: Icons.inventory_2,
    ),
    AdaptiveDestination(
      label: 'Overview',
      icon: Icons.insights_outlined,
      selectedIcon: Icons.insights,
    ),
  ];

  Future<void> pumpShell(
    WidgetTester tester, {
    required List<int> selected,
    double width = 599,
    List<bool>? multiPane,
  }) async {
    tester.view.physicalSize = Size(width, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.theme,
        home: AdaptiveShell(
          title: 'Admin',
          destinations: demoDestinations,
          bodyBuilder: (context, wide) {
            multiPane?.add(wide);
            return const SizedBox.shrink();
          },
          onSectionChanged: selected.add,
          onSignOut: () async {},
        ),
      ),
    );
  }

  test('roleSectionProvider is writable and observable without a BuildContext',
      () {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final observed = <int>[];
    final subscription = container.listen(
      roleSectionProvider,
      (_, value) => observed.add(value),
    );
    addTearDown(subscription.close);

    expect(container.read(roleSectionProvider), 0);
    container.read(roleSectionProvider.notifier).state = 3;
    expect(container.read(roleSectionProvider), 3);
    expect(observed, <int>[3]);
  });

  testWidgets('compact role taps report their index; Sign out reports none', (
    tester,
  ) async {
    final selected = <int>[];
    await pumpShell(tester, selected: selected, width: 599);

    for (final label in const <String>['Users', 'Classes', 'Products', 'Overview']) {
      await tester.tap(
        find.descendant(
          of: find.byType(NavigationBar),
          matching: find.text(label),
        ),
      );
      await tester.pumpAndSettle();
    }
    expect(selected, <int>[0, 1, 2, 3]);

    await tester.tap(
      find.descendant(
        of: find.byType(NavigationBar),
        matching: find.byIcon(Icons.logout),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text(kSignOutConfirmationCopy), findsOneWidget);
    expect(selected, <int>[0, 1, 2, 3]);
  });

  testWidgets('rail role taps report their index; Sign out reports none', (
    tester,
  ) async {
    final selected = <int>[];
    await pumpShell(tester, selected: selected, width: 1100);

    await tester.tap(
      find.descendant(
        of: find.byType(NavigationRail),
        matching: find.text('Overview'),
      ),
    );
    await tester.pumpAndSettle();
    expect(selected, <int>[3]);

    await tester.tap(
      find.descendant(
        of: find.byType(NavigationRail),
        matching: find.byIcon(Icons.logout),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text(kSignOutConfirmationCopy), findsOneWidget);
    expect(selected, <int>[3]);
  });

  testWidgets('600/840dp breakpoints and sign-out confirmation are unchanged', (
    tester,
  ) async {
    for (final width in const <double>[599, 600, 839, 1100]) {
      final selected = <int>[];
      final multiPane = <bool>[];
      await pumpShell(
        tester,
        selected: selected,
        width: width,
        multiPane: multiPane,
      );

      if (width < kCompactBreakpoint) {
        expect(find.byType(NavigationBar), findsOneWidget, reason: '$width');
        expect(find.byType(NavigationRail), findsNothing, reason: '$width');
      } else {
        expect(find.byType(NavigationBar), findsNothing, reason: '$width');
        expect(find.byType(NavigationRail), findsOneWidget, reason: '$width');
      }
      expect(
        multiPane.last,
        width >= kMultiPaneBreakpoint,
        reason: 'multiPane at $width',
      );

      final signOut = find.descendant(
        of: find.byType(width < kCompactBreakpoint ? NavigationBar : NavigationRail),
        matching: find.byIcon(Icons.logout),
      );
      await tester.tap(signOut);
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget, reason: '$width');
      expect(selected, isEmpty, reason: '$width');
      await tester.tap(find.widgetWithText(TextButton, 'Cancel'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing, reason: '$width');
    }
  });

  testWidgets('selected indicator stays accent and glyphs stay 48x48', (
    tester,
  ) async {
    final selected = <int>[];
    await pumpShell(tester, selected: selected, width: 599);

    final barTheme = tester.widget<NavigationBarTheme>(
      find.byType(NavigationBarTheme),
    );
    expect(barTheme.data.indicatorColor, AppTheme.accent);
    expect(
      find.byWidgetPredicate(
        (widget) =>
            widget is SizedBox && widget.width == 48 && widget.height == 48,
      ),
      findsWidgets,
    );

    await pumpShell(tester, selected: selected, width: 1100);
    final railTheme = tester.widget<NavigationRailTheme>(
      find.byType(NavigationRailTheme),
    );
    expect(railTheme.data.indicatorColor, AppTheme.accent);
  });
}
