// Admin class management (ADMIN-02, D-06, A-02/A-03, T-04-07, CLAS-01/02/03).
// The client renders and posts intent only: teacher changes go through the
// dedicated reassign route, membership through add/remove deltas and archive
// through the archive claim. Every card re-renders from the reloaded server
// list (no optimistic mutation), and fixed client copy is keyed by HTTP status,
// never by the server message (T-09-13/14/15/16).
import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
export 'package:educonnect/features/admin/users_screen.dart' show kDestructiveColor;
import 'package:educonnect/features/admin/users_screen.dart' show kDestructiveColor;
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'admin_pagination.dart';
import 'admin_read_providers.dart' show kAdminLoadErrorCopy;

const String kAdminClassesEmptyBody =
    'No classes yet. Create a class, then assign teachers and students to it.';
const String kAdminClassesErrorCopy =
    "We couldn't load this. Check your connection and try again.";
const String kAdminActionErrorCopy =
    "We couldn't complete that action. Check your connection and try again.";
const String kAdminAccessDeniedCopy = "You don't have access to this.";
const String kUnassignedLabel = 'Unassigned';
const String kInvalidClassIdCopy = 'Enter a valid class id.';

// --- Phase 9 dialog copy (09-UI-SPEC Copywriting Contract, verbatim) ---------

/// Ownership policy shown in the reassign dialog before any selection.
const String kOwnershipPolicyCopy =
    "The current teacher's scheduled meetings will be cancelled, unpublished "
    'exams will transfer to the new teacher, and students with an exam already '
    'in progress can still finish it. The current teacher will lose all access '
    'to this class. The change is recorded in the audit log.';

/// Read-only reason line on every archived class card.
const String kArchivedClassReason =
    'This class is archived and read-only. Its meetings are cancelled and its '
    'exams are closed; existing submissions and results stay readable.';

const String kRosterEmptyHeading = 'No students yet';
const String kRosterEmptyBody =
    'Students will appear here once an admin adds them.';
const String kNoOtherTeachersHeading = 'No other teachers yet';
const String kNoOtherTeachersBody =
    'Teacher accounts will appear here once an admin creates them.';
const String kNoMoreStudentsHeading = 'No more students to add';
const String kNoMoreStudentsBody =
    'Every student account is already in this class.';
const String kAddStudentHelper =
    "Added students can join this class's meetings and start its published exams.";
const String kReassignDisabledReason = 'Choose a teacher to take over this class.';
const String kAddDisabledReason = 'Choose a student to add to this class.';
const String kTeacherGoneCopy =
    'That teacher no longer exists. Pick another teacher.';
const String kStudentGoneCopy = 'That student no longer exists. Pick another student.';

/// Archive confirmation body naming the class and its exact consequences.
String archiveClassDialogBody(String batchName) {
  return 'Archive $batchName? Its scheduled meetings will be cancelled and '
      'its exams will be closed. Existing submissions and results stay '
      'readable. Teachers and students will lose access to this class, and '
      "this can't be undone from this screen.";
}

/// Remove-student confirmation body naming the student and class.
String removeStudentDialogBody(String student, String batchName) {
  return 'Remove $student from $batchName? They will lose access to this '
      'class. If they have an exam attempt in progress, they can still finish '
      'and be graded until its deadline. Their recorded results stay visible '
      'to teachers and admins.';
}

/// A real teacher account from GET /api/admin/users (WR-09).
class AdminTeacherChoice {
  const AdminTeacherChoice({required this.uid, required this.label});

  final String uid;
  final String label;
}

/// A real student account from GET /api/admin/users.
class AdminStudentChoice {
  const AdminStudentChoice({required this.uid, required this.label});

  final String uid;
  final String label;
}

class _UserChoice {
  const _UserChoice({required this.uid, required this.label});

  final String uid;
  final String label;
}

List<_UserChoice> _choicesFromUsers(
  Object? body,
  String role,
) {
  final page = parseAdminListPage<Map<String, dynamic>>(
    body,
    (json) => json,
    malformedMessage: 'Malformed user list',
  );
  final users = <_UserChoice>[];
  for (final data in page.items) {
    if (data['role'] != role) continue;
    final uid = (data['uid'] as String?) ?? '';
    if (uid.isEmpty) continue;
    final email = (data['email'] as String?) ?? '';
    users.add(_UserChoice(uid: uid, label: email.isNotEmpty ? email : uid));
  }
  users.sort((a, b) {
    final byLabel = a.label.compareTo(b.label);
    return byLabel != 0 ? byLabel : a.uid.compareTo(b.uid);
  });
  return users;
}

