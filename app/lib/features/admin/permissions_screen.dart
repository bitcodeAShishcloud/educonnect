// Teacher permission management (PERM-01, PERM-02, PERM-04).
//
// One screen lists every teacher with both switches bound to server state.
// Each flip is a confirmed PATCH through the one bearer-token ApiClient; the
// server validates the target, merges the flag and writes the audit entry in
// the same transaction. The client never treats the response as authority:
// it only renders the merged server map (T-06-14).
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_providers.dart';
import '../../core/auth/token_refresh_hook.dart';
import '../../core/permissions/caller_provider.dart';
import '../../core/permissions/permission_keys.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/error_banner.dart';
import 'admin_read_providers.dart';

/// Verbatim UI-SPEC intro copy.
const String kPermissionsIntroCopy =
    'Control what each teacher can do. Changes apply immediately and are recorded in the audit log.';

/// Verbatim UI-SPEC empty-state heading and body.
const String kPermissionsEmptyHeading = 'No teachers yet';
const String kPermissionsEmptyBody =
    'Teacher accounts will appear here once an admin creates them.';

const String kScheduleSwitchLabel = 'Schedule classes';
const String kExamsSwitchLabel = 'Create exams';

/// The UI-SPEC specifies no grant body, so this planner-authored pair matches
/// the destructive copy structure (named teacher, named consequence).
String grantDialogBody(String name, String permission) {
  return permission == PermissionKeys.scheduleClasses
      ? 'Allow $name to schedule and start live classes?'
      : 'Allow $name to create and publish exams?';
}

/// Verbatim UI-SPEC destructive confirmation copy.
String revokeDialogBody(String name, String permission) {
  return permission == PermissionKeys.scheduleClasses
      ? 'Block $name from scheduling and starting live classes? '
          'Everything already scheduled stays available.'
      : 'Block $name from creating and publishing exams? '
          'Exams already published stay available to students until they close.';
}

class PermissionsScreen extends ConsumerStatefulWidget {
  const PermissionsScreen({super.key});

  @override
  ConsumerState<PermissionsScreen> createState() => _PermissionsScreenState();
}

class _PermissionsScreenState extends ConsumerState<PermissionsScreen> {
  /// Confirmed and in-flight values layered over the provider projection, so a
  /// failed save can restore exactly the pre-toggle server value (T-06-14).
  final Map<String, Map<String, bool>> _overrides =
      <String, Map<String, bool>>{};

  /// Per-uid in-flight saves: one uid finishing must never re-enable another
  /// uid's row that is still saving.
  final Set<String> _savingUids = <String>{};

  /// Per-uid request sequence: only the latest response for a uid may apply
  /// (success or revert), so out-of-order responses cannot clobber each other.
  final Map<String, int> _requestSeq = <String, int>{};
  String? _actionError;
  String? _paginationError;

  ApiClient get _api => ref.read(apiClientProvider);

  bool _valueFor(TeacherPermission teacher, String permission) {
    return _overrides[teacher.uid]?[permission] ??
        teacher.allows(permission);
  }

  void _refresh() {
    setState(() {
      _overrides.clear();
      _actionError = null;
      _paginationError = null;
    });
    ref.read(teacherPermissionsProvider.notifier).refresh();
  }

  Future<void> _loadMore() async {
    setState(() => _paginationError = null);
    try {
      await ref.read(teacherPermissionsProvider.notifier).loadMore();
    } on Object {
      if (!mounted) return;
      setState(() => _paginationError = kAdminLoadErrorCopy);
    }
  }

