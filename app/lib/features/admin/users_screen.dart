// Admin account CRUD (ADMIN-01, D-06, T-04-06). Every mutation goes through the
// one bearer-token ApiClient. Identity-changing fields (name/email/
// assigned_products) stay on the whitelisted user PATCH; a role change is sent
// ONLY to POST auth/claims because role is immutable on the user route. The
// client never treats a returned role field as an authorization decision.
import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/auth/token_refresh_hook.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'admin_pagination.dart';
import 'admin_read_providers.dart' show kAdminLoadErrorCopy;

/// Destructive token reused from the approved UI-SPEC palette (04-UI-SPEC.md).
const Color kDestructiveColor = Color(0xFFB3261E);
const Color kAccentColor = Color(0xFF0D47A1);

/// Surface-specific empty copy from the UI-SPEC Copywriting Contract.
const String kAdminUsersEmptyBody =
    'No accounts yet. Create a teacher or student account to get started.';

/// Canonical load/submit failure copy from the UI-SPEC Copywriting Contract.
const String kAdminUsersErrorCopy =
    "We couldn't load this. Check your connection and try again.";

const String kInvalidEmailCopy = 'Enter a valid email address.';

const List<String> kAdminRoles = <String>['student', 'teacher', 'admin'];

/// Admin assign-by-UID copy from the Phase 13 UI-SPEC Copywriting Contract.
const String kAssignCardLabel = 'Assign role by UID';
const String kAssignUidLabel = 'User ID (UID)';
const String kAssignRoleHint = 'Select a role';
const String kAssignUidMissingCopy = 'Enter the user ID.';
const String kAssignRoleMissingCopy = 'Choose a role.';
const String kAssignUnknownUserCopy =
    'No account exists with that user ID. Check the ID and try again.';
const String kAssignGenericErrorCopy =
    "We couldn't assign that role. Check the user ID and try again.";
const String kAssignLastAdminCopy = "You can't remove the last admin.";

/// Fixed create-account duplicate copy; only `details.uid` is interpolated.
String userExistsCopy(String? uid) {
  if (uid == null || uid.isEmpty) {
    return 'An account already exists for this email. Assign a role by UID instead.';
  }
  return 'An account already exists for this email (user ID: $uid). Assign a role by UID instead.';
}

bool isValidEmail(String value) {
  final trimmed = value.trim();
  if (!trimmed.contains('@')) return false;
  final parts = trimmed.split('@');
  return parts.length == 2 && parts[0].isNotEmpty && parts[1].contains('.');
}

/// Read-only projection of the users document. `role` is display-only: the
/// server verifies the caller role on every request (T-04-06).
class AdminUser {
  const AdminUser({
    required this.uid,
    required this.email,
    required this.role,
    this.name = '',
    this.assignedProducts = const <String>[],
  });

  final String uid;
  final String email;
  final String role;
  final String name;
  final List<String> assignedProducts;

  String get displayName => name.trim().isEmpty ? email : name;

  factory AdminUser.fromJson(Map<String, dynamic> json) {
    final products = json['assigned_products'];
    return AdminUser(
      uid: (json['uid'] as String?) ?? '',
      email: (json['email'] as String?) ?? '',
      role: (json['role'] as String?) ?? '',
      name: (json['name'] as String?) ?? '',
      assignedProducts: products is List
          ? products.whereType<String>().toList()
          : const <String>[],
    );
  }
}

class UsersScreen extends ConsumerStatefulWidget {
  const UsersScreen({super.key});

  @override
  ConsumerState<UsersScreen> createState() => _UsersScreenState();
}

class _UsersScreenState extends ConsumerState<UsersScreen> {
  final TextEditingController _email = TextEditingController();
  final TextEditingController _name = TextEditingController();
  final TextEditingController _assignUid = TextEditingController();
  final FocusNode _emailFocus = FocusNode();
  String _newRole = 'student';
  String? _assignRole;

  List<AdminUser> _users = const <AdminUser>[];
  bool _loading = true;
  bool _submitting = false;
  bool _loadingMore = false;
  bool _hasMore = false;
  String? _nextCursor;
  String? _loadError;
  String? _paginationError;
  String? _actionError;
  bool _emailInvalid = false;
  String? _assignStatus;
  String? _assignError;
  bool _assignUidMissing = false;
  bool _assignRoleMissing = false;
  int _loadGeneration = 0;

