// On-behalf list projections (BHLF-01/02, A-06/A-07). Each family key is the
// selected teacher uid: an empty uid issues no request at all, and the admin
// branch of the teacher read is filtered client-side by the non-secret owner
// projection. The selection never changes the bearer token.
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show FutureProviderFamily;

import '../../core/api/api_client.dart';
import '../../core/api/api_providers.dart';
import '../teacher/exam_builder_screen.dart' show TeacherExamMetadata;
import '../teacher/meetings_screen.dart' show TeacherMeeting;

/// The selected teacher's meetings. Admin GET teacher/meetings returns every
/// meeting, so the filter is what narrows it to the target; `teacherId` is the
/// non-secret owner uid from the metadata projection (07-01).
final FutureProviderFamily<List<TeacherMeeting>, String>
    onBehalfMeetingsProvider =
    FutureProvider.family<List<TeacherMeeting>, String>((ref, uid) async {
  if (uid.isEmpty) return const <TeacherMeeting>[];
  final body = await ref.watch(apiClientProvider).getJson('teacher/meetings');
  if (body is! List) {
    throw const ApiException(
      statusCode: 502,
      code: 'INVALID_RESPONSE',
      message: 'Malformed meeting list',
    );
  }
  return body
      .whereType<Map>()
      .map((raw) => TeacherMeeting.fromJson(Map<String, dynamic>.from(raw)))
      .where((meeting) => meeting.teacherId == uid)
      .toList();
}, retry: (retryCount, error) => null);

/// The selected teacher's exams. Admin GET teacher/exams returns every exam,
/// so the filter is what narrows it to the target; `teacherId` is the
/// non-secret owner uid from the metadata projection (07-02).
final FutureProviderFamily<List<TeacherExamMetadata>, String>
    onBehalfExamsProvider =
    FutureProvider.family<List<TeacherExamMetadata>, String>((ref, uid) async {
  if (uid.isEmpty) return const <TeacherExamMetadata>[];
  final body = await ref.watch(apiClientProvider).getJson('teacher/exams');
  if (body is! List) {
    throw const ApiException(
      statusCode: 502,
      code: 'INVALID_RESPONSE',
      message: 'Malformed exam list',
    );
  }
  return body
      .whereType<Map>()
      .map((raw) =>
          TeacherExamMetadata.fromJson(Map<String, dynamic>.from(raw)))
      .where((exam) => exam.teacherId == uid)
      .toList();
}, retry: (retryCount, error) => null);
