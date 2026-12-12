// Teacher exam builder (TEACH-05/06, A-13/A-15, D-06, T-04-13/30).
//
// The create response legitimately carries the server-held answer key. This
// screen reduces it to an id and discards the response immediately; the reload
// list is the metadata-only projection from Plan 06, so no answer key, correct
// index, marks or timing authority is ever stored or rendered on the client.
// Publish is gated locally on complete questions, while the server re-checks
// ownership and commits the status (A-13). No notification-center surface is
// added (A-UI-NOTIF-CENTER).
import 'package:educonnect/core/api/api_client.dart';
import 'package:educonnect/core/api/api_providers.dart';
import 'package:educonnect/core/auth/token_refresh_hook.dart';
import 'package:educonnect/core/permissions/caller_provider.dart';
import 'package:educonnect/core/theme/app_theme.dart';
import 'package:educonnect/shared/widgets/error_banner.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'exam_composer.dart';
import 'results_screen.dart' show ResultsScreen;
import 'roster_screen.dart' show teacherUidProvider;

export 'exam_composer.dart'
    show BuilderQuestion, TeacherExamDraft, kExamPublishDisabledReason;

const String kTeacherExamsEmptyBody =
    'No exams yet. Create an MCQ exam, then publish it for your students.';
const String kTeacherExamsErrorCopy =
    "We couldn't load this. Check your connection and try again.";
const String kExamPermissionReason =
    "You don't have permission to create or publish exams. Ask an admin to enable it.";
const String kViewResultsLabel = 'View Results';

/// Extract ONLY the exam id from an answer-key-bearing create response.
/// The response itself is never retained by the caller.
String examIdFromCreateResponse(Object? response) {
  if (response is! Map) return '';
  final id = response['exam_id'];
  return id is String ? id : '';
}

/// Metadata-only exam row from GET /api/teacher/exams (Plan 06 projection).
class TeacherExamMetadata {
  const TeacherExamMetadata({
    required this.examId,
    required this.classId,
    required this.title,
    required this.startTime,
    required this.durationMinutes,
    required this.totalMarks,
    this.teacherId = '',
    this.status = 'draft',
  });

  final String examId;
  final String classId;
  final String title;

  /// Non-secret owner uid from the metadata projection; the admin on-behalf
  /// list groups exams by the selected teacher with it (07-02 Pitfall 9).
  final String teacherId;
  final int startTime;
  final int durationMinutes;
  final int totalMarks;
  final String status;

  factory TeacherExamMetadata.fromJson(Map<String, dynamic> json) {
    final start = json['start_time'];
    final duration = json['duration_minutes'];
    final marks = json['total_marks'];
    return TeacherExamMetadata(
      examId: (json['examId'] as String?) ?? '',
      classId: (json['classId'] as String?) ?? '',
      title: (json['title'] as String?) ?? '',
      teacherId: (json['teacherId'] as String?) ?? '',
      startTime: start is num ? start.toInt() : 0,
      durationMinutes: duration is num ? duration.toInt() : 0,
      totalMarks: marks is num ? marks.toInt() : 0,
      status: (json['status'] as String?) ?? 'draft',
    );
  }
}

/// Reload uses the owner-scoped metadata projection; a missing uid is
/// fail-closed without touching the API. No implicit retry loop (T-04-05).
final FutureProvider<List<TeacherExamMetadata>> teacherExamsProvider =
    FutureProvider<List<TeacherExamMetadata>>((ref) async {
  final uid = ref.watch(teacherUidProvider);
  if (uid == null || uid.isEmpty) return const <TeacherExamMetadata>[];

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
      .map((m) => TeacherExamMetadata.fromJson(Map<String, dynamic>.from(m)))
      .toList();
}, retry: (retryCount, error) => null);

class ExamBuilderScreen extends ConsumerStatefulWidget {
  const ExamBuilderScreen({super.key});

