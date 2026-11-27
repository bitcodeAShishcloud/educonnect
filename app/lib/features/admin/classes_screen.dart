// Admin class management (ADMIN-02, D-06, A-02/A-03, T-04-07). The client
// renders and posts form values but owns no authority: class_id uniqueness is
// server-side idempotency, membership merges in a Firestore transaction, and
// created_at is never sent by this screen.
import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
export 'package:educonnect/features/admin/users_screen.dart'
    show kDestructiveColor;
import 'package:educonnect/features/admin/users_screen.dart'
    show kDestructiveColor;
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

const String kAdminClassesEmptyBody =
    'No classes yet. Create a class, then assign teachers and students to it.';
const String kAdminClassesErrorCopy =
    "We couldn't load this. Check your connection and try again.";
const String kUnassignedLabel = 'Unassigned';
const String kInvalidClassIdCopy = 'Enter a valid class id.';

/// A real teacher account from GET /api/admin/users (WR-09).
class AdminTeacherChoice {
  const AdminTeacherChoice({required this.uid, required this.label});

  final String uid;
  final String label;
}

/// Real teacher UIDs/email pairs — never the fictional t1..t4 ids. The list is
/// admin-role-gated and owner-free; an unavailable list degrades to empty and
/// the class's own stored teacher_id is shown as a fallback item, so no class
/// is silently reassigned to a made-up account.
final FutureProvider<List<AdminTeacherChoice>> adminTeacherChoicesProvider =
    FutureProvider<List<AdminTeacherChoice>>((ref) async {
  final body = await ref.watch(apiClientProvider).getJson('admin/users');
  if (body is! List) return const <AdminTeacherChoice>[];
  final teachers = <AdminTeacherChoice>[];
  for (final raw in body.whereType<Map>()) {
    final data = Map<String, dynamic>.from(raw);
    if (data['role'] != 'teacher') continue;
    final uid = (data['uid'] as String?) ?? '';
    if (uid.isEmpty) continue;
    final email = (data['email'] as String?) ?? '';
    teachers.add(AdminTeacherChoice(uid: uid, label: email.isNotEmpty ? email : uid));
  }
  teachers.sort((a, b) => a.label.compareTo(b.label));
  return teachers;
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

class AdminClass {
  const AdminClass({
    required this.classId,
    required this.batchName,
    required this.teacherId,
    required this.studentIds,
  });

  final String classId;
  final String batchName;
  final String teacherId;
  final List<String> studentIds;

  factory AdminClass.fromJson(Map<String, dynamic> json) {
    final students = json['student_ids'];
    return AdminClass(
      classId: (json['class_id'] as String?) ?? '',
      batchName: (json['batch_name'] as String?) ?? '',
      teacherId: (json['teacher_id'] as String?) ?? '',
      studentIds: students is List
          ? students.whereType<String>().toList()
          : const <String>[],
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

  final Map<String, TextEditingController> _rowStudents =
      <String, TextEditingController>{};
  final Map<String, String> _rowTeacher = <String, String>{};

  List<AdminClass> _classes = const <AdminClass>[];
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
    _classId.dispose();
    _batchName.dispose();
    _teacherId.dispose();
    _studentIds.dispose();
    _classIdFocus.dispose();
    for (final controller in _rowStudents.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    if (!mounted) return;
    setState(() {
      _loading = true;
      _loadError = null;
    });
    try {
      final body = await _api.getJson('admin/classes');
      final list = (body as List?) ?? const <Object>[];
      final classes = list
          .whereType<Map>()
          .map((map) => AdminClass.fromJson(Map<String, dynamic>.from(map)))
          .toList();
      if (!mounted) return;
      setState(() {
        _classes = classes;
        _loading = false;
      });
    } on Object {
      if (!mounted) return;
      setState(() {
        _classes = const <AdminClass>[];
        _loadError = kAdminClassesErrorCopy;
        _loading = false;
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
    } on Object {
      if (!mounted) return;
      setState(() => _actionError = kAdminClassesErrorCopy);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  TextEditingController _studentsController(AdminClass klass) {
    return _rowStudents.putIfAbsent(
      klass.classId,
      () => TextEditingController(text: klass.studentIds.join(', ')),
    );
  }

  Future<void> _assign(AdminClass klass) async {
    final teacher = _rowTeacher[klass.classId] ?? klass.teacherId;
    final students = _parseUids(_studentsController(klass).text);
    setState(() {
      _submitting = true;
      _actionError = null;
    });
    try {
      await _api.patchJson(
        'admin/classes/${klass.classId}',
        <String, dynamic>{'teacher_id': teacher, 'student_ids': students},
      );
      await _load();
    } on Object {
      if (!mounted) return;
      setState(() => _actionError = kAdminClassesErrorCopy);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _delete(AdminClass klass) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext dialogContext) => AlertDialog(
        title: const Text('Delete class'),
        content: Text(
          'Delete ${klass.batchName}? Teachers and students will lose access to this class. This cannot be undone.',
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
      await _api.deleteJson('admin/classes/${klass.classId}');
      await _load();
    } on Object {
      if (!mounted) return;
      setState(() => _actionError = kAdminClassesErrorCopy);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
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

  Widget _classRow(AdminClass klass) {
    final choices =
        ref.watch(adminTeacherChoicesProvider).value ?? const <AdminTeacherChoice>[];
    final selectedTeacher = _rowTeacher[klass.classId] ?? klass.teacherId;
    final known = choices.any((choice) => choice.uid == selectedTeacher);
    final items = <DropdownMenuItem<String>>[
      if (selectedTeacher.isEmpty)
        const DropdownMenuItem<String>(value: '', child: Text(kUnassignedLabel)),
      ...choices.map(
        (choice) => DropdownMenuItem<String>(
          value: choice.uid,
          child: Text(choice.label),
          key: Key('teacher-choice-${choice.uid}'),
        ),
      ),
      // Preserve a stored real UID that is missing from the current user list.
      if (selectedTeacher.isNotEmpty && !known)
        DropdownMenuItem<String>(
          value: selectedTeacher,
          child: Text(selectedTeacher),
        ),
    ];

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Row(
              children: <Widget>[
                Expanded(
                  child: Text(
                    klass.batchName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                  ),
                ),
                IconButton(
                  key: Key('delete-${klass.classId}'),
                  icon: const Icon(Icons.delete_outline, color: kDestructiveColor),
                  tooltip: 'Delete class',
                  onPressed: _submitting ? null : () => _delete(klass),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: <Widget>[
                Text('Teacher:', style: Theme.of(context).textTheme.labelLarge),
                const SizedBox(width: 8),
                if (klass.teacherId.isEmpty) _unassignedChip(),
                DropdownButton<String>(
                  key: Key('teacher-${klass.classId}'),
                  value: selectedTeacher.isEmpty ? '' : selectedTeacher,
                  items: items,
                  onChanged: _submitting
                      ? null
                      : (value) => setState(() {
                            if (value != null) _rowTeacher[klass.classId] = value;
                          }),
                ),
              ],
            ),
            Row(
              children: <Widget>[
                Text('Students:', style: Theme.of(context).textTheme.labelLarge),
                const SizedBox(width: 8),
                if (klass.studentIds.isEmpty) _unassignedChip(),
              ],
            ),
            TextField(
              key: Key('students-${klass.classId}'),
              controller: _studentsController(klass),
              enabled: !_submitting,
              decoration: const InputDecoration(
                labelText: 'Student ids (comma separated)',
              ),
            ),
            const SizedBox(height: 8),
            TextButton(
              key: Key('assign-${klass.classId}'),
              onPressed: _submitting ? null : () => _assign(klass),
              child: const Text('Assign'),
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
          Text('Classes', style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 16),
          if (_actionError != null) const ErrorBanner(message: kAdminClassesErrorCopy),
          if (_actionError != null) const SizedBox(height: 16),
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
                const ErrorBanner(message: kAdminClassesErrorCopy),
                TextButton(onPressed: _load, child: const Text('Retry')),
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
              children: <Widget>[
                for (var i = 0; i < _classes.length; i++) ...<Widget>[
                  if (i > 0) const SizedBox(height: 16),
                  _classRow(_classes[i]),
                ],
              ],
            ),
        ],
      ),
    );
  }
}
