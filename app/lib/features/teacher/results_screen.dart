// Teacher results (TEACH-06, A-15, D-06, T-04-30). A strictly read-only view
// of GET /api/teacher/exams/:examId/submissions. Ownership is enforced by the
// server from the verified token: a 403 renders the fail-closed copy and no
// submission data. No mark, answer key or timing authority is trusted here,
// and no edit control is ever built (T-04-30). No notification-center surface
// is added (A-UI-NOTIF-CENTER).
import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'roster_screen.dart' show teacherUidProvider;

const String kTeacherResultsEmptyBody =
    'No submissions yet. Results appear here after students submit.';
const String kTeacherResultsErrorCopy =
    "We couldn't load this. Check your connection and try again.";
const String kTeacherResultsCta = 'Back to exams';
const String kForbiddenCopy = "You don't have access to this.";
const String kAutoSubmittedLabel = 'Auto-submitted';

/// One submission row. Only the four displayed fields are read from the
/// response; no answer key or correct index is ever consumed on the client.
class TeacherSubmission {
  const TeacherSubmission({
    required this.studentId,
    required this.marksObtained,
    required this.submittedAt,
    this.autoSubmitted = false,
  });

  final String studentId;
  final int marksObtained;
  final int submittedAt;
  final bool autoSubmitted;

  factory TeacherSubmission.fromJson(Map<String, dynamic> json) {
    return TeacherSubmission(
      studentId: (json['student_id'] as String?) ?? '',
      marksObtained: (json['marks_obtained'] as num?)?.toInt() ?? 0,
      submittedAt: _readMillis(json['submitted_at']),
      autoSubmitted: json['auto_submitted'] == true,
    );
  }

  // Firestore Timestamp serialises as {_seconds, _nanoseconds}; older payloads
  // may carry epoch millis or an ISO string. Everything is server-sourced.
  static int _readMillis(Object? value) {
    if (value is num) return value.toInt();
    if (value is String) {
      final millis = int.tryParse(value);
      if (millis != null) return millis;
      return DateTime.tryParse(value)?.millisecondsSinceEpoch ?? 0;
    }
    if (value is Map) {
      final seconds = value['_seconds'];
      if (seconds is num) {
        return seconds.toInt() * 1000 +
            ((value['_nanoseconds'] as num?)?.toInt() ?? 0) ~/ 1000000;
      }
      final millis = value['milliseconds'];
      if (millis is num) return millis.toInt();
    }
    return 0;
  }
}

String submittedTimeLabel(int millis) {
  if (millis <= 0) return '—';
  return DateTime.fromMillisecondsSinceEpoch(millis, isUtc: true)
      .toIso8601String();
}

/// Ownership-scoped fetch. A missing uid is fail-closed with no API call, and
/// Riverpod's default background retry is disabled for a bounded request.
final teacherSubmissionsProvider =
    FutureProvider.family<List<TeacherSubmission>, String>((ref, examId) async {
  final uid = ref.watch(teacherUidProvider);
  if (uid == null || uid.isEmpty) return const <TeacherSubmission>[];

  final body = await ref
      .watch(apiClientProvider)
      .getJson('teacher/exams/$examId/submissions');
  if (body is! List) {
    throw const ApiException(
      statusCode: 502,
      code: 'INVALID_RESPONSE',
      message: 'Malformed submissions response',
    );
  }
  return body
      .whereType<Map>()
      .map((m) => TeacherSubmission.fromJson(Map<String, dynamic>.from(m)))
      .toList();
}, retry: (retryCount, error) => null);

class ResultsScreen extends ConsumerWidget {
  const ResultsScreen({
    super.key,
    required this.examId,
    required this.examTitle,
  });

  final String examId;
  final String examTitle;

  Widget _row(TeacherSubmission submission) {
    return Card(
      key: const Key('submission-row'),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(
              'Student: ${submission.studentId}',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 8),
            Text('Marks obtained: ${submission.marksObtained}'),
            const SizedBox(height: 8),
            Text('Submitted: ${submittedTimeLabel(submission.submittedAt)}'),
            if (submission.autoSubmitted) ...<Widget>[
              const SizedBox(height: 8),
              const Chip(
                label: Text(kAutoSubmittedLabel),
                backgroundColor: Color(0xFFE8F0FE),
              ),
            ],
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asyncSubmissions = ref.watch(teacherSubmissionsProvider(examId));

    return Scaffold(
      appBar: AppBar(title: const Text('Results')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text('Results', style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 8),
            Text(
              examTitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: 16),
            asyncSubmissions.when(
              loading: () => const Padding(
                padding: EdgeInsets.all(16),
                child: SizedBox(
                  width: 40,
                  height: 40,
                  child: CircularProgressIndicator(),
                ),
              ),
              error: (error, _) {
                final forbidden =
                    error is ApiException && error.statusCode == 403;
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    ErrorBanner(
                      message: forbidden
                          ? kForbiddenCopy
                          : kTeacherResultsErrorCopy,
                    ),
                    TextButton(
                      onPressed: () =>
                          ref.invalidate(teacherSubmissionsProvider(examId)),
                      child: const Text('Retry'),
                    ),
                  ],
                );
              },
              data: (rows) {
                if (rows.isEmpty) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      const Text(
                        'Nothing here yet',
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 16),
                      Text(
                        kTeacherResultsEmptyBody,
                        style: Theme.of(context).textTheme.bodyMedium,
                      ),
                      const SizedBox(height: 16),
                      TextButton(
                        onPressed: () => Navigator.of(context).maybePop(),
                        child: const Text(kTeacherResultsCta),
                      ),
                    ],
                  );
                }
                return Column(
                  children: <Widget>[
                    for (var i = 0; i < rows.length; i++) ...<Widget>[
                      if (i > 0) const SizedBox(height: 16),
                      _row(rows[i]),
                    ],
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