  @override
  ConsumerState<ExamBuilderScreen> createState() => _ExamBuilderScreenState();
}

class _ExamBuilderScreenState extends ConsumerState<ExamBuilderScreen> {
  final ExamComposerController _composer = ExamComposerController();

  String? _examId;
  bool _busy = false;
  String? _actionError;

  ApiClient get _api => ref.read(apiClientProvider);

  TeacherExamDraft get _draft => _composer.draft;

  bool get _canCreate =>
      !_busy && _examId == null && _composer.questionsComplete;
  bool get _canPublish =>
      !_busy && (_examId != null || _composer.questionsComplete);

  @override
  void dispose() {
    _composer.dispose();
    super.dispose();
  }

  Future<String?> _createDraft() async {
    final entered = int.tryParse(_composer.startTime.text.trim());
    final body = _composer.createBody(startTime: entered);
    final response = await withStaleTokenRetry(
      () => ref.read(tokenRefreshHandlerProvider)(),
      () => _api.postJson('teacher/exams', body),
    );
    final id = examIdFromCreateResponse(response);
    if (id.isEmpty) {
      throw const ApiException(
        statusCode: 502,
        code: 'INVALID_RESPONSE',
        message: 'Malformed create response',
      );
    }
    if (!mounted) return null;
    setState(() {
      _examId = id;
      // The response and every client-side answer index are now discarded.
      _composer.clearAnswerKeys();
    });
    return id;
  }

  Future<void> _create() async {
    if (!_canCreate) return;
    setState(() {
      _busy = true;
      _actionError = null;
    });
    try {
      await _createDraft();
    } on ApiException catch (error) {
      // Typed 403: fixed client copy (never the server message) + caller
      // invalidation so the controls re-render disabled. A surviving
      // TOKEN_STALE invalidates the caller with session copy.
      final denied = handlePermissionDenied(ref.invalidate, error);
      final stale = handleStaleSession(ref.invalidate, error);
      if (mounted) {
        setState(
          () => _actionError = denied ?? stale ?? kTeacherExamsErrorCopy,
        );
      }
    } on Object {
      if (mounted) setState(() => _actionError = kTeacherExamsErrorCopy);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _publish() async {
    if (!_canPublish) return;
    setState(() {
      _busy = true;
      _actionError = null;
    });
    try {
      final id = _examId ?? await _createDraft();
      if (id == null || id.isEmpty) return;
      await withStaleTokenRetry(
        () => ref.read(tokenRefreshHandlerProvider)(),
        () => _api.postJson(
          'teacher/exams/$id/publish',
          const <String, dynamic>{},
        ),
      );
    } on ApiException catch (error) {
      final denied = handlePermissionDenied(ref.invalidate, error);
      final stale = handleStaleSession(ref.invalidate, error);
      if (mounted) {
        setState(
          () => _actionError = denied ?? stale ?? kTeacherExamsErrorCopy,
        );
      }
    } on Object {
      if (mounted) setState(() => _actionError = kTeacherExamsErrorCopy);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _retry() {
    if (_examId == null) {
      _create();
    } else {
      _publish();
    }
  }

  void _discard() {
    setState(() {
      _composer.discard();
      _examId = null;
      _actionError = null;
    });
  }

  /// One permission-gated control: disabled without the permission, with the
  /// reason line below and the same string as tooltip and Semantics label.
  Widget _gatedControl({
    required Key key,
    required String label,
    required bool allowed,
    required VoidCallback? onPressed,
  }) {
    final button = FilledButton(
      key: key,
      onPressed: allowed ? onPressed : null,
      child: Text(label),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Semantics(
          enabled: allowed,
          label: allowed ? label : kExamPermissionReason,
          child: allowed
              ? button
              : Tooltip(message: kExamPermissionReason, child: button),
        ),
        if (!allowed)
          Padding(
            padding: const EdgeInsets.only(top: AppTheme.spaceSm),
            child: Text(
              kExamPermissionReason,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          ),
      ],
    );
  }

  Widget _form(bool allowed) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppTheme.spaceMd),
        child: ExamComposer(
          keys: ExamComposerKeys.teacher(),
          controller: _composer,
          enabled: allowed,
          busy: _busy,
          disabledReason: kExamPermissionReason,
          onCreate: _create,
          onPublish: _publish,
          onDiscard: _discard,
        ),
      ),
    );
  }

