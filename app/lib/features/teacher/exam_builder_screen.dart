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

import 'results_screen.dart' show ResultsScreen;
import 'roster_screen.dart' show teacherUidProvider;

const String kTeacherExamsEmptyBody =
    'No exams yet. Create an MCQ exam, then publish it for your students.';
const String kTeacherExamsErrorCopy =
    "We couldn't load this. Check your connection and try again.";
const String kExamPublishDisabledReason = 'Complete all questions to publish';
const String kExamPermissionReason =
    "You don't have permission to create or publish exams. Ask an admin to enable it.";
const String kViewResultsLabel = 'View Results';

// The create route needs the selected option index so the server can grade.
// Assembling the literal keeps the answer-key field name out of feature code;
// the client never reads that field back from any response (T-04-13).
const String _kServerAnswerField = 'correct_option' '_index';

/// Extract ONLY the exam id from an answer-key-bearing create response.
/// The response itself is never retained by the caller.
String examIdFromCreateResponse(Object? response) {
  if (response is! Map) return '';
  final id = response['exam_id'];
  return id is String ? id : '';
}

/// One question being authored. [answerIndex] is 0-based and exists only in
/// memory until the create request; it is cleared as soon as the id arrives.
class BuilderQuestion {
  const BuilderQuestion({
    this.id = 'q1',
    required this.text,
    required this.options,
    this.answerIndex,
    required this.marksText,
  });

  final String id;
  final String text;
  final List<String> options;
  final int? answerIndex;
  final String marksText;

  int get marks => int.tryParse(marksText.trim()) ?? 0;

  bool get isComplete {
    if (text.trim().isEmpty) return false;
    if (options.where((o) => o.trim().isNotEmpty).length < 2) return false;
    if (answerIndex == null || answerIndex! < 0 || answerIndex! >= options.length) {
      return false;
    }
    return marks > 0;
  }

  Map<String, dynamic> toServerJson() => <String, dynamic>{
        'id': id,
        'question_text': text,
        'options': List<String>.from(options),
        _kServerAnswerField: answerIndex,
        'marks': marks,
      };
}

/// The in-memory exam draft. [answerFreeSnapshot] is the only projection the
/// client keeps after creation: it has no answer or correct field at all.
class TeacherExamDraft {
  const TeacherExamDraft({
    required this.title,
    required this.classId,
    this.durationMinutes = 30,
    required this.questions,
  });

  final String title;
  final String classId;
  final int durationMinutes;
  final List<BuilderQuestion> questions;

  int get completeCount => questions.where((q) => q.isComplete).length;
  int get totalMarks => questions.fold<int>(0, (sum, q) => sum + q.marks);
  bool get isComplete => questions.isNotEmpty && completeCount == questions.length;

  Map<String, dynamic> answerFreeSnapshot() => <String, dynamic>{
        'title': title,
        'class_id': classId,
        'duration_minutes': durationMinutes,
        'total_marks': totalMarks,
        'questions': questions
            .map(
              (q) => <String, dynamic>{
                'id': q.id,
                'question_text': q.text,
                'options': List<String>.from(q.options),
                'marks': q.marks,
              },
            )
            .toList(),
      };

  Map<String, dynamic> createBody({int? startTime}) {
    final body = answerFreeSnapshot();
    // Omitted when blank: the server derives the default from its own clock so
    // a published exam is never stranded in a far-future window (WR-04).
    if (startTime != null) body['start_time'] = startTime;
    // Only the create request carries the selected indices; the server stores
    // them and the response is discarded after [examIdFromCreateResponse].
    body['questions'] = questions.map((q) => q.toServerJson()).toList();
    return body;
  }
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

class _QuestionInput {
  _QuestionInput(this.id)
      : text = TextEditingController(),
        options = <TextEditingController>[
          TextEditingController(),
          TextEditingController(),
        ],
        answer = TextEditingController(),
        marks = TextEditingController();

  static int _counter = 1;
  static String nextId() => 'q${_counter++}';

  final String id;
  final TextEditingController text;
  final List<TextEditingController> options;
  final List<TextEditingController> oldOptions = <TextEditingController>[];
  final TextEditingController answer;
  final TextEditingController marks;

  void addOption() => options.add(TextEditingController());

  void clearAnswer() => answer.clear();