  Future<void> _onToggle(
    TeacherPermission teacher,
    String permission,
  ) async {
    final grant = !_valueFor(teacher, permission);
    final name = teacher.displayName;
    final body =
        grant ? grantDialogBody(name, permission) : revokeDialogBody(name, permission);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext dialogContext) => AlertDialog(
        title: Text(grant ? 'Allow permission' : 'Block permission'),
        content: Text(body),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            key: const Key('permission-dialog-confirm'),
            style: FilledButton.styleFrom(
              backgroundColor:
                  grant ? AppTheme.accent : AppTheme.destructive,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(grant ? 'Allow' : 'Block'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _save(teacher, permission, grant);
  }

  Future<void> _save(
    TeacherPermission teacher,
    String permission,
    bool value,
  ) async {
    final uid = teacher.uid;
    final previous = _overrides[uid];
    final seq = (_requestSeq[uid] ?? 0) + 1;
    _requestSeq[uid] = seq;
    bool isLatest() => _requestSeq[uid] == seq;
    setState(() {
      _savingUids.add(uid);
      _actionError = null;
      _overrides[uid] = <String, bool>{
        ...?previous,
        permission: value,
      };
    });
    void revert() {
      if (previous == null) {
        _overrides.remove(uid);
      } else {
        _overrides[uid] = previous;
      }
    }

    try {
      final response = await withStaleTokenRetry(
        () => ref.read(tokenRefreshHandlerProvider)(),
        () => _api.patchJson(
          'admin/teachers/$uid/permissions',
          <String, dynamic>{permission: value},
        ),
      );
      if (!mounted || !isLatest()) return;
      setState(() {
        // Reload the row from the server's merged map; only booleans survive.
        if (response is Map) {
          final merged = <String, bool>{};
          for (final entry in response.entries) {
            final key = entry.key;
            final mergedValue = entry.value;
            if (key is String && mergedValue is bool) {
              merged[key] = mergedValue;
            }
          }
          _overrides[uid] = merged;
        }
      });
    } on ApiException catch (error) {
      if (!mounted || !isLatest()) return;
      final stale = handleStaleSession(ref.invalidate, error);
      setState(() {
        revert();
        _actionError = stale ??
            (error.statusCode == 403
                ? kPermissionDeniedAdminCopy
                : kPermissionSaveErrorCopy);
      });
    } on Object {
      if (!mounted || !isLatest()) return;
      setState(() {
        revert();
        _actionError = kPermissionSaveErrorCopy;
      });
    } finally {
      if (mounted && isLatest()) {
        setState(() => _savingUids.remove(uid));
      }
    }
  }

  Widget _errorBody(Object error) {
    if (error is ApiException && error.statusCode == 403) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(AppTheme.spaceLg),
          child: Text(
            kPermissionDeniedAdminCopy,
            style: Theme.of(context).textTheme.bodyLarge,
            textAlign: TextAlign.center,
          ),
        ),
      );
    }
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppTheme.spaceLg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            const ErrorBanner(message: kAdminLoadErrorCopy),
            const SizedBox(height: AppTheme.spaceMd),
            TextButton(
              onPressed: () =>
                  ref.read(teacherPermissionsProvider.notifier).refresh(),
              child: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _emptyState() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(
          kPermissionsEmptyHeading,
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: AppTheme.spaceSm),
        Text(
          kPermissionsEmptyBody,
          style: Theme.of(context).textTheme.bodyLarge,
        ),
      ],
    );
  }

  Widget _switchGroup(
    TeacherPermission teacher,
    String permission,
    String label,
    String keySuffix,
    bool saving,
  ) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(label, style: Theme.of(context).textTheme.labelLarge),
        const SizedBox(width: AppTheme.spaceSm),
        Semantics(
          label: label,
          child: Switch(
            key: Key('permission-switch-$keySuffix-${teacher.uid}'),
            value: _valueFor(teacher, permission),
            onChanged:
                saving ? null : (_) => _onToggle(teacher, permission),
          ),
        ),
      ],
    );
  }

  Widget _row(TeacherPermission teacher) {
    final saving = _savingUids.contains(teacher.uid);
    final indicator = SizedBox(
      key: Key('permission-saving-${teacher.uid}'),
      width: 16,
      height: 16,
      child: const CircularProgressIndicator(strokeWidth: 2),
    );
    final nameBlock = Semantics(
      label: '${teacher.displayName}, ${teacher.email}',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            teacher.displayName,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: Theme.of(context).textTheme.bodyLarge,
          ),
          Text(
            teacher.email,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: Theme.of(context).textTheme.bodyLarge,
          ),
        ],
      ),
    );

    return Container(
      color: AppTheme.surface,
      padding: const EdgeInsets.all(AppTheme.spaceMd),
      child: LayoutBuilder(
        builder: (BuildContext context, BoxConstraints constraints) {
          final wide = constraints.maxWidth >= 600;
          final schedule = _switchGroup(
            teacher,
            PermissionKeys.scheduleClasses,
            kScheduleSwitchLabel,
            'schedule',
            saving,
          );
          final exams = _switchGroup(
            teacher,
            PermissionKeys.createExams,
            kExamsSwitchLabel,
            'exams',
            saving,
          );
          if (wide) {
            return Row(
              children: <Widget>[
                Expanded(child: nameBlock),
                schedule,
                const SizedBox(width: AppTheme.spaceLg),
                exams,
                if (saving) ...<Widget>[
                  const SizedBox(width: AppTheme.spaceSm),
                  indicator,
                ],
              ],
            );
          }
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              nameBlock,
              const SizedBox(height: AppTheme.spaceSm),
              Row(
                children: <Widget>[
                  schedule,
                  const SizedBox(width: AppTheme.spaceMd),
                  exams,
                  if (saving) ...<Widget>[
                    const SizedBox(width: AppTheme.spaceSm),
                    indicator,
                  ],
                ],
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _pagination(TeacherPermissionsState state) {
    if (state.loadingMore) {
      return const Padding(
        padding: EdgeInsets.all(AppTheme.spaceSm),
        child: Center(
          child: SizedBox(
            key: Key('admin-permissions-loading-more'),
            width: 40,
            height: 40,
            child: CircularProgressIndicator(),
          ),
        ),
      );
    }
    if (!state.hasMore) return const SizedBox.shrink();
    return Center(
      child: TextButton(
        key: const Key('admin-permissions-load-more'),
        onPressed: _loadMore,
        child: const Text('Load more'),
      ),
    );
  }

  Widget _dataBody(TeacherPermissionsState state) {
    final teachers = state.teachers;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(AppTheme.spaceLg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            kPermissionsIntroCopy,
            style: Theme.of(context).textTheme.bodyLarge,
          ),
          const SizedBox(height: AppTheme.spaceMd),
          if (_actionError != null) ...<Widget>[
            ErrorBanner(message: _actionError!),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: () => setState(() => _actionError = null),
                child: const Text('Dismiss'),
              ),
            ),
          ],
          if (teachers.isEmpty)
            _emptyState()
          else ...<Widget>[
            Text(
              teachers.length == 1
                  ? '1 teacher'
                  : '${teachers.length} teachers',
              style: Theme.of(context).textTheme.labelLarge,
            ),
            const SizedBox(height: AppTheme.spaceMd),
            for (final teacher in teachers) ...<Widget>[
              _row(teacher),
              const SizedBox(height: AppTheme.spaceMd),
            ],
          ],
          if (_paginationError != null) ...<Widget>[
            ErrorBanner(message: _paginationError!),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                key: const Key('admin-permissions-more-retry'),
                onPressed: _loadMore,
                child: const Text('Retry'),
              ),
            ),
            const SizedBox(height: AppTheme.spaceMd),
          ],
          _pagination(state),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(teacherPermissionsProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Teacher permissions'),
        leading: const BackButton(),
        actions: <Widget>[
          IconButton(
            key: const Key('permissions-refresh'),
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: _refresh,
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(
          child: SizedBox(
            width: 40,
            height: 40,
            child: CircularProgressIndicator(),
          ),
        ),
        error: (Object error, StackTrace _) => _errorBody(error),
        data: _dataBody,
      ),
    );
  }
}
