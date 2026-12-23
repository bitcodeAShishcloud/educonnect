// 04-04 TDD: server-side product assignment push and the Products UI.
// No Firebase, network or credentials — a recording http.Client is injected.
import 'dart:async';
import 'dart:convert';

import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/notifications/local_platform.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/features/admin/products_screen.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

class _Recorded {
  _Recorded(this.method, this.path, this.body);

  final String method;
  final String path;
  final String? body;
}

const String _emptyPage =
    '{"items":[],"has_more":false,"next_cursor":null}';

class _StubClient extends http.BaseClient {
  _StubClient({
    this.listBody = _emptyPage,
    this.listStatus = 200,
    this.pendingList = false,
  });

  final String listBody;
  final int listStatus;
  final bool pendingList;
  final List<_Recorded> requests = <_Recorded>[];

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : null;
    requests.add(_Recorded(request.method, request.url.path, body));

    final isList = request.method == 'GET' && request.url.path.endsWith('/admin/users');
    if (isList && pendingList) {
      return Completer<http.StreamedResponse>().future;
    }
    final status = isList ? listStatus : 200;
    final payload = isList ? listBody : '{}';
    return http.StreamedResponse(
      Stream<List<int>>.fromIterable(<List<int>>[utf8.encode(payload)]),
      status,
      request: request,
    );
  }
}

Future<_StubClient> pumpProducts(
  WidgetTester tester, {
  _StubClient? client,
  bool settle = true,
}) async {
  final stub = client ?? _StubClient();
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        apiClientProvider.overrideWithValue(
          ApiClient(
            baseUrl: 'http://localhost:5001',
            httpClient: stub,
            getIdToken: () async => 'test-token',
          ),
        ),
      ],
      child: MaterialApp(
        theme: AppTheme.theme,
        home: const Scaffold(body: ProductsScreen()),
      ),
    ),
  );
  if (settle) await tester.pumpAndSettle();
  return stub;
}

void main() {
  const assigned = '{"items":['
      '{"uid":"u1","email":"ada@example.test","role":"student",'
      '"assigned_products":["Algebra Course"]}'
      '],"has_more":false,"next_cursor":null}';

  test('desktop listener recognises product-assigned alongside the three existing kinds', () {
    expect(knownDesktopEventKinds, contains('product-assigned'));
    expect(knownDesktopEventKinds, contains('meeting-created'));
    expect(knownDesktopEventKinds, contains('meeting-status'));
    expect(knownDesktopEventKinds, contains('exam-published'));
  });

  test('all four kinds produce real desktop copy from whitelisted data only', () {
    final product = desktopEventCopyFor('product-assigned', const <String, dynamic>{});
    expect(product.title, 'New product assigned');
    expect(product.body, contains('Open EduConnect'));

    final created = desktopEventCopyFor('meeting-created', const <String, dynamic>{
      'joinUrl': 'https://meet.jit.si/secret-room',
    });
    expect(created.title, 'New live class');
    expect(created.body, contains('https://meet.jit.si/secret-room'));

    final status = desktopEventCopyFor('meeting-status', const <String, dynamic>{});
    expect(status.title, 'Live class update');
    expect(status.body, contains('Open EduConnect'));

    final exam = desktopEventCopyFor('exam-published', const <String, dynamic>{
      'examId': 'exam-1',
    });
    expect(exam.title, 'New exam published');
    expect(exam.body, contains('exam-1'));

    final unknown = desktopEventCopyFor('mystery-kind', const <String, dynamic>{
      'answer_key': 'leak',
    });
    expect(unknown.title, isEmpty);
    expect(unknown.body, isEmpty);
  });

  testWidgets('empty list renders the product-assignment copy and a disabled Assign Product submit',
      (tester) async {
    await pumpProducts(tester);

    expect(find.text(kAdminProductsEmptyBody), findsOneWidget);
    expect(find.byType(ErrorBanner), findsNothing);
    expect(find.widgetWithText(FilledButton, 'Assign Product'), findsWidgets);
    final submit = tester.widget<FilledButton>(
      find.byKey(const Key('assign-product-submit')),
    );
    expect(submit.onPressed, isNull, reason: 'submit is disabled until the form is valid');
  });

  testWidgets('assign posts only email and product to admin/products/assign', (tester) async {
    final stub = await pumpProducts(tester);

    await tester.enterText(find.byKey(const Key('assign-email')), 'ada@example.test');
    await tester.enterText(find.byKey(const Key('assign-product')), 'Algebra Course');
    await tester.ensureVisible(find.byKey(const Key('assign-product-submit')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('assign-product-submit')));
    await tester.pumpAndSettle();

    final posts = stub.requests.where(
      (r) => r.method == 'POST' && r.path == '/api/admin/products/assign',
    );
    expect(posts, hasLength(1));
    final body = jsonDecode(posts.single.body!) as Map<String, dynamic>;
    expect(body, <String, dynamic>{
      'email': 'ada@example.test',
      'product': 'Algebra Course',
    });
    expect(body.containsKey('uid'), isFalse, reason: 'the server resolves identity');
  });

  testWidgets('a pending load shows a 40dp progress indicator', (tester) async {
    await pumpProducts(
      tester,
      client: _StubClient(pendingList: true),
      settle: false,
    );
    await tester.pump();

    final indicator = find.byWidgetPredicate(
      (widget) =>
          widget is SizedBox &&
          widget.width == 40 &&
          widget.height == 40 &&
          widget.child is CircularProgressIndicator,
    );
    expect(indicator, findsOneWidget);
  });

  testWidgets('load failure renders canonical error copy with Retry', (tester) async {
    await pumpProducts(
      tester,
      client: _StubClient(
        listBody: '{"error":{"code":"INTERNAL","message":"boom"}}',
        listStatus: 500,
      ),
    );

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kAdminProductsErrorCopy), findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
  });

  testWidgets('a bare-list user response is rejected as malformed',
      (tester) async {
    await pumpProducts(tester, client: _StubClient(listBody: '[]'));

    expect(find.byType(ErrorBanner), findsOneWidget);
    expect(find.text(kAdminProductsErrorCopy), findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Retry'), findsOneWidget);
  });

  testWidgets('remove product opens a named dialog with destructive Confirm only', (tester) async {
    await pumpProducts(tester, client: _StubClient(listBody: assigned));

    await tester.tap(find.byKey(const Key('remove-u1-Algebra Course')));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.text(kRemoveProductDialogTitle), findsOneWidget);
    expect(find.textContaining('Remove Algebra Course from ada@example.test?'), findsOneWidget);

    final confirm = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Confirm'),
    );
    expect(
      confirm.style?.backgroundColor?.resolve(<WidgetState>{}),
      kDestructiveColor,
    );
    final cancel = tester.widget<TextButton>(
      find.widgetWithText(TextButton, 'Cancel'),
    );
    expect(
      cancel.style?.backgroundColor?.resolve(<WidgetState>{}),
      isNot(kDestructiveColor),
    );
  });
}
