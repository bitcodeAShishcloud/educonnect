// Admin product assignment (ADMIN-03, D-06, A-04, T-04-08/09). The client
// renders form values but owns no authority: the server resolves the email to
// a uid, appends the product without duplicating it and is the only sender.
// No email is sent by this screen, and no notification-center surface exists.
import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
export 'package:educonnect/features/admin/users_screen.dart'
    show kDestructiveColor;
import 'package:educonnect/features/admin/users_screen.dart'
    show kDestructiveColor;
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'admin_pagination.dart';

const String kAdminProductsEmptyBody =
    'No products assigned. Assign a product by student email to send them a push notification.';
const String kAdminProductsErrorCopy =
    "We couldn't load this. Check your connection and try again.";
const String kInvalidProductEmailCopy = 'Enter a valid student email.';
const String kInvalidProductNameCopy = 'Enter a product name.';
const String kRemoveProductDialogTitle = 'Remove product assignment';

bool _validEmail(String value) {
  final trimmed = value.trim();
  final at = trimmed.indexOf('@');
  return at > 0 && at < trimmed.length - 1 && !trimmed.contains(RegExp(r'\s'));
}

class AdminProductAssignment {
  const AdminProductAssignment({
    required this.uid,
    required this.student,
    required this.product,
  });

  final String uid;
  final String student;
  final String product;

  static List<AdminProductAssignment> fromUsers(List<Object?> users) {
    final assignments = <AdminProductAssignment>[];
    for (final entry in users) {
      if (entry is! Map) continue;
      final user = Map<String, dynamic>.from(entry);
      final uid = (user['uid'] as String?) ?? '';
      final email = (user['email'] as String?) ?? '';
      final products = user['assigned_products'];
      if (uid.isEmpty || products is! List) continue;
      for (final product in products.whereType<String>()) {
        assignments.add(
          AdminProductAssignment(uid: uid, student: email, product: product),
        );
      }
    }
    return assignments;
  }
}

class ProductsScreen extends ConsumerStatefulWidget {
  const ProductsScreen({super.key});

  @override
  ConsumerState<ProductsScreen> createState() => _ProductsScreenState();
}

class _ProductsScreenState extends ConsumerState<ProductsScreen> {
  final TextEditingController _email = TextEditingController();
  final TextEditingController _product = TextEditingController();
  final FocusNode _emailFocus = FocusNode();

  List<AdminProductAssignment> _assignments = const <AdminProductAssignment>[];
  bool _loading = true;
  bool _submitting = false;
  String? _loadError;
  String? _actionError;
  String? _formError;

  ApiClient get _api => ref.read(apiClientProvider);

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _email.dispose();
    _product.dispose();
    _emailFocus.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    if (!mounted) return;
    setState(() {
      _loading = true;
      _loadError = null;
    });
    try {
      final body = await _api.getJson(adminListPath('admin/users'));
      final page = parseAdminListPage<Map<String, dynamic>>(
        body,
        (json) => json,
      );
      final assignments = AdminProductAssignment.fromUsers(page.items);
      if (!mounted) return;
      setState(() {
        _assignments = assignments;
        _loading = false;
      });
    } on Object {
      if (!mounted) return;
      setState(() {
        _assignments = const <AdminProductAssignment>[];
        _loadError = kAdminProductsErrorCopy;
        _loading = false;
      });
    }
  }

  bool get _canAssign =>
      !_submitting &&
      _validEmail(_email.text) &&
      _product.text.trim().isNotEmpty;

  Future<void> _assign() async {
    setState(() {
      _formError = !_validEmail(_email.text)
          ? kInvalidProductEmailCopy
          : (_product.text.trim().isEmpty ? kInvalidProductNameCopy : null);
      _actionError = null;
    });
    if (!_canAssign) return;

    setState(() => _submitting = true);
    try {
      await _api.postJson('admin/products/assign', <String, dynamic>{
        'email': _email.text.trim(),
        'product': _product.text.trim(),
      });
      _product.clear();
      await _load();
    } on Object {
      if (!mounted) return;
      setState(() => _actionError = kAdminProductsErrorCopy);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _remove(AdminProductAssignment assignment) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext dialogContext) => AlertDialog(
        title: const Text(kRemoveProductDialogTitle),
        content: Text(
          'Remove ${assignment.product} from ${assignment.student}? '
          "They'll lose access to this product.",
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: kDestructiveColor),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Confirm'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    final remaining = _assignments
        .where(
          (item) =>
              item.uid != assignment.uid || item.product != assignment.product,
        )
        .map((item) => item.product)
        .toList();
    setState(() {
      _submitting = true;
      _actionError = null;
    });
    try {
      await _api.patchJson(
        'admin/users/${assignment.uid}',
        <String, dynamic>{'assigned_products': remaining},
      );
      await _load();
    } on Object {
      if (!mounted) return;
      setState(() => _actionError = kAdminProductsErrorCopy);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Widget _assignForm() {
    return Card(
      color: const Color(0xFFE8F0FE),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            TextField(
              key: const Key('assign-email'),
              controller: _email,
              focusNode: _emailFocus,
              enabled: !_submitting,
              decoration: const InputDecoration(labelText: 'Student email'),
              onChanged: (_) => setState(() => _formError = null),
            ),
            const SizedBox(height: 16),
            TextField(
              key: const Key('assign-product'),
              controller: _product,
              enabled: !_submitting,
              decoration: const InputDecoration(labelText: 'Product'),
              onChanged: (_) => setState(() => _formError = null),
            ),
            if (_formError != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  _formError!,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w400,
                    color: kDestructiveColor,
                  ),
                ),
              ),
            const SizedBox(height: 16),
            FilledButton(
              key: const Key('assign-product-submit'),
              onPressed: _canAssign ? _assign : null,
              child: const Text('Assign Product'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _assignmentRow(AdminProductAssignment assignment) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: <Widget>[
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Text(
                    assignment.product,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    assignment.student,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w400),
                  ),
                ],
              ),
            ),
            IconButton(
              key: Key('remove-${assignment.uid}-${assignment.product}'),
              icon: const Icon(Icons.delete_outline, color: kDestructiveColor),
              tooltip: 'Remove product assignment',
              onPressed: _submitting ? null : () => _remove(assignment),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text('Products', style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 16),
          if (_actionError != null) const ErrorBanner(message: kAdminProductsErrorCopy),
          if (_actionError != null) const SizedBox(height: 16),
          _assignForm(),
          const SizedBox(height: 24),
          if (_loading)
            const SizedBox(
              width: 40,
              height: 40,
              child: CircularProgressIndicator(),
            )
          else if (_loadError != null)
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                const ErrorBanner(message: kAdminProductsErrorCopy),
                TextButton(onPressed: _load, child: const Text('Retry')),
              ],
            )
          else if (_assignments.isEmpty)
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(kAdminProductsEmptyBody),
                TextButton(
                  onPressed: () => _emailFocus.requestFocus(),
                  child: const Text('Assign Product'),
                ),
              ],
            )
          else
            Column(
              children: <Widget>[
                for (var i = 0; i < _assignments.length; i++) ...<Widget>[
                  if (i > 0) const SizedBox(height: 16),
                  _assignmentRow(_assignments[i]),
                ],
              ],
            ),
        ],
      ),
    );
  }
}
