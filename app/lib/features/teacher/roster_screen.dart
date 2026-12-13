// Teacher roster (TEACH-01, A-06, T-04-11). Classes are client-readable under
// the shipped rules, so the screen reads them and filters by the signed-in uid
// from the auth stream. The filter is UX only: a forged section or form value
// cannot reveal another teacher's data because every write route re-checks
// ownership in the service from the verified token (D-06).
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:educonnect/core/auth/auth_providers.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

const String kTeacherRosterEmptyBody =
    'No classes assigned. Once an admin assigns you to a class, your students will appear here.';
const String kTeacherRosterErrorCopy =
    "We couldn't load this. Check your connection and try again.";
const String kNeutralStudentLabel = 'Student';

/// Read-only reason line for an archived class (09-UI-SPEC, verbatim). The
/// same copy is rendered by every member-facing surface.
const String kArchivedClassReason =
    'This class is archived and read-only. Its meetings are cancelled and its '
    'exams are closed; existing submissions and results stay readable.';

/// Signed-in uid from the auth stream, never from a form or response body.
/// Watching the stream (instead of FirebaseAuth.instance directly) keeps the
/// seam overridable in widget tests with no Firebase initialisation.
final Provider<String?> teacherUidProvider = Provider<String?>((ref) {
  return ref.watch(authStateProvider).value?.uid;
});

/// A client-readable class projection. Only the fields the roster renders are
/// consumed; no authority field is read from the document.
/// Defensive parse of the additive archive marker: absent or null means the
/// class is active; any other value marks it archived (documents read through
/// the Firestore SDK carry a Timestamp, tests and JSON a string or number).
DateTime? parseArchivedAt(Object? raw) {
  if (raw == null) return null;
  if (raw is Timestamp) return raw.toDate();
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

class TeacherClass {
  const TeacherClass({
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

  factory TeacherClass.fromJson(Map<String, dynamic> json) {
    final students = json['student_ids'];
    final rawArchived = json['archived_at'];
    final parsed = parseArchivedAt(rawArchived);
    return TeacherClass(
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

/// Reads classes for the current teacher. A missing uid yields an empty list,
/// never a Firestore call, so an unauthenticated shell stays fail-closed and
/// widget tests need no credentials.
final FutureProvider<List<TeacherClass>> teacherClassesProvider =
    FutureProvider<List<TeacherClass>>((ref) async {
  final uid = ref.watch(teacherUidProvider);
  if (uid == null || uid.isEmpty) return const <TeacherClass>[];

  final snapshot = await FirebaseFirestore.instance
      .collection('classes')
      .where('teacher_id', isEqualTo: uid)
      .get();
  return snapshot.docs
      .map((doc) => TeacherClass.fromJson(doc.data()))
      .toList();
});

class RosterScreen extends ConsumerWidget {
  const RosterScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final uid = ref.watch(teacherUidProvider);
    final asyncClasses = ref.watch(teacherClassesProvider);

    return asyncClasses.when(
      loading: () => const Padding(
        padding: EdgeInsets.all(16),
        child: SizedBox(width: 40, height: 40, child: CircularProgressIndicator()),
      ),
      error: (_, __) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          const ErrorBanner(message: kTeacherRosterErrorCopy),
          TextButton(
            onPressed: () => ref.invalidate(teacherClassesProvider),
            child: const Text('Retry'),
          ),
        ],
      ),
      data: (classes) {
        // Explicit second filter: the provider may be overridden in tests, and
        // ownership must hold at the rendering boundary too (T-04-11).
        final owned = classes.where((c) => c.teacherId == uid).toList();
        if (owned.isEmpty) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(
                kTeacherRosterEmptyBody,
                style: Theme.of(context).textTheme.bodyMedium,
              ),
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text('Classes', style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 16),
            for (var i = 0; i < owned.length; i++) ...<Widget>[
              if (i > 0) const SizedBox(height: 16),
              _classCard(context, owned[i]),
            ],
          ],
        );
      },
    );
  }

  Widget _classCard(BuildContext context, TeacherClass klass) {
    final students = klass.studentIds.isEmpty
        ? kNeutralStudentLabel
        : klass.studentIds.join(', ');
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
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                if (klass.isArchived) ...<Widget>[
                  const SizedBox(width: 8),
                  Chip(
                    key: Key('class-status-${klass.classId}'),
                    avatar: const Icon(Icons.archive_outlined, size: 18),
                    label: Text(
                      'Archived',
                      style: Theme.of(context).textTheme.labelLarge,
                    ),
                    backgroundColor: const Color(0xFFE8F0FE),
                  ),
                ],
              ],
            ),
            if (klass.isArchived) ...<Widget>[
              const SizedBox(height: 8),
              Text(
                kArchivedClassReason,
                style: Theme.of(context).textTheme.bodyLarge,
              ),
            ],
            const SizedBox(height: 8),
            Text('Students: $students'),
          ],
        ),
      ),
    );
  }
}