/// Real teacher UIDs/email pairs — never the fictional t1..t4 ids. The list is
/// admin-role-gated and owner-free; an unavailable list degrades to empty and
/// the class's own stored teacher_id is shown as a fallback item, so no class
/// is silently reassigned to a made-up account.
final FutureProvider<List<AdminTeacherChoice>> adminTeacherChoicesProvider =
    FutureProvider<List<AdminTeacherChoice>>((ref) async {
  final body = await ref
      .watch(apiClientProvider)
      .getJson(adminListPath('admin/users'));
  return _choicesFromUsers(body, 'teacher')
      .map((choice) =>
          AdminTeacherChoice(uid: choice.uid, label: choice.label))
      .toList();
}, retry: (retryCount, error) => null);

/// Real student accounts for the add-student picker (same admin/users read).
final FutureProvider<List<AdminStudentChoice>> adminStudentChoicesProvider =
    FutureProvider<List<AdminStudentChoice>>((ref) async {
  final body = await ref
      .watch(apiClientProvider)
      .getJson(adminListPath('admin/users'));
  return _choicesFromUsers(body, 'student')
      .map((choice) =>
          AdminStudentChoice(uid: choice.uid, label: choice.label))
      .toList();
}, retry: (retryCount, error) => null);

bool _validClassId(String value) {
  final trimmed = value.trim();
  return trimmed.isNotEmpty && !trimmed.contains(RegExp(r'\s'));
}

List<String> _parseUids(String raw) => raw
    .split(',')
    .map((part) => part.trim())
    .where((part) => part.isNotEmpty)
    .toList();

/// Defensive parse of the additive archive marker. Absent or null means the
/// class is active. The admin list arrives as JSON (a Firestore Timestamp
/// serializes as {seconds|_seconds, nanoseconds|_nanoseconds}), while member
/// surfaces read documents directly.
DateTime? _parseArchivedAt(Object? raw) {
  if (raw == null) return null;
  if (raw is String) return DateTime.tryParse(raw);
  if (raw is num) return DateTime.fromMillisecondsSinceEpoch(raw.toInt());
  if (raw is Map) {
    final seconds = raw['seconds'] ?? raw['_seconds'];
    if (seconds is num) {
      final nanos = raw['nanoseconds'] ?? raw['_nanoseconds'];
      return DateTime.fromMillisecondsSinceEpoch(
        seconds.toInt() * 1000 +
            (nanos is num ? nanos.toInt() ~/ 1000000 : 0),
      );
    }
  }
  return null;
}

class AdminClass {
  const AdminClass({
    required this.classId,
    required this.batchName,
    required this.teacherId,
    required this.studentIds,
    this.archivedAt,
  });

  final String classId;
  final String batchName;
  final String teacherId;
  final List<String> studentIds;
  final DateTime? archivedAt;

  bool get isArchived => archivedAt != null;

  factory AdminClass.fromJson(Map<String, dynamic> json) {
    final students = json['student_ids'];
    final rawArchived = json['archived_at'];
    final parsed = _parseArchivedAt(rawArchived);
    return AdminClass(
      classId: (json['class_id'] as String?) ?? '',
      batchName: (json['batch_name'] as String?) ?? '',
      teacherId: (json['teacher_id'] as String?) ?? '',
      studentIds: students is List
          ? students.whereType<String>().toList()
          : const <String>[],
      archivedAt: rawArchived == null
          ? null
          : (parsed ?? DateTime.fromMillisecondsSinceEpoch(0)),
    );
  }
}

class ClassesScreen extends ConsumerStatefulWidget {
  const ClassesScreen({super.key});

  @override
  ConsumerState<ClassesScreen> createState() => _ClassesScreenState();
}

class _ClassesScreenState extends ConsumerState<ClassesScreen> {
  final TextEditingController _classId = TextEditingController();
  final TextEditingController _batchName = TextEditingController();
  final TextEditingController _teacherId = TextEditingController();
  final TextEditingController _studentIds = TextEditingController();
  final FocusNode _classIdFocus = FocusNode();

