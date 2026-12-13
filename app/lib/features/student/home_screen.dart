// Student home surface (STUD-01, D-06). Four independently-loaded sections:
// Classes come from client-readable Firestore documents, Products from the
// signed-in user's assigned_products, while Meetings and Exams come from
// room-name-free / answer-key-free server projections. Every field is
// whitelisted into a small model: no exam questions, answer key or Jitsi room
// secret ever reaches client state.
//
// Meetings rows carry the Join Class CTA that opens the Plan 10 authorized
// in-app Jitsi join with the server-generated room secret (D-03). No
// notification-center surface is introduced here (A-UI-NOTIF-CENTER);
// push/toast stays in the dashboard.
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_providers.dart';
import '../../core/auth/auth_providers.dart';
import '../../shared/widgets/empty_state.dart';
import '../../shared/widgets/error_banner.dart';

// Verbatim section headings and copy from 04-UI-SPEC.md.
const String kStudentClassesHeading = 'Classes';
const String kStudentMeetingsHeading = 'Meetings';
const String kStudentProductsHeading = 'Products';
const String kStudentExamsHeading = 'Exams';

const String kStudentClassesEmptyBody = kEmptyStateBody;
const String kStudentMeetingsEmptyBody = kEmptyStateBody;
const String kStudentProductsEmptyBody = kEmptyStateBody;
const String kStudentExamsEmptyBody =
    "No exams available right now. Your teacher's published exams appear here during their window.";
const String kStudentHomeErrorCopy =
    "We couldn't load this. Check your connection and try again.";
const String kJoinClassLabel = 'Join Class';
const String kStartExamLabel = 'Start Exam';

/// Read-only reason line for an archived class (09-UI-SPEC, verbatim). The
/// same copy is rendered by every member-facing surface.
const String kArchivedClassReason =
    'This class is archived and read-only. Its meetings are cancelled and its '
    'exams are closed; existing submissions and results stay readable.';

/// Whitelisted class row. No student_uid list, answer key or authority field.
class StudentClassInfo {
  const StudentClassInfo({
    required this.id,
    required this.name,
    required this.teacherName,
    this.archivedAt,
  });

  final String id;
  final String name;
  final String teacherName;
  final DateTime? archivedAt;

  bool get isArchived => archivedAt != null;

  /// Defensive parse of the additive archive marker: absent or null means the
  /// class is active; any other value marks it archived (Firestore documents
  /// carry a Timestamp, JSON/tests a string or number).
  factory StudentClassInfo.fromMap(Map<String, dynamic> data) {
    final rawArchived = data['archived_at'];
    DateTime? parsed;
    if (rawArchived is Timestamp) {
      parsed = rawArchived.toDate();
    } else if (rawArchived is String) {
      parsed = DateTime.tryParse(rawArchived);
    } else if (rawArchived is num) {
      parsed = DateTime.fromMillisecondsSinceEpoch(rawArchived.toInt());
    } else if (rawArchived is Map) {
      final seconds = rawArchived['seconds'] ?? rawArchived['_seconds'];
      if (seconds is num) {
        parsed = DateTime.fromMillisecondsSinceEpoch(seconds.toInt() * 1000);
      }
    }
    return StudentClassInfo(
      id: (data['class_id'] ?? '').toString(),
      name: (data['batch_name'] ?? '').toString(),
      teacherName: (data['teacher_id'] ?? '').toString(),
      archivedAt: rawArchived == null
          ? null
          : (parsed ?? DateTime.fromMillisecondsSinceEpoch(0)),
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
        'id': id,
        'name': name,
        'teacherName': teacherName,
      };
}

class StudentMeetingInfo {
  const StudentMeetingInfo({
    required this.id,
    required this.title,
    required this.status,
  });

  final String id;
  final String title;
  final String status;

  /// Advisory only: the server join gate stays authoritative (A-08-17).
  bool get isCancelled => status == 'cancelled';

