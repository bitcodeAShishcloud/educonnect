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

/// Signed-in uid from the auth stream, never from a form or response body.
/// Watching the stream (instead of FirebaseAuth.instance directly) keeps the
/// seam overridable in widget tests with no Firebase initialisation.
final Provider<String?> teacherUidProvider = Provider<String?>((ref) {
  return ref.watch(authStateProvider).value?.uid;
});

/// A client-readable class projection. Only the fields the roster renders are
/// consumed; no authority field is read from the document.
class TeacherClass {
  const TeacherClass({
    required this.classId,
    required this.batchName,
    required this.teacherId,
    required this.studentIds,
  });

  final String classId;
  final String batchName;
  final String teacherId;
  final List<String> studentIds;

  factory TeacherClass.fromJson(Map<String, dynamic> json) {
    final students = json['student_ids'];
    return TeacherClass(
      classId: (json['class_id'] as String?) ?? '',
      batchName: (json['batch_name'] as String?) ?? '',
      teacherId: (json['teacher_id'] as String?) ?? '',
      studentIds: students is List
          ? students.whereType<String>().toList()
          : const <String>[],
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
              _classCard(owned[i]),
            ],
          ],
        );
      },
    );
  }

  Widget _classCard(TeacherClass klass) {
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
            Text(
              klass.batchName,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 8),
            Text('Students: $students'),
          ],
        ),
      ),
    );
  }
}