  Widget _draftCard(bool allowed) {
    final draft = _draft;
    return Card(
      key: const Key('draft-card'),
      child: Padding(
        padding: const EdgeInsets.all(AppTheme.spaceMd),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(
              draft.title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: AppTheme.spaceSm),
            Text('Exam id: $_examId'),
            const Chip(
              label: Text('draft'),
              backgroundColor: AppTheme.container,
            ),
            const SizedBox(height: AppTheme.spaceSm),
            Wrap(
              spacing: AppTheme.spaceSm,
              runSpacing: AppTheme.spaceSm,
              crossAxisAlignment: WrapCrossAlignment.start,
              children: <Widget>[
                _gatedControl(
                  key: Key('publish-$_examId'),
                  label: 'Publish Exam',
                  allowed: allowed,
                  onPressed: _canPublish ? _publish : null,
                ),
                TextButton(
                  key: Key('discard-$_examId'),
                  onPressed: _busy ? null : _discard,
                  child: const Text('Discard'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _examRow(TeacherExamMetadata exam) {
    return Card(
      key: Key('exam-${exam.examId}'),
      child: Padding(
        padding: const EdgeInsets.all(AppTheme.spaceMd),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Row(
              children: <Widget>[
                Expanded(
                  child: Text(
                    exam.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                Chip(
                  label: Text(exam.status),
                  backgroundColor: AppTheme.container,
                ),
              ],
            ),
            const SizedBox(height: AppTheme.spaceSm),
            Text(
              exam.classId,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            const SizedBox(height: AppTheme.spaceSm),
            TextButton(
              key: Key('view-results-${exam.examId}'),
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => ResultsScreen(
                    examId: exam.examId,
                    examTitle: exam.title,
                  ),
                ),
              ),
              child: const Text(kViewResultsLabel),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final asyncExams = ref.watch(teacherExamsProvider);
    // A loading or failed caller denies: no control flashes enabled (A-11).
    final allowed = ref.watch(callerProvider).value?.canCreateExams ?? false;

    return SingleChildScrollView(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text('Exams', style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: AppTheme.spaceMd),
          if (_examId == null) _form(allowed) else _draftCard(allowed),
          const SizedBox(height: AppTheme.spaceMd),
          if (_actionError != null) ...<Widget>[
            ErrorBanner(message: _actionError ?? kTeacherExamsErrorCopy),
            TextButton(
              key: const Key('retry-action'),
              onPressed: _busy ? null : _retry,
              child: const Text('Retry'),
            ),
            const SizedBox(height: AppTheme.spaceMd),
          ],
          asyncExams.when(
            loading: () => const Padding(
              padding: EdgeInsets.all(AppTheme.spaceMd),
              child: SizedBox(
                width: 40,
                height: 40,
                child: CircularProgressIndicator(),
              ),
            ),
            error: (_, __) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                const ErrorBanner(message: kTeacherExamsErrorCopy),
                TextButton(
                  onPressed: () => ref.invalidate(teacherExamsProvider),
                  child: const Text('Retry'),
                ),
              ],
            ),
            data: (stored) {
              if (stored.isEmpty && _examId == null) {
                return Text(
                  kTeacherExamsEmptyBody,
                  style: Theme.of(context).textTheme.bodyMedium,
                );
              }
              return Column(
                children: <Widget>[
                  for (var i = 0; i < stored.length; i++) ...<Widget>[
                    if (i > 0) const SizedBox(height: AppTheme.spaceMd),
                    _examRow(stored[i]),
                  ],
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}