  Map<String, Object?> toJson() => <String, Object?>{
        'id': id,
        'title': title,
        'status': status,
      };
}

class StudentProductInfo {
  const StudentProductInfo({required this.id, required this.name});

  final String id;
  final String name;

  Map<String, Object?> toJson() => <String, Object?>{'id': id, 'name': name};
}

/// The seven-field exam metadata projection from Plan 08, minus `classId`,
/// `status` and `start_time` kept as typed values. Questions and correct-option
/// data are deliberately absent by construction (D-06, T-04-18).
class StudentExamInfo {
  const StudentExamInfo({
    required this.examId,
    required this.title,
    required this.startTimeMillis,
    required this.durationMinutes,
    required this.totalMarks,
    required this.status,
  });

  final String examId;
  final String title;
  final int startTimeMillis;
  final int durationMinutes;
  final int totalMarks;
  final String status;

  Map<String, Object?> toJson() => <String, Object?>{
        'examId': examId,
        'title': title,
        'startTimeMillis': startTimeMillis,
        'durationMinutes': durationMinutes,
        'totalMarks': totalMarks,
        'status': status,
      };
}

/// Injectable seam: tests supply a fake and never open Firestore or Firebase.
abstract class StudentHomeSource {
  Future<List<StudentClassInfo>> readClasses(String uid);
  Future<List<StudentMeetingInfo>> readMeetings(String uid);
  Future<List<StudentProductInfo>> readProducts(String uid);
  Future<List<StudentExamInfo>> readExams();
}

/// Production source. Firestore reads stay within the client-readable rules;
/// exams and meetings come only from server projections because the raw
/// collections are deny-all for students (D-06, CR-02).
class FirestoreStudentHomeSource implements StudentHomeSource {
  FirestoreStudentHomeSource({
    required this.apiClient,
    FirebaseFirestore? firestore,
  }) : _firestore = firestore;

  final ApiClient apiClient;
  final FirebaseFirestore? _firestore;

  FirebaseFirestore get _db => _firestore ?? FirebaseFirestore.instance;

  @override
  Future<List<StudentClassInfo>> readClasses(String uid) async {
    final snap = await _db
        .collection('classes')
        .where('student_ids', arrayContains: uid)
        .get();
    final rows = snap.docs
        .map((doc) => StudentClassInfo.fromMap(doc.data()))
        .toList()
      ..sort((a, b) => a.name.compareTo(b.name));
    return rows;
  }

  @override
  Future<List<StudentMeetingInfo>> readMeetings(String uid) async {
    // Raw `meetings` reads are denied by firestore.rules: the room name is a
    // bearer capability. The server returns an enrollment-scoped,
    // room-name-free projection instead (CR-02/WR-03). `uid` is not sent — the
    // verified token is the only identity source.
    final body = await apiClient.getJson('student/meetings');
    if (body is! List) {
      throw const ApiException(
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        message: 'Malformed meeting list response',
      );
    }
    final rows = body.whereType<Map>().map((raw) {
      final data = Map<String, dynamic>.from(raw);
      return StudentMeetingInfo(
        id: (data['meeting_id'] ?? '').toString(),
        title: (data['title'] ?? '').toString(),
        status: (data['status'] ?? 'scheduled').toString(),
      );
    }).toList()
      ..sort((a, b) => a.title.compareTo(b.title));
    return rows;
  }

  @override
  Future<List<StudentProductInfo>> readProducts(String uid) async {
    final snap = await _db.collection('users').doc(uid).get();
    final raw = snap.data()?['assigned_products'];
    if (raw is! List) return <StudentProductInfo>[];
    return raw
        .whereType<String>()
        .map((id) => StudentProductInfo(id: id, name: id))
        .toList()
      ..sort((a, b) => a.name.compareTo(b.name));
  }