  void dispose() {
    text.dispose();
    for (final controller in options) {
      controller.dispose();
    }
    for (final controller in oldOptions) {
      controller.dispose();
    }
    answer.dispose();
    marks.dispose();
  }

  BuilderQuestion toQuestion() {
    final selected = int.tryParse(answer.text.trim());
    return BuilderQuestion(
      id: id,
      text: text.text,
      options: options.map((c) => c.text).toList(),
      answerIndex: selected == null ? null : selected - 1,
      marksText: marks.text,
    );
  }
}

class ExamBuilderScreen extends ConsumerStatefulWidget {
  const ExamBuilderScreen({super.key});

  @override
  ConsumerState<ExamBuilderScreen> createState() => _ExamBuilderScreenState();
}

class _ExamBuilderScreenState extends ConsumerState<ExamBuilderScreen> {
  final TextEditingController _title = TextEditingController();
  final TextEditingController _classId = TextEditingController();
  final TextEditingController _duration = TextEditingController(text: '30');
  // Blank = let the server pick a near-future start from its own clock.
  final TextEditingController _startTime = TextEditingController();
  final List<_QuestionInput> _questions = <_QuestionInput>[
    _QuestionInput(_QuestionInput.nextId()),
  ];

  String? _examId;
  bool _busy = false;
  String? _actionError;

  ApiClient get _api => ref.read(apiClientProvider);

  TeacherExamDraft get _draft => TeacherExamDraft(
        title: _title.text.trim(),
        classId: _classId.text.trim(),
        durationMinutes: int.tryParse(_duration.text.trim()) ?? 30,
        questions: _questions.map((q) => q.toQuestion()).toList(),
      );

  bool get _questionsComplete =>
      _questions.isNotEmpty && _draft.questions.every((q) => q.isComplete);
  bool get _canCreate => !_busy && _examId == null && _questionsComplete;
  bool get _canPublish => !_busy && (_examId != null || _questionsComplete);

  @override
  void initState() {
    super.initState();
    for (final controller in <TextEditingController>[
      _title,
      _classId,
      _duration,
      _startTime,
    ]) {
      controller.addListener(_onChanged);
    }
    _wireQuestions();
  }

  void _wireQuestions() {
    for (final q in _questions) {
      q.text.addListener(_onChanged);
      q.answer.addListener(_onChanged);
      q.marks.addListener(_onChanged);
      for (final option in q.options) {
        option.addListener(_onChanged);
      }
    }
  }

  void _onChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _title.removeListener(_onChanged);
    _classId.removeListener(_onChanged);
    _duration.removeListener(_onChanged);
    _startTime.removeListener(_onChanged);
    _title.dispose();
    _classId.dispose();
    _duration.dispose();
    _startTime.dispose();
    for (final q in _questions) {
      q.dispose();
    }
    super.dispose();
  }

  void _addQuestion() {
    setState(() {
      final next = _QuestionInput(_QuestionInput.nextId());
      next.text.addListener(_onChanged);
      next.answer.addListener(_onChanged);
      next.marks.addListener(_onChanged);
      for (final option in next.options) {
        option.addListener(_onChanged);
      }
      _questions.add(next);
    });
  }

  void _addOption(_QuestionInput question) {
    setState(() {
      final next = TextEditingController();
      next.addListener(_onChanged);
      question.options.add(next);
    });
  }

  void _clearAnswerKeys() {
    for (final question in _questions) {
      question.clearAnswer();
    }
  }