  ApiClient get _api => ref.read(apiClientProvider);

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _email.dispose();
    _name.dispose();
    _assignUid.dispose();
    _emailFocus.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    if (!mounted) return;
    final generation = ++_loadGeneration;
    setState(() {
      _loading = true;
      _loadError = null;
      _paginationError = null;
      _loadingMore = false;
    });
    try {
      final body = await _api.getJson(adminListPath('admin/users'));
      final page = parseAdminListPage<AdminUser>(body, AdminUser.fromJson);
      if (!mounted || generation != _loadGeneration) return;
      final seen = <String>{};
      final users = page.items.where((user) => seen.add(user.uid)).toList();
      setState(() {
        _users = users;
        _hasMore = page.hasMore;
        _nextCursor = page.nextCursor;
        _loading = false;
      });
    } on Object {
      if (!mounted || generation != _loadGeneration) return;
      setState(() {
        _users = const <AdminUser>[];
        _hasMore = false;
        _nextCursor = null;
        _loadError = kAdminUsersErrorCopy;
        _loading = false;
      });
    }
  }

  Future<void> _loadMore() async {
    if (_loading ||
        _loadingMore ||
        !_hasMore ||
        _nextCursor == null ||
        _loadError != null) {
      return;
    }
    final generation = _loadGeneration;
    final cursor = _nextCursor;
    setState(() {
      _loadingMore = true;
      _paginationError = null;
    });
    try {
      final body = await _api.getJson(
        adminListPath('admin/users', cursor: cursor),
      );
      final page = parseAdminListPage<AdminUser>(body, AdminUser.fromJson);
      if (!mounted || generation != _loadGeneration) return;
      final seen = _users.map((user) => user.uid).toSet();
      final merged = <AdminUser>[
        ..._users,
        ...page.items.where((user) => seen.add(user.uid)),
      ];
      setState(() {
        _users = merged;
        _hasMore = page.hasMore;
        _nextCursor = page.nextCursor;
        _loadingMore = false;
      });
    } on Object {
      if (!mounted || generation != _loadGeneration) return;
      setState(() {
        _loadingMore = false;
        _paginationError = kAdminLoadErrorCopy;
      });
    }
  }

  Future<void> _create() async {
    final email = _email.text.trim();
    final valid = isValidEmail(email);
    setState(() {
      _emailInvalid = !valid;
      _actionError = null;
    });
    // Inline validation keeps every entered value intact (no controller clear).
    if (!valid) return;

    setState(() => _submitting = true);
    try {
      // `role` is the validated TARGET role; the caller role still comes from
      // the token. `uid` is never accepted from the form (T-02-17).
      await _api.postJson(
        'admin/users',
        <String, dynamic>{
          'email': email,
          'role': _newRole,
          'name': _name.text.trim(),
        },
        allowed: const <String>{'role'},
      );
      _email.clear();
      _name.clear();
      await _load();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        if (e.code == 'USER_EXISTS') {
          final uid = e.details['uid'];
          _actionError = userExistsCopy(uid is String ? uid : null);
        } else {
          _actionError = kAdminUsersErrorCopy;
        }
      });
    } on Object {
      if (!mounted) return;
      setState(() => _actionError = kAdminUsersErrorCopy);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _changeRole(AdminUser user, String role) async {
    if (!kAdminRoles.contains(role)) return;
    setState(() {
      _submitting = true;
      _actionError = null;
    });
    try {
      // Role changes are observable ONLY as a claims-route call (T-04-06).
      final response = await _api.postJson(
        'auth/claims',
        <String, dynamic>{'uid': user.uid, 'role': role},
        allowed: const <String>{'uid', 'role'},
      );
      // AUTH-03: a claims write invalidates the signed token. Force OUR token
      // refresh only when the server flags it; the returned uid/role are never
      // treated as authority — the role is re-decoded from the forced token.
      if (response is Map) {
        await handleTokenRefreshRequired(
          ref.read(tokenRefreshRefProvider),
          Map<String, dynamic>.from(response),
        );
      }
      await _load();
    } on Object {
      if (!mounted) return;
      setState(() => _actionError = kAdminUsersErrorCopy);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _assignRoleByUid() async {
    final uid = _assignUid.text.trim();
    final role = _assignRole;
    setState(() {
      _assignUidMissing = uid.isEmpty;
      _assignRoleMissing = role == null;
      _assignError = null;
      _assignStatus = null;
    });
    if (uid.isEmpty || role == null) return;

    setState(() => _submitting = true);
    try {
      // The target uid/role are validated target fields; the caller remains
      // authoritative only through the bearer token (T-13-29).
      final response = await _api.postJson(
        'auth/claims',
        <String, dynamic>{'uid': uid, 'role': role},
        allowed: const <String>{'uid', 'role'},
      );
      await handleTokenRefreshRequired(
        ref.read(tokenRefreshRefProvider),
        response is Map ? Map<String, dynamic>.from(response) : null,
      );
      if (!mounted) return;
      setState(() {
        _assignStatus = 'Role updated to $role.';
        _assignUid.clear();
        _assignUidMissing = false;
        _assignRoleMissing = false;
      });
      await _load();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        if (e.statusCode == 404) {
          _assignError = kAssignUnknownUserCopy;
        } else if (e.statusCode == 409 && e.code == 'LAST_ADMIN') {
          _assignError = kAssignLastAdminCopy;
        } else {
          _assignError = kAssignGenericErrorCopy;
        }
      });
    } on Object {
      if (!mounted) return;
      setState(() => _assignError = kAssignGenericErrorCopy);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _delete(AdminUser user) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext dialogContext) => AlertDialog(
        title: const Text('Delete account'),
        content: Text(
          "Delete ${user.displayName}'s account? This removes their access and cannot be undone.",
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: kDestructiveColor),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() {
      _submitting = true;
      _actionError = null;
    });
    try {
      await _api.deleteJson('admin/users/${user.uid}');
      await _load();
    } on Object {
      if (!mounted) return;
      setState(() => _actionError = kAdminUsersErrorCopy);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Widget _createForm() {
    final canSubmit =
        !_submitting && _email.text.trim().isNotEmpty && !_emailInvalid;
    return Card(
      color: const Color(0xFFE8F0FE),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            TextField(
              key: const Key('create-email'),
              controller: _email,
              focusNode: _emailFocus,
              enabled: !_submitting,
              decoration: const InputDecoration(labelText: 'Email'),
              onChanged: (value) => setState(() {
                _emailInvalid =
                    value.trim().isNotEmpty && !isValidEmail(value.trim());
              }),
            ),
            if (_emailInvalid)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  kInvalidEmailCopy,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w400,
                    color: kDestructiveColor,
                  ),
                ),
              ),
            const SizedBox(height: 16),
            TextField(
              key: const Key('create-name'),
              controller: _name,
              enabled: !_submitting,
              decoration: const InputDecoration(labelText: 'Name'),
            ),
            const SizedBox(height: 16),
            DropdownButton<String>(
              key: const Key('create-role'),
              value: _newRole,
              items: kAdminRoles
                  .map((role) => DropdownMenuItem<String>(
                        value: role,
                        child: Text(role),
                      ))
                  .toList(),
              onChanged: _submitting
                  ? null
                  : (value) => setState(() => _newRole = value ?? 'student'),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: canSubmit ? _create : null,
              child: const Text('Create Account'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _assignCard() {
    return Card(
      key: const Key('assign-role-card'),
      color: const Color(0xFFE8F0FE),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            const Text(
              kAssignCardLabel,
              style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 16),
            TextField(
              key: const Key('assign-uid'),
              controller: _assignUid,
              enabled: !_submitting,
              decoration: const InputDecoration(labelText: kAssignUidLabel),
              onChanged: (value) => setState(() {
                _assignUidMissing = value.isNotEmpty && value.trim().isEmpty;
                _assignError = null;
              }),
            ),
            if (_assignUidMissing)
              const Padding(
                padding: EdgeInsets.only(top: 8),
                child: Text(
                  kAssignUidMissingCopy,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: kDestructiveColor,
                  ),
                ),
              ),
            const SizedBox(height: 16),
            DropdownButtonFormField<String>(
              key: const Key('assign-role'),
              initialValue: _assignRole,
              hint: const Text(kAssignRoleHint),
              decoration: const InputDecoration(labelText: 'Role'),
              items: kAdminRoles
                  .map((role) => DropdownMenuItem<String>(
                        value: role,
                        child: Text(role),
                      ))
                  .toList(),
              onChanged: _submitting
                  ? null
                  : (value) => setState(() {
                        _assignRole = value;
                        _assignRoleMissing = false;
                      }),
            ),
            if (_assignRoleMissing)
              const Padding(
                padding: EdgeInsets.only(top: 8),
                child: Text(
                  kAssignRoleMissingCopy,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: kDestructiveColor,
                  ),
                ),
              ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              height: 48,
              child: FilledButton(
                key: const Key('assign-role-submit'),
                style: FilledButton.styleFrom(
                  backgroundColor: kAccentColor,
                  foregroundColor: Colors.white,
                ),
                onPressed: (_submitting || _assignUid.text.trim().isEmpty)
                    ? null
                    : _assignRoleByUid,
                child: const Text('Assign role'),
              ),
            ),
            if (_assignError != null)
              Padding(
                padding: const EdgeInsets.only(top: 16),
                child: Text(
                  _assignError!,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w400,
                    color: kDestructiveColor,
                  ),
                ),
              ),
            const SizedBox(height: 8),
            Semantics(
              key: const Key('assign-role-status'),
              liveRegion: true,
              child: Text(_assignStatus ?? ''),
            ),
          ],
        ),
      ),
    );
  }

  Widget _userRow(AdminUser user) {
    return ListTile(
      key: ValueKey<String>('user-${user.uid}'),
      title: Text(
        user.displayName,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
      subtitle: Text(
        user.email,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          DropdownButton<String>(
            key: Key('role-${user.uid}'),
            value: kAdminRoles.contains(user.role) ? user.role : 'student',
            items: kAdminRoles
                .map((role) => DropdownMenuItem<String>(
                      value: role,
                      child: Text(role),
                    ))
                .toList(),
            onChanged: _submitting
                ? null
                : (value) {
                    if (value != null) _changeRole(user, value);
                  },
          ),
          IconButton(
            key: Key('delete-${user.uid}'),
            icon: const Icon(Icons.delete_outline, color: kDestructiveColor),
            tooltip: 'Delete account',
            onPressed: _submitting ? null : () => _delete(user),
          ),
        ],
      ),
    );
  }

  Widget _pagination() {
    if (_loadingMore) {
      return const Padding(
        padding: EdgeInsets.all(8),
        child: Center(
          child: SizedBox(
            key: Key('admin-users-loading-more'),
            width: 40,
            height: 40,
            child: CircularProgressIndicator(),
          ),
        ),
      );
    }
    if (!_hasMore) return const SizedBox.shrink();
    return Center(
      child: TextButton(
        key: const Key('admin-users-load-more'),
        onPressed: _loadMore,
        child: const Text('Load more'),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    // A scroll view keeps the form + list inside bounded dashboard panes; no
    // Expanded is used so the body also fits an unbounded Column parent.
    return SingleChildScrollView(
      child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text('Accounts', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 16),
        if (_actionError != null) ErrorBanner(message: _actionError),
        if (_actionError != null) const SizedBox(height: 16),
        _createForm(),
        const SizedBox(height: 24),
        _assignCard(),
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
              const ErrorBanner(message: kAdminUsersErrorCopy),
              TextButton(
                onPressed: _load,
                child: const Text('Retry'),
              ),
            ],
          )
        else if (_users.isEmpty)
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(kAdminUsersEmptyBody),
              TextButton(
                onPressed: () => _emailFocus.requestFocus(),
                child: const Text('Create Account'),
              ),
            ],
          )
        else
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              ListView.separated(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: _users.length,
                itemBuilder: (context, index) => _userRow(_users[index]),
                separatorBuilder: (context, index) =>
                    const SizedBox(height: 16),
              ),
              if (_paginationError != null) ...<Widget>[
                const SizedBox(height: 16),
                ErrorBanner(message: _paginationError!),
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton(
                    key: const Key('admin-users-load-more-retry'),
                    onPressed: _loadMore,
                    child: const Text('Retry'),
                  ),
                ),
              ],
              _pagination(),
            ],
          ),
      ],
      ),
    );
  }
}
