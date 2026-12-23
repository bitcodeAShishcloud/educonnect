// 04-02 navigation sections: the role-section selection seam and its rendering.
// No Firebase, network or credentials are involved - only the shell callback,
// the section provider and the three dashboard bodies.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/auth/auth_providers.dart';
import 'package:educonnect/core/routing/adaptive_shell.dart';
import 'package:educonnect/core/routing/app_router.dart';
import 'package:educonnect/core/routing/section_provider.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/classes_screen.dart';
import 'package:educonnect/features/admin/products_screen.dart';
import 'package:educonnect/features/admin/users_screen.dart';
import 'package:educonnect/features/dashboard/admin_dashboard.dart';
import 'package:educonnect/features/student/home_screen.dart';
import 'package:educonnect/shared/widgets/empty_state.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

class _StubClient extends http.BaseClient {
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final path = request.url.path;
    final body = path.endsWith('/admin/dashboard')
        ? '{"users":12,"meetings":0,"exams":7}'
        : '{"items":[],"has_more":false,"next_cursor":null}';
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(body)]),
      200,
      request: request,
    );
  }
}

Future<void> pumpRoleRouter(
  WidgetTester tester, {
  required String role,
  double width = 599,
}) async {
  tester.view.physicalSize = Size(width, 800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final apiClient = ApiClient(
    baseUrl: 'http://localhost:5001',
    httpClient: _StubClient(),
    getIdToken: () async => 'test-token',
  );
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        apiClientProvider.overrideWithValue(apiClient),
        authStateProvider.overrideWith((ref) => Stream<User?>.value(null)),
      ],
      child: MaterialApp(
        theme: AppTheme.theme,
        home: RoleRouter(role: role),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Finder roleNav(WidgetTester tester) => find.byType(
  tester.view.physicalSize.width < kCompactBreakpoint
      ? NavigationBar
      : NavigationRail,
);

Finder sectionHeading(String label) => find.descendant(
  of: find.byType(AdminDashboard),
  matching: find.text(label),
);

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

  testWidgets('Overview renders the three metric cards at both breakpoints', (
    tester,
  ) async {
    for (final width in const <double>[599, 600, 840, 1100]) {
      await pumpRoleRouter(tester, role: 'admin', width: width);

      await tester.tap(
        find.descendant(
          of: roleNav(tester),
          matching: find.text('Overview'),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Total users'), findsOneWidget, reason: '$width');
      expect(find.text('Total meetings'), findsOneWidget, reason: '$width');
      expect(find.text('Total exams'), findsOneWidget, reason: '$width');
      expect(find.text('12'), findsOneWidget, reason: '$width');
      expect(find.text('0'), findsOneWidget, reason: '$width');
      expect(find.text('7'), findsOneWidget, reason: '$width');
      expect(
        ProviderScope.containerOf(tester.element(find.byType(RoleRouter)))
            .read(roleSectionProvider),
        3,
        reason: 'the destination wrote the provider at $width',
      );
    }
  });

  testWidgets('Users, Classes and Products render their real screens', (
    tester,
  ) async {
    await pumpRoleRouter(tester, role: 'admin', width: 599);

    await tester.tap(
      find.descendant(of: roleNav(tester), matching: find.text('Users')),
    );
    await tester.pumpAndSettle();
    expect(find.byType(UsersScreen), findsOneWidget);
    expect(find.text('Total users'), findsNothing);

    await tester.tap(
      find.descendant(of: roleNav(tester), matching: find.text('Classes')),
    );
    await tester.pumpAndSettle();
    expect(find.byType(ClassesScreen), findsOneWidget);
    expect(find.text('Total users'), findsNothing);

    await tester.tap(
      find.descendant(of: roleNav(tester), matching: find.text('Products')),
    );
    await tester.pumpAndSettle();

    expect(sectionHeading('Products'), findsOneWidget);
    expect(find.byType(ProductsScreen), findsOneWidget);
    expect(find.text(kAdminProductsEmptyBody), findsOneWidget);
    expect(find.text('Total users'), findsNothing);
  });

  testWidgets('teacher and student dashboards still render their content', (
    tester,
  ) async {
    // 04-06 replaced the teacher placeholder with the live Meetings surface.
    await pumpRoleRouter(tester, role: 'teacher', width: 599);
    expect(find.text('Teacher'), findsOneWidget);
    expect(find.text('Meetings'), findsWidgets);
    expect(
      find.widgetWithText(FilledButton, 'Schedule Meeting'),
      findsOneWidget,
    );

    // 04-09 replaced the student placeholder with the four-section home.
    await pumpRoleRouter(tester, role: 'student', width: 599);
    expect(find.text('Student · student'), findsOneWidget);
    expect(find.byType(StudentHomeScreen), findsOneWidget);
    expect(find.text(kStudentClassesHeading), findsWidgets);
    // 04-10: the Meetings destination now also reaches the home surface, so
    // scope the Exams heading to that surface — the nav destination also
    // carries the same label.
    expect(
      find.descendant(
        of: find.byType(StudentHomeScreen),
        matching: find.text(kStudentExamsHeading),
      ),
      findsOneWidget,
    );
  });

  testWidgets('sign-out confirmation never changes the visible section', (
    tester,
  ) async {
    await pumpRoleRouter(tester, role: 'admin', width: 599);
    await tester.tap(
      find.descendant(of: roleNav(tester), matching: find.text('Overview')),
    );
    await tester.pumpAndSettle();
    expect(find.text('Total users'), findsOneWidget);

    await tester.tap(
      find.descendant(of: roleNav(tester), matching: find.byIcon(Icons.logout)),
    );
    await tester.pumpAndSettle();
    expect(find.text(kSignOutConfirmationCopy), findsOneWidget);

    await tester.tap(find.widgetWithText(TextButton, 'Cancel'));
    await tester.pumpAndSettle();
    expect(find.text('Total users'), findsOneWidget);
    expect(find.byType(EmptyState), findsNothing);
  });
}