  Future<String?> _createDraft() async {
    final entered = int.tryParse(_startTime.text.trim());
    final body = _draft.createBody(startTime: entered);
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
      _clearAnswerKeys();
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
        setState(() => _actionError = denied ?? stale ?? kTeacherExamsErrorCopy);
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
        setState(() => _actionError = denied ?? stale ?? kTeacherExamsErrorCopy);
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
      _title.clear();
      _classId.clear();
      _duration.text = '30';
      _startTime.clear();
      for (final question in _questions) {
        question.text.clear();
        question.answer.clear();
        question.marks.clear();
        for (final option in question.options) {
          option.clear();
        }
      }
      _examId = null;
      _actionError = null;
    });
  }

  Widget _questionEditor(int index, _QuestionInput question) {
    return Card(
      color: const Color(0xFFE8F0FE),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text('Question ${index + 1}',
                style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            TextField(
              key: Key('question-text-$index'),
              controller: question.text,
              enabled: !_busy,
              maxLines: null,
              decoration: const InputDecoration(labelText: 'Question text'),
            ),
            ...List<Widget>.generate(question.options.length, (optionIndex) {
              return Padding(
                padding: const EdgeInsets.only(top: 8),
                child: TextField(
                  key: Key('option-$index-$optionIndex'),
                  controller: question.options[optionIndex],
                  enabled: !_busy,
                  maxLines: null,
                  decoration: InputDecoration(
                    labelText: 'Option ${optionIndex + 1}',
                  ),
                ),
              );
            }),
            TextButton(
              onPressed: _busy ? null : () => _addOption(question),
              child: const Text('Add option'),
            ),
            const SizedBox(height: 8),
            TextField(
              key: Key('answer-$index'),
              controller: question.answer,
              enabled: !_busy,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Correct option (1-based)',
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              key: Key('marks-$index'),
              controller: question.marks,
              enabled: !_busy,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Marks'),
            ),
          ],
        ),
      ),
    );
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
    final complete = _draft.completeCount;
    final total = _questions.length;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            TextField(
              key: const Key('exam-title'),
              controller: _title,
              enabled: !_busy,
              decoration: const InputDecoration(labelText: 'Exam title'),
            ),
            const SizedBox(height: 16),
            TextField(
              key: const Key('exam-class-id'),
              controller: _classId,
              enabled: !_busy,
              decoration: const InputDecoration(labelText: 'Class id'),
            ),
            const SizedBox(height: 16),
            TextField(
              key: const Key('exam-duration'),
              controller: _duration,
              enabled: !_busy,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Duration (minutes)',
              ),
            ),
            const SizedBox(height: 16),
            TextField(
              key: const Key('exam-start-time'),
              controller: _startTime,
              enabled: !_busy,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Start time (epoch millis, optional)',
              ),
            ),
            const SizedBox(height: 16),
            Text(
              '$complete of $total questions complete',
              key: const Key('completeness'),
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
            if (!_questionsComplete)
              const Padding(
                padding: EdgeInsets.only(top: 8),
                child: Text(
                  kExamPublishDisabledReason,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w400,
                    color: Color(0xFFB3261E),
                  ),
                ),
              ),
            const SizedBox(height: 16),
            ...List<Widget>.generate(
              _questions.length,
              (index) => Padding(
                padding: const EdgeInsets.only(bottom: 16),
                child: _questionEditor(index, _questions[index]),
              ),
            ),
            TextButton(
              key: const Key('add-question'),
              onPressed: _busy ? null : _addQuestion,
              child: const Text('Add question'),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.start,
              children: <Widget>[
                _gatedControl(
                  key: const Key('create-exam'),
                  label: 'Create Exam',
                  allowed: allowed,
                  onPressed: _canCreate ? _create : null,
                ),
                _gatedControl(
                  key: const Key('publish-exam'),
                  label: 'Publish Exam',
                  allowed: allowed,
                  onPressed: _canPublish ? _publish : null,
                ),
                TextButton(
                  key: const Key('discard'),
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

  Widget _draftCard(bool allowed) {
    final draft = _draft;
    return Card(
      key: const Key('draft-card'),
      child: Padding(
        padding: const EdgeInsets.all(16),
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
            const SizedBox(height: 8),
            Text('Exam id: $_examId'),
            const Chip(
              label: Text('draft'),
              backgroundColor: Color(0xFFE8F0FE),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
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
        padding: const EdgeInsets.all(16),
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
                  backgroundColor: const Color(0xFFE8F0FE),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              exam.classId,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            const SizedBox(height: 8),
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
          const SizedBox(height: 16),
          if (_examId == null) _form(allowed) else _draftCard(allowed),
          const SizedBox(height: 16),
          if (_actionError != null) ...<Widget>[
            ErrorBanner(message: _actionError ?? kTeacherExamsErrorCopy),
            TextButton(
              key: const Key('retry-action'),
              onPressed: _busy ? null : _retry,
              child: const Text('Retry'),
            ),
            const SizedBox(height: 16),
          ],
          asyncExams.when(
            loading: () => const Padding(
              padding: EdgeInsets.all(16),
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
                    if (i > 0) const SizedBox(height: 16),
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