  @override
  Future<List<StudentExamInfo>> readExams() async {
    final body = await apiClient.getJson('student/exams');
    if (body is! List) {
      throw const ApiException(
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        message: 'Malformed exam list response',
      );
    }
    return body.whereType<Map>().map((raw) {
      final start = raw['start_time'];
      final duration = raw['duration_minutes'];
      final marks = raw['total_marks'];
      return StudentExamInfo(
        examId: (raw['examId'] ?? '').toString(),
        title: (raw['title'] ?? '').toString(),
        startTimeMillis: start is num ? start.toInt() : 0,
        durationMinutes: duration is num ? duration.toInt() : 0,
        totalMarks: marks is num ? marks.toInt() : 0,
        status: (raw['status'] ?? '').toString(),
      );
    }).toList();
  }
}

/// UID is a UX seam only; every read is authorized on the server/rules.
final Provider<String> studentUidProvider = Provider<String>((ref) {
  return ref.watch(authStateProvider).value?.uid ?? '';
});

final Provider<StudentHomeSource> studentHomeSourceProvider =
    Provider<StudentHomeSource>((ref) {
  return FirestoreStudentHomeSource(apiClient: ref.watch(apiClientProvider));
});

final studentClassesProvider =
    FutureProvider.family<List<StudentClassInfo>, String>((ref, uid) async {
  return ref.watch(studentHomeSourceProvider).readClasses(uid);
});

final studentMeetingsProvider =
    FutureProvider.family<List<StudentMeetingInfo>, String>((ref, uid) async {
  return ref.watch(studentHomeSourceProvider).readMeetings(uid);
});

final studentProductsProvider =
    FutureProvider.family<List<StudentProductInfo>, String>((ref, uid) async {
  return ref.watch(studentHomeSourceProvider).readProducts(uid);
});

final FutureProvider<List<StudentExamInfo>> studentExamsProvider =
    FutureProvider<List<StudentExamInfo>>((ref) async {
  return ref.watch(studentHomeSourceProvider).readExams();
});

/// One home surface with four independently recoverable sections. Both
/// navigation callbacks are injected so the surface stays testable without a
/// router or credentials. [onJoinMeeting] receives only the meeting id; the
/// room secret is fetched server-side by the meeting screen it opens (D-06).
class StudentHomeScreen extends ConsumerWidget {
  const StudentHomeScreen({
    super.key,
    this.onStartExam,
    this.onJoinMeeting,
  });

