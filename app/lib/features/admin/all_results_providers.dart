// Admin results aggregation for BHLF-03: every teacher's exams and their
// submissions through the one bearer-token ApiClient. Filters only narrow the
// server data the admin may already read; they never widen access (T-07-14).
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_providers.dart';

/// Rows revealed per chunk on the results screen.
const int kResultsChunkSize = 25;

const ApiException _kInvalidExamResponse = ApiException(
  statusCode: 502,
  code: 'INVALID_RESPONSE',
  message: 'Malformed exam list',
);

const ApiException _kInvalidResultResponse = ApiException(
  statusCode: 502,
  code: 'INVALID_RESPONSE',
  message: 'Malformed submissions response',
);

const ApiException _kInvalidClassResponse = ApiException(
  statusCode: 502,
  code: 'INVALID_RESPONSE',
  message: 'Malformed class list',
);

/// One exam row from GET /api/teacher/exams (the admin branch returns every
/// teacher's exams). `teacherId` is the non-secret owner uid.
class AdminExamSummary {
  const AdminExamSummary({
    required this.examId,
    required this.classId,
    required this.title,
    required this.teacherId,
    required this.status,
  });

  final String examId;
  final String classId;
  final String title;
  final String teacherId;
  final String status;

  factory AdminExamSummary.fromJson(Map<String, dynamic> json) {
    return AdminExamSummary(
      examId: (json['examId'] as String?) ?? '',
      classId: (json['classId'] as String?) ?? '',
      title: (json['title'] as String?) ?? '',
      teacherId: (json['teacherId'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'draft',
    );
  }
}

/// One class row from GET /api/admin/classes.
class AdminClassSummary {
  const AdminClassSummary({required this.classId, required this.batchName});

  final String classId;
  final String batchName;

  String get label => batchName.isEmpty ? classId : batchName;

  factory AdminClassSummary.fromJson(Map<String, dynamic> json) {
    return AdminClassSummary(
      classId: (json['class_id'] as String?) ?? '',
      batchName: (json['batch_name'] as String?) ?? '',
    );
  }
}

/// One submission joined with its exam metadata. Read-only: no mark, answer or
/// timing authority is trusted here.
class AdminResultRow {
  const AdminResultRow({
    required this.submissionId,
    required this.studentId,
    required this.examTitle,
    required this.classId,
    required this.teacherId,
    required this.marksObtained,
    required this.submittedAt,
    required this.autoSubmitted,
  });

  final String submissionId;
  final String studentId;
  final String examTitle;
  final String classId;
  final String teacherId;
  final int marksObtained;
  final DateTime? submittedAt;
  final bool autoSubmitted;

  factory AdminResultRow.fromSubmission(
    Map<String, dynamic> json,
    AdminExamSummary exam,
  ) {
    return AdminResultRow(
      submissionId: (json['submission_id'] as String?) ?? '',
      studentId: (json['student_id'] as String?) ?? '',
      examTitle: exam.title,
      classId: exam.classId,
      teacherId: exam.teacherId,
      marksObtained: (json['marks_obtained'] as num?)?.toInt() ?? 0,
      submittedAt: parseSubmittedAt(json['submitted_at']),
      autoSubmitted: json['auto_submitted'] == true,
    );
  }
}

/// Firestore Timestamp serialises as {_seconds, _nanoseconds}; older payloads
/// may carry epoch millis or an ISO string. Everything is server-sourced.
DateTime? parseSubmittedAt(Object? value) {
  if (value is num) {
    return DateTime.fromMillisecondsSinceEpoch(value.toInt());
  }
  if (value is String) {
    final millis = int.tryParse(value);
    if (millis != null) return DateTime.fromMillisecondsSinceEpoch(millis);
    return DateTime.tryParse(value);
  }
  if (value is Map) {
    final seconds = value['_seconds'];
    if (seconds is num) {
      final nanos = (value['_nanoseconds'] as num?)?.toInt() ?? 0;
      return DateTime.fromMillisecondsSinceEpoch(
        seconds.toInt() * 1000 + nanos ~/ 1000000,
      );
    }
    final millis = value['milliseconds'];
    if (millis is num) {
      return DateTime.fromMillisecondsSinceEpoch(millis.toInt());
    }
  }
  return null;
}

/// Staged/applied results filters. Value equality keeps one family provider
/// instance per distinct filter pair, so a rebuild is not a refetch.
class AdminResultsFilters {
  const AdminResultsFilters({this.classId, this.examId});

  final String? classId;
  final String? examId;

  bool get isActive => classId != null || examId != null;

  @override
  bool operator ==(Object other) =>
      other is AdminResultsFilters &&
      other.classId == classId &&
      other.examId == examId;

  @override
  int get hashCode => Object.hash(classId, examId);
}

/// Every exam visible to the admin (GET teacher/exams admin branch).
///
/// `retry` is disabled deliberately: a failed read renders the canonical copy
/// with an explicit Retry action, never an unbounded background loop.
final FutureProvider<List<AdminExamSummary>> adminExamsProvider =
    FutureProvider<List<AdminExamSummary>>((ref) async {
  final body = await ref.watch(apiClientProvider).getJson('teacher/exams');
  if (body is! List) throw _kInvalidExamResponse;
  return body
      .whereType<Map>()
      .map((map) => AdminExamSummary.fromJson(Map<String, dynamic>.from(map)))
      .toList();
}, retry: (retryCount, error) => null);

/// Every class visible to the admin (GET admin/classes).
final FutureProvider<List<AdminClassSummary>> adminClassesProvider =
    FutureProvider<List<AdminClassSummary>>((ref) async {
  final body = await ref.watch(apiClientProvider).getJson('admin/classes');
  if (body is! List) throw _kInvalidClassResponse;
  return body
      .whereType<Map>()
      .map((map) => AdminClassSummary.fromJson(Map<String, dynamic>.from(map)))
      .toList();
}, retry: (retryCount, error) => null);

/// All submissions for the exams matching [filters], one row per submission,
/// newest first. A class-only or exam-only filter is valid; both empty means
/// every exam. Rows are de-duplicated by submission id.
final allResultsProvider =
    FutureProvider.family<List<AdminResultRow>, AdminResultsFilters>(
        (ref, filters) async {
  final exams = await ref.watch(adminExamsProvider.future);
  final matching = exams
      .where(
        (exam) =>
            (filters.classId == null || exam.classId == filters.classId) &&
            (filters.examId == null || exam.examId == filters.examId),
      )
      .toList();

  final api = ref.watch(apiClientProvider);
  final rows = <String, AdminResultRow>{};
  for (final exam in matching) {
    final body = await api.getJson('teacher/exams/${exam.examId}/submissions');
    if (body is! List) throw _kInvalidResultResponse;
    for (final raw in body.whereType<Map>()) {
      final row = AdminResultRow.fromSubmission(
        Map<String, dynamic>.from(raw),
        exam,
      );
      rows.putIfAbsent(row.submissionId, () => row);
    }
  }

  final ordered = rows.values.toList()
    ..sort((a, b) {
      final aMillis = a.submittedAt?.millisecondsSinceEpoch;
      final bMillis = b.submittedAt?.millisecondsSinceEpoch;
      if (aMillis != bMillis) {
        if (aMillis == null) return 1;
        if (bMillis == null) return -1;
        return bMillis.compareTo(aMillis);
      }
      return a.submissionId.compareTo(b.submissionId);
    });
  return ordered;
}, retry: (retryCount, error) => null);