  List<AdminClass> _classes = const <AdminClass>[];
  bool _loading = true;
  bool _submitting = false;
  bool _loadingMore = false;
  bool _hasMore = false;
  String? _nextCursor;
  String? _submittingClassId;
  String? _loadError;
  String? _paginationError;
  String? _actionError;
  VoidCallback? _actionRetry;
  String? _formError;
  int _loadGeneration = 0;

  ApiClient get _api => ref.read(apiClientProvider);

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _classId.dispose();
    _batchName.dispose();
    _teacherId.dispose();
    _studentIds.dispose();
    _classIdFocus.dispose();
    super.dispose();
  }

  String _statusCopy(ApiException error) {
    return error.statusCode == 403
        ? kAdminAccessDeniedCopy
        : kAdminActionErrorCopy;
  }

  /// Active cards first, archived after them; server order is preserved
  /// inside each group (09-UI-SPEC Screen anatomy). Stable across appended
  /// cursor pages.
  List<AdminClass> _orderClasses(Iterable<AdminClass> classes) {
    final active = <AdminClass>[];
    final archived = <AdminClass>[];
    for (final klass in classes) {
      (klass.isArchived ? archived : active).add(klass);
    }
    return <AdminClass>[...active, ...archived];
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
      final body = await _api.getJson(adminListPath('admin/classes'));
      final page = parseAdminListPage<AdminClass>(body, AdminClass.fromJson);
      if (!mounted || generation != _loadGeneration) return;
      final seen = <String>{};
      final classes = page.items
          .where((klass) => seen.add(klass.classId))
          .toList();
      setState(() {
        _classes = _orderClasses(classes);
        _hasMore = page.hasMore;
        _nextCursor = page.nextCursor;
        _loading = false;
      });
    } on ApiException catch (error) {
      if (!mounted || generation != _loadGeneration) return;
      setState(() {
        _classes = const <AdminClass>[];
        _hasMore = false;
        _nextCursor = null;
        _loadError = error.statusCode == 403
            ? kAdminAccessDeniedCopy
            : kAdminClassesErrorCopy;
        _loading = false;
      });
    } on Object {
      if (!mounted || generation != _loadGeneration) return;
      setState(() {
        _classes = const <AdminClass>[];
        _hasMore = false;
        _nextCursor = null;
        _loadError = kAdminClassesErrorCopy;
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
        adminListPath('admin/classes', cursor: cursor),
      );
      final page = parseAdminListPage<AdminClass>(body, AdminClass.fromJson);
      if (!mounted || generation != _loadGeneration) return;
      final seen = _classes.map((klass) => klass.classId).toSet();
      final merged = <AdminClass>[
        ..._classes,
        ...page.items.where((klass) => seen.add(klass.classId)),
      ];
      setState(() {
        _classes = _orderClasses(merged);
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
    final classId = _classId.text.trim();
    final idValid = _validClassId(classId);
    final valid = idValid && _batchName.text.trim().isNotEmpty;
    setState(() {
      _formError = idValid ? 'Enter a batch name.' : kInvalidClassIdCopy;
      _actionError = null;
      _actionRetry = null;
    });
    if (!valid) return;
    setState(() => _formError = null);

    setState(() => _submitting = true);
    try {
      await _api.postJson(
        'admin/classes',
        <String, dynamic>{
          'class_id': classId,
          'batch_name': _batchName.text.trim(),
          'teacher_id': _teacherId.text.trim(),
          'student_ids': _parseUids(_studentIds.text),
        },
      );
      _classId.clear();
      _batchName.clear();
      _teacherId.clear();
      _studentIds.clear();
      await _load();
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _actionError = _statusCopy(error);
        _actionRetry = _create;
      });
    } on Object {
      if (!mounted) return;
      setState(() {
        _actionError = kAdminActionErrorCopy;
        _actionRetry = _create;
      });
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  /// One save path for the post-dialog actions (remove, archive): the card
  /// list is only ever replaced by the reloaded server response, and a failure
  /// surfaces the fixed action copy with a Retry that re-runs exactly it.
  Future<void> _runAction({
    required String classId,
    required Future<Object?> Function() call,
    required Future<void> Function() retry,
  }) async {
    if (_submitting) return;
    setState(() {
      _submitting = true;
      _submittingClassId = classId;
      _actionError = null;
      _actionRetry = null;
    });
    try {
      await call();
      await _load();
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _actionError = _statusCopy(error);
        _actionRetry = () => retry();
      });
    } on Object {
      if (!mounted) return;
      setState(() {
        _actionError = kAdminActionErrorCopy;
        _actionRetry = () => retry();
      });
    } finally {
      if (mounted) {
        setState(() {
          _submitting = false;
          _submittingClassId = null;
        });
      }
    }
  }

  Future<void> _archiveClass(AdminClass klass) => _runAction(
        classId: klass.classId,
        call: () =>
            _api.postJson('admin/classes/${klass.classId}/archive', <String, dynamic>{}),
        retry: () => _archiveClass(klass),
      );

  Future<void> _confirmArchive(AdminClass klass) async {
    // The dialog pops on the first tap, so a same-frame double tap would call
    // pop twice; this guard makes the second tap a no-op (T-09-15).
    var confirmedOnce = false;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext dialogContext) => AlertDialog(
        title: const Text('Archive class'),
        content: Text(archiveClassDialogBody(klass.batchName)),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            key: const Key('archive-dialog-confirm'),
            style: FilledButton.styleFrom(backgroundColor: kDestructiveColor),
            onPressed: () {
              if (confirmedOnce) return;
              confirmedOnce = true;
              Navigator.of(dialogContext).pop(true);
            },
            child: const Text('Archive class'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _archiveClass(klass);
  }

  Future<void> _removeStudent(AdminClass klass, String studentUid) =>
      _runAction(
        classId: klass.classId,
        call: () => _api.patchJson(
          'admin/classes/${klass.classId}',
          <String, dynamic>{
            'remove_student_ids': <String>[studentUid],
          },
        ),
        retry: () => _removeStudent(klass, studentUid),
      );

  Future<void> _confirmRemove(AdminClass klass, String studentUid) async {
    final choices =
        ref.read(adminStudentChoicesProvider).value ?? const <AdminStudentChoice>[];
    final label = _studentLabel(studentUid, choices);
    var confirmedOnce = false;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext dialogContext) => AlertDialog(
        title: const Text('Remove student'),
        content: Text(removeStudentDialogBody(label, klass.batchName)),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            key: const Key('remove-student-dialog-confirm'),
            style: FilledButton.styleFrom(backgroundColor: kDestructiveColor),
            onPressed: () {
              if (confirmedOnce) return;
              confirmedOnce = true;
              Navigator.of(dialogContext).pop(true);
            },
            child: const Text('Remove student'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _removeStudent(klass, studentUid);
  }

  String _teacherLabel(AdminClass klass, List<AdminTeacherChoice> choices) {
    if (klass.teacherId.isEmpty) return '';
    for (final choice in choices) {
      if (choice.uid == klass.teacherId) return choice.label;
    }
    return klass.teacherId;
  }

  String _studentLabel(String uid, List<AdminStudentChoice> choices) {
    for (final choice in choices) {
      if (choice.uid == uid) return choice.label;
    }
    return uid;
  }

  /// The reassign dialog: one picker excluding the current teacher, the
  /// ownership policy stated before selection, and an in-dialog error/retry
  /// that keeps the selection. The card changes only after a successful save
  /// and the reloaded server list.
  Future<void> _showReassignDialog(AdminClass klass) async {
    String? selected;
    String? errorCopy;
    bool saving = false;
    Future<void> Function()? retry;
    final knownTeachers =
        ref.read(adminTeacherChoicesProvider).value ?? const <AdminTeacherChoice>[];
    final currentLabel = _teacherLabel(klass, knownTeachers);

    await showDialog<void>(
      context: context,
      builder: (BuildContext dialogContext) {
        return StatefulBuilder(
          builder: (BuildContext context, StateSetter setDialogState) {
            return Consumer(
              builder: (BuildContext context, WidgetRef dialogRef, Widget? _) {
            final asyncTeachers = dialogRef.watch(adminTeacherChoicesProvider);
            final all = asyncTeachers.value ?? const <AdminTeacherChoice>[];
            final options = all
                .where((choice) => choice.uid != klass.teacherId)
                .toList();
            final loading = asyncTeachers.isLoading;
            final loadFailed = asyncTeachers.hasError;

            Future<void> save() async {
              final target = selected;
              if (target == null) return;
              setDialogState(() {
                saving = true;
                errorCopy = null;
                retry = null;
              });
              try {
                await _api.postJson(
                  'admin/classes/${klass.classId}/reassign',
                  <String, dynamic>{'teacher_id': target},
                );
                if (!dialogContext.mounted) return;
                Navigator.of(dialogContext).pop();
                if (mounted) await _load();
              } on ApiException catch (error) {
                if (!dialogContext.mounted) return;
                setDialogState(() {
                  saving = false;
                  if (error.statusCode == 404) {
                    selected = null;
                    errorCopy = kTeacherGoneCopy;
                  } else {
                    errorCopy = _statusCopy(error);
                    retry = save;
                  }
                });
              } on Object {
                if (!dialogContext.mounted) return;
                setDialogState(() {
                  saving = false;
                  errorCopy = kAdminActionErrorCopy;
                  retry = save;
                });
              }
            }

            final confirmEnabled = selected != null && !saving && !loading;
            return AlertDialog(
              title: const Text('Reassign teacher'),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      kOwnershipPolicyCopy,
                      style: Theme.of(context).textTheme.bodyLarge,
                    ),
                    const SizedBox(height: 16),
                    KeyedSubtree(
                      // DropdownButtonFormField reads its value once; rekeying
                      // makes an external 404 clear rebuild from state.
                      key: ValueKey<String?>(selected),
                      child: DropdownButtonFormField<String>(
                        key: Key('reassign-teacher-picker-${klass.classId}'),
                        initialValue: selected,
                        isExpanded: true,
                        decoration: InputDecoration(
                          labelText: 'New teacher',
                          helperText: currentLabel.isEmpty
                              ? kUnassignedLabel
                              : currentLabel,
                          border: const OutlineInputBorder(),
                          suffixIcon: loading
                              ? const Padding(
                                  padding: EdgeInsets.all(12),
                                  child: SizedBox(
                                    width: 16,
                                    height: 16,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                    ),
                                  ),
                                )
                              : null,
                        ),
                        items: <DropdownMenuItem<String>>[
                          for (final teacher in options)
                            DropdownMenuItem<String>(
                              key: Key('reassign-option-${teacher.uid}'),
                              value: teacher.uid,
                              child: Text(
                                teacher.label,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                        ],
                        onChanged: (loading || saving || options.isEmpty)
                            ? null
                            : (String? value) => setDialogState(() {
                                  selected = value;
                                  errorCopy = null;
                                  retry = null;
                                }),
                      ),
                    ),
                    if (!loading && !loadFailed && options.isEmpty) ...<Widget>[
                      const SizedBox(height: 16),
                      Text(
                        kNoOtherTeachersHeading,
                        style: Theme.of(context).textTheme.labelLarge,
                      ),
                      const SizedBox(height: 8),
                      Text(
                        kNoOtherTeachersBody,
                        style: Theme.of(context).textTheme.bodyLarge,
                      ),
                    ],
                    if (loadFailed) ...<Widget>[
                      const SizedBox(height: 16),
                      const ErrorBanner(message: kAdminClassesErrorCopy),
                      TextButton(
                        onPressed: () =>
                            dialogRef.invalidate(adminTeacherChoicesProvider),
                        child: const Text('Retry'),
                      ),
                    ],
                    if (errorCopy != null) ...<Widget>[
                      const SizedBox(height: 16),
                      ErrorBanner(message: errorCopy!),
                      if (retry != null)
                        TextButton(
                          onPressed: saving ? null : () => retry!(),
                          child: const Text('Retry'),
                        ),
                    ],
                    const SizedBox(height: 16),
                    if (selected == null)
                      Text(
                        kReassignDisabledReason,
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                  ],
                ),
              ),
              actions: <Widget>[
                TextButton(
                  onPressed: saving
                      ? null
                      : () => Navigator.of(dialogContext).pop(),
                  child: const Text('Cancel'),
                ),
                Tooltip(
                  message: selected == null ? kReassignDisabledReason : '',
                  child: FilledButton(
                    key: const Key('reassign-dialog-confirm'),
                    onPressed: confirmEnabled ? save : null,
                    child: const Text('Reassign teacher'),
                  ),
                ),
              ],
            );
              },
            );
          },
        );
      },
    );
  }

  /// The add-student dialog mirrors the reassign picker: unenrolled students
  /// only, in-dialog errors, delta PATCH body, server-confirmed reload.
  Future<void> _showAddStudentDialog(AdminClass klass) async {
    String? selected;
    String? errorCopy;
    bool saving = false;
    Future<void> Function()? retry;
    final enrolled = klass.studentIds.toSet();

    await showDialog<void>(
      context: context,
      builder: (BuildContext dialogContext) {
        return StatefulBuilder(
          builder: (BuildContext context, StateSetter setDialogState) {
            return Consumer(
              builder: (BuildContext context, WidgetRef dialogRef, Widget? _) {
            final asyncStudents = dialogRef.watch(adminStudentChoicesProvider);
            final all = asyncStudents.value ?? const <AdminStudentChoice>[];
            final options =
                all.where((choice) => !enrolled.contains(choice.uid)).toList();
            final loading = asyncStudents.isLoading;
            final loadFailed = asyncStudents.hasError;

            Future<void> save() async {
              final target = selected;
              if (target == null) return;
              setDialogState(() {
                saving = true;
                errorCopy = null;
                retry = null;
              });
              try {
                await _api.patchJson(
                  'admin/classes/${klass.classId}',
                  <String, dynamic>{
                    'add_student_ids': <String>[target],
                  },
                );
                if (!dialogContext.mounted) return;
                Navigator.of(dialogContext).pop();
                if (mounted) await _load();
              } on ApiException catch (error) {
                if (!dialogContext.mounted) return;
                setDialogState(() {
                  saving = false;
                  if (error.statusCode == 404) {
                    selected = null;
                    errorCopy = kStudentGoneCopy;
                  } else {
                    errorCopy = _statusCopy(error);
                    retry = save;
                  }
                });
              } on Object {
                if (!dialogContext.mounted) return;
                setDialogState(() {
                  saving = false;
                  errorCopy = kAdminActionErrorCopy;
                  retry = save;
                });
              }
            }

            final confirmEnabled = selected != null && !saving && !loading;
            return AlertDialog(
              title: const Text('Add student'),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      kAddStudentHelper,
                      style: Theme.of(context).textTheme.bodyLarge,
                    ),
                    const SizedBox(height: 16),
                    KeyedSubtree(
                      key: ValueKey<String?>(selected),
                      child: DropdownButtonFormField<String>(
                        key: Key('add-student-picker-${klass.classId}'),
                        initialValue: selected,
                        isExpanded: true,
                        decoration: InputDecoration(
                          labelText: 'Student',
                          border: const OutlineInputBorder(),
                          suffixIcon: loading
                              ? const Padding(
                                  padding: EdgeInsets.all(12),
                                  child: SizedBox(
                                    width: 16,
                                    height: 16,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                    ),
                                  ),
                                )
                              : null,
                        ),
                        items: <DropdownMenuItem<String>>[
                          for (final student in options)
                            DropdownMenuItem<String>(
                              key: Key('add-option-${student.uid}'),
                              value: student.uid,
                              child: Text(
                                student.label,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                        ],
                        onChanged: (loading || saving || options.isEmpty)
                            ? null
                            : (String? value) => setDialogState(() {
                                  selected = value;
                                  errorCopy = null;
                                  retry = null;
                                }),
                      ),
                    ),
                    if (!loading && !loadFailed && options.isEmpty) ...<Widget>[
                      const SizedBox(height: 16),
                      Text(
                        kNoMoreStudentsHeading,
                        style: Theme.of(context).textTheme.labelLarge,
                      ),
                      const SizedBox(height: 8),
                      Text(
                        kNoMoreStudentsBody,
                        style: Theme.of(context).textTheme.bodyLarge,
                      ),
                    ],
                    if (loadFailed) ...<Widget>[
                      const SizedBox(height: 16),
                      const ErrorBanner(message: kAdminClassesErrorCopy),
                      TextButton(
                        onPressed: () =>
                            dialogRef.invalidate(adminStudentChoicesProvider),
                        child: const Text('Retry'),
                      ),
                    ],
                    if (errorCopy != null) ...<Widget>[
                      const SizedBox(height: 16),
                      ErrorBanner(message: errorCopy!),
                      if (retry != null)
                        TextButton(
                          onPressed: saving ? null : () => retry!(),
                          child: const Text('Retry'),
                        ),
                    ],
                    const SizedBox(height: 16),
                    if (selected == null)
                      Text(
                        kAddDisabledReason,
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                  ],
                ),
              ),
              actions: <Widget>[
                TextButton(
                  onPressed: saving
                      ? null
                      : () => Navigator.of(dialogContext).pop(),
                  child: const Text('Cancel'),
                ),
                Tooltip(
                  message: selected == null ? kAddDisabledReason : '',
                  child: FilledButton(
                    key: const Key('add-student-dialog-confirm'),
                    onPressed: confirmEnabled ? save : null,
                    child: const Text('Add student'),
                  ),
                ),
              ],
            );
              },
            );
          },
        );
      },
    );
  }

  Widget _createForm() {
    // A clean form submits so validation can be revealed on the first tap;
    // once invalid, submit is disabled until the user edits a field again.
    final canCreate = !_submitting && _formError == null;
    return Card(
      color: const Color(0xFFE8F0FE),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            TextField(
              key: const Key('create-class-id'),
              controller: _classId,
              focusNode: _classIdFocus,
              enabled: !_submitting,
              decoration: const InputDecoration(labelText: 'Class id'),
              onChanged: (value) => setState(() => _formError = null),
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
            TextField(
              key: const Key('create-batch-name'),
              controller: _batchName,
              enabled: !_submitting,
              decoration: const InputDecoration(labelText: 'Batch name'),
              onChanged: (value) => setState(() => _formError = null),
            ),
            const SizedBox(height: 16),
            TextField(
              key: const Key('create-teacher-id'),
              controller: _teacherId,
              enabled: !_submitting,
              decoration: const InputDecoration(labelText: 'Teacher id'),
            ),
            const SizedBox(height: 16),
            TextField(
              key: const Key('create-student-ids'),
              controller: _studentIds,
              enabled: !_submitting,
              decoration: const InputDecoration(
                labelText: 'Student ids (comma separated)',
              ),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: canCreate ? _create : null,
              child: const Text('Create Class'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _unassignedChip() => const Padding(
        padding: EdgeInsets.only(right: 8),
        child: Chip(label: Text(kUnassignedLabel)),
      );

  Widget _statusChip(AdminClass klass) {
    return Chip(
      key: Key('class-status-${klass.classId}'),
      avatar: Icon(
        klass.isArchived ? Icons.archive_outlined : Icons.school_outlined,
        size: 18,
      ),
      label: Text(
        klass.isArchived ? 'Archived' : 'Active',
        style: Theme.of(context).textTheme.labelLarge,
      ),
      backgroundColor: const Color(0xFFE8F0FE),
    );
  }

  Widget _studentRow(
    AdminClass klass,
    String uid,
    List<AdminStudentChoice> choices,
  ) {
    final label = _studentLabel(uid, choices);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Tooltip(
              message: label,
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.bodyLarge,
              ),
            ),
          ),
          if (!klass.isArchived)
            TextButton(
              key: Key('class-remove-student-${klass.classId}-$uid'),
              onPressed: _submitting ? null : () => _confirmRemove(klass, uid),
              child: const Text('Remove'),
            ),
        ],
      ),
    );
  }

  Widget _classCard(AdminClass klass) {
    final teachers =
        ref.watch(adminTeacherChoicesProvider).value ?? const <AdminTeacherChoice>[];
    final students =
        ref.watch(adminStudentChoicesProvider).value ?? const <AdminStudentChoice>[];
    final teacherLabel = _teacherLabel(klass, teachers);
    final count = klass.studentIds.length;
    final countCaption = count == 1 ? '1 student' : '$count students';
    final statusLabel = klass.isArchived ? 'Archived' : 'Active';
    final semanticsLabel =
        '${klass.batchName}, $statusLabel, teacher '
        '${teacherLabel.isEmpty ? kUnassignedLabel : teacherLabel}, '
        '$count students';

    return Semantics(
      container: true,
      label: semanticsLabel,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Expanded(
                    child: Tooltip(
                      message: klass.batchName,
                      child: Text(
                        klass.batchName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                  if (_submitting && _submittingClassId == klass.classId) ...[
                    const SizedBox(width: 8),
                    const SizedBox(
                      key: Key('class-saving-indicator'),
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  ],
                  const SizedBox(width: 8),
                  _statusChip(klass),
                  if (!klass.isArchived)
                    TextButton(
                      key: Key('class-archive-${klass.classId}'),
                      onPressed:
                          _submitting ? null : () => _confirmArchive(klass),
                      child: const Text('Archive class'),
                    ),
                ],
              ),
              if (klass.isArchived) ...<Widget>[
                const SizedBox(height: 8),
                Text(
                  kArchivedClassReason,
                  style: Theme.of(context).textTheme.bodyLarge,
                ),
              ],
              const SizedBox(height: 16),
              Text('Teacher', style: Theme.of(context).textTheme.labelLarge),
              const SizedBox(height: 4),
              if (klass.teacherId.isEmpty)
                _unassignedChip()
              else
                Tooltip(
                  message: teacherLabel,
                  child: Text(
                    teacherLabel,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodyLarge,
                  ),
                ),
              if (!klass.isArchived)
                TextButton(
                  key: Key('class-reassign-${klass.classId}'),
                  onPressed:
                      _submitting ? null : () => _showReassignDialog(klass),
                  child: const Text('Reassign teacher'),
                ),
              const SizedBox(height: 24),
              Row(
                children: <Widget>[
                  Text(
                    'Students',
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                  const SizedBox(width: 8),
                  Text(
                    countCaption,
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                ],
              ),
              if (klass.studentIds.isEmpty) ...<Widget>[
                const SizedBox(height: 8),
                Text(
                  kRosterEmptyHeading,
                  style: Theme.of(context).textTheme.labelLarge,
                ),
                const SizedBox(height: 4),
                Text(
                  kRosterEmptyBody,
                  style: Theme.of(context).textTheme.bodyLarge,
                ),
              ] else
                for (final uid in klass.studentIds)
                  _studentRow(klass, uid, students),
              if (!klass.isArchived) ...<Widget>[
                const SizedBox(height: 8),
                TextButton(
                  key: Key('class-add-student-${klass.classId}'),
                  onPressed:
                      _submitting ? null : () => _showAddStudentDialog(klass),
                  child: const Text('Add student'),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _pagination() {
    if (_loadingMore) {
      return const Padding(
        padding: EdgeInsets.all(8),
        child: Center(
          child: SizedBox(
            key: Key('admin-classes-loading-more'),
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
        key: const Key('admin-classes-load-more'),
        onPressed: _loadMore,
        child: const Text('Load more'),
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
          Text('Classes', style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 16),
          if (_actionError != null) ...<Widget>[
            ErrorBanner(message: _actionError!),
            if (_actionRetry != null)
              TextButton(
                onPressed: _submitting ? null : _actionRetry,
                child: const Text('Retry'),
              ),
            const SizedBox(height: 16),
          ],
          _createForm(),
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
                if (_loadError == kAdminAccessDeniedCopy)
                  Text(
                    kAdminAccessDeniedCopy,
                    style: Theme.of(context).textTheme.bodyLarge,
                  )
                else ...<Widget>[
                  ErrorBanner(message: _loadError!),
                  TextButton(onPressed: _load, child: const Text('Retry')),
                ],
              ],
            )
          else if (_classes.isEmpty)
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(kAdminClassesEmptyBody),
                TextButton(
                  onPressed: () => _classIdFocus.requestFocus(),
                  child: const Text('Create Class'),
                ),
              ],
            )
          else
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                for (var i = 0; i < _classes.length; i++) ...<Widget>[
                  if (i > 0) const SizedBox(height: 16),
                  _classCard(_classes[i]),
                ],
                if (_paginationError != null) ...<Widget>[
                  const SizedBox(height: 16),
                  ErrorBanner(message: _paginationError!),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                      key: const Key('admin-classes-load-more-retry'),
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