  final ValueChanged<String>? onStartExam;
  final ValueChanged<String>? onJoinMeeting;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final uid = ref.watch(studentUidProvider);
    final classes = ref.watch(studentClassesProvider(uid));
    final meetings = ref.watch(studentMeetingsProvider(uid));
    final products = ref.watch(studentProductsProvider(uid));
    final exams = ref.watch(studentExamsProvider);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: <Widget>[
        _HomeSection<List<StudentClassInfo>>(
          label: 'classes',
          heading: kStudentClassesHeading,
          state: classes,
          emptyCopy: kStudentClassesEmptyBody,
          onRetry: () => ref.invalidate(studentClassesProvider(uid)),
          items: classes.value ?? const <StudentClassInfo>[],
          itemBuilder: (item) => _Row(
            title: item.name,
            subtitle: item.teacherName.isEmpty
                ? null
                : 'Teacher: ${item.teacherName}',
            reason: item.isArchived ? kArchivedClassReason : null,
            trailing: item.isArchived
                ? Chip(
                    key: Key('class-status-${item.id}'),
                    avatar: const Icon(Icons.archive_outlined, size: 18),
                    label: Text(
                      'Archived',
                      style: Theme.of(context).textTheme.labelLarge,
                    ),
                    backgroundColor: const Color(0xFFE8F0FE),
                  )
                : null,
          ),
        ),
        _HomeSection<List<StudentMeetingInfo>>(
          label: 'meetings',
          heading: kStudentMeetingsHeading,
          state: meetings,
          emptyCopy: kStudentMeetingsEmptyBody,
          onRetry: () => ref.invalidate(studentMeetingsProvider(uid)),
          items: meetings.value ?? const <StudentMeetingInfo>[],
          itemBuilder: (item) => _Row(
            title: item.title,
            subtitle: 'Status: ${item.status}',
            trailing: item.isCancelled
                ? const Chip(label: Text('cancelled'))
                : FilledButton(
                    key: Key('join-meeting-${item.id}'),
                    style: FilledButton.styleFrom(
                        minimumSize: const Size(48, 48)),
                    onPressed: () => onJoinMeeting?.call(item.id),
                    child: const Text(kJoinClassLabel),
                  ),
          ),
        ),
        _HomeSection<List<StudentProductInfo>>(
          label: 'products',
          heading: kStudentProductsHeading,
          state: products,
          emptyCopy: kStudentProductsEmptyBody,
          onRetry: () => ref.invalidate(studentProductsProvider(uid)),
          items: products.value ?? const <StudentProductInfo>[],
          itemBuilder: (item) => _Row(title: item.name),
        ),
        _HomeSection<List<StudentExamInfo>>(
          label: 'exams',
          heading: kStudentExamsHeading,
          state: exams,
          emptyCopy: kStudentExamsEmptyBody,
          onRetry: () => ref.invalidate(studentExamsProvider),
          items: exams.value ?? const <StudentExamInfo>[],
          itemBuilder: (item) => _Row(
            title: item.title,
            subtitle: 'Total marks: ${item.totalMarks}',
            trailing: FilledButton(
              key: Key('start-exam-${item.examId}'),
              style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: () => onStartExam?.call(item.examId),
              child: const Text(kStartExamLabel),
            ),
          ),
        ),
      ],
    );
  }
}

class _HomeSection<T> extends StatelessWidget {
  const _HomeSection({
    required this.label,
    required this.heading,
    required this.state,
    required this.emptyCopy,
    required this.onRetry,
    required this.items,
    required this.itemBuilder,
    this.footer,
  });

  final String label;
  final String heading;
  final AsyncValue<T> state;
  final String emptyCopy;
  final VoidCallback onRetry;
  final List<dynamic> items;
  final Widget Function(dynamic) itemBuilder;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            heading,
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          if (state.isLoading)
            SizedBox(
              key: Key('home-skeleton-$label'),
              height: 48,
              child: const LinearProgressIndicator(),
            )
          else if (state.hasError)
            _SectionError(message: emptyCopy, onRetry: onRetry)
          else if (items.isEmpty)
            Text(
              emptyCopy,
              key: Key('home-empty-$label'),
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w400),
            )
          else
            for (var i = 0; i < items.length; i++) ...<Widget>[
              if (i > 0) const SizedBox(height: 16),
              itemBuilder(items[i]),
            ],
          if (footer != null) ...<Widget>[const SizedBox(height: 8), footer!],
        ],
      ),
    );
  }
}

class _SectionError extends StatelessWidget {
  const _SectionError({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        const ErrorBanner(message: kStudentHomeErrorCopy),
        TextButton(
          style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
          onPressed: onRetry,
          child: const Text('Retry'),
        ),
      ],
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.title, this.subtitle, this.trailing, this.reason});

  final String title;
  final String? subtitle;
  final Widget? trailing;

  /// Full-width read-only explanation rendered under the row (archived class).
  final String? reason;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: <Widget>[
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style:
                    const TextStyle(fontSize: 16, fontWeight: FontWeight.w400),
              ),
              if (subtitle != null)
                Text(
                  subtitle!,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                      fontSize: 14, fontWeight: FontWeight.w600),
                ),
              if (reason != null)
                Text(
                  reason!,
                  style: const TextStyle(
                      fontSize: 16, fontWeight: FontWeight.w400),
                ),
            ],
          ),
        ),
        if (trailing != null) trailing!,
      ],
    );
  }
}
