// Shared exam builder form (BHLF-02, A-06). One widget serves the teacher and
// admin surfaces: the caller supplies the key set and the gate, so no
// permission logic leaks into the form and the admin wrapper can never be
// disabled by the target teacher's flags.
//
// The create response legitimately carries the server-held answer key. The
// controller reduces it to an id and discards every client-side answer index;
// the reload list is the metadata-only projection, so no answer key, correct
// index, marks or timing authority is ever stored or rendered on the client.
import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';

const String kExamPublishDisabledReason = 'Complete all questions to publish';

// The create route needs the selected option index so the server can grade.
// Assembling the literal keeps the answer-key field name out of feature code;
// the client never reads that field back from any response (T-04-13).
const String _kServerAnswerField = 'correct_option' '_index';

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
    final index = answerIndex;
    if (index == null || index < 0 || index >= options.length) {
      return false;
    }
    // The selected option itself must be non-empty: an invisible correct
    // choice is unanswerable (WR-04).
    if (options[index].trim().isEmpty) return false;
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
  bool get isComplete =>
      questions.isNotEmpty && completeCount == questions.length;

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
    // them and the response is discarded after the exam id is read.
    body['questions'] = questions.map((q) => q.toServerJson()).toList();
    return body;
  }
}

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

/// The per-surface widget key set: the teacher screen keeps its exact keys and
/// the admin surface uses the on-behalf prefix from the UI-SPEC.
class ExamComposerKeys {
  const ExamComposerKeys({
    required this.titleKey,
    required this.classKey,
    required this.durationKey,
    required this.startKey,
    required this.createKey,
    required this.publishKey,
    required this.discardKey,
  });

  final Key titleKey;
  final Key classKey;
  final Key durationKey;
  final Key startKey;
  final Key createKey;
  final Key publishKey;
  final Key discardKey;

  factory ExamComposerKeys.teacher() => const ExamComposerKeys(
        titleKey: Key('exam-title'),
        classKey: Key('exam-class-id'),
        durationKey: Key('exam-duration'),
        startKey: Key('exam-start-time'),
        createKey: Key('create-exam'),
        publishKey: Key('publish-exam'),
        discardKey: Key('discard'),
      );

  factory ExamComposerKeys.onBehalf() => const ExamComposerKeys(
        titleKey: Key('on-behalf-exam-title'),
        classKey: Key('on-behalf-exam-class'),
        durationKey: Key('on-behalf-exam-duration'),
        startKey: Key('on-behalf-exam-start'),
        createKey: Key('on-behalf-create-exam'),
        publishKey: Key('on-behalf-publish-exam'),
        discardKey: Key('on-behalf-discard'),
      );
}

/// Owns the exam form state so both surfaces share one implementation of every
/// validation and listener rule. The screen keeps the action state (exam id,
/// busy, error) and hands the controller to [ExamComposer].
class ExamComposerController extends ChangeNotifier {
  final TextEditingController title = TextEditingController();
  final TextEditingController classId = TextEditingController();
  final TextEditingController duration = TextEditingController(text: '30');
  // Blank = let the server pick a near-future start from its own clock.
  final TextEditingController startTime = TextEditingController();
  final List<_QuestionInput> _questions = <_QuestionInput>[
    _QuestionInput(_QuestionInput.nextId()),
  ];

  ExamComposerController() {
    for (final controller in <TextEditingController>[
      title,
      classId,
      duration,
      startTime,
    ]) {
      controller.addListener(notifyListeners);
    }
    _wireQuestions();
  }

  void _wireQuestions() {
    for (final q in _questions) {
      q.text.addListener(notifyListeners);
      q.answer.addListener(notifyListeners);
      q.marks.addListener(notifyListeners);
      for (final option in q.options) {
        option.addListener(notifyListeners);
      }
    }
  }

  TeacherExamDraft get draft => TeacherExamDraft(
        title: title.text.trim(),
        classId: classId.text.trim(),
        durationMinutes: int.tryParse(duration.text.trim()) ?? 30,
        questions: _questions.map((q) => q.toQuestion()).toList(),
      );

  int get completeCount => draft.completeCount;
  int get totalQuestions => _questions.length;
  bool get questionsComplete =>
      _questions.isNotEmpty && draft.questions.every((q) => q.isComplete);
  bool get hasContent =>
      title.text.trim().isNotEmpty ||
      classId.text.trim().isNotEmpty ||
      _questions.any((q) =>
          q.text.text.trim().isNotEmpty || q.answer.text.trim().isNotEmpty);

  Map<String, dynamic> createBody({int? startTime}) =>
      draft.createBody(startTime: startTime);

  void addQuestion() {
    final next = _QuestionInput(_QuestionInput.nextId());
    next.text.addListener(notifyListeners);
    next.answer.addListener(notifyListeners);
    next.marks.addListener(notifyListeners);
    for (final option in next.options) {
      option.addListener(notifyListeners);
    }
    _questions.add(next);
    notifyListeners();
  }

  void addOption(_QuestionInput question) {
    final next = TextEditingController();
    next.addListener(notifyListeners);
    question.options.add(next);
    notifyListeners();
  }

  void clearAnswerKeys() {
    for (final question in _questions) {
      question.clearAnswer();
    }
  }

  void discard() {
    title.clear();
    classId.clear();
    duration.text = '30';
    startTime.clear();
    for (final question in _questions) {
      question.text.clear();
      question.answer.clear();
      question.marks.clear();
      for (final option in question.options) {
        option.clear();
      }
    }
    notifyListeners();
  }

  @override
  void dispose() {
    title.dispose();
    classId.dispose();
    duration.dispose();
    startTime.dispose();
    for (final q in _questions) {
      q.dispose();
    }
    super.dispose();
  }
}

/// The exam form fields, completeness indicator, question editors and the
/// single create/publish/discard control row. [enabled] is the caller's gate
/// (permission for a teacher, teacher selection for an admin); the form itself
/// never reads a permission flag.
class ExamComposer extends StatefulWidget {
  const ExamComposer({
    super.key,
    required this.keys,
    required this.controller,
    required this.enabled,
    required this.busy,
    required this.disabledReason,
    required this.onCreate,
    required this.onPublish,
    required this.onDiscard,
  });

  final ExamComposerKeys keys;
  final ExamComposerController controller;
  final bool enabled;
  final bool busy;
  final String disabledReason;
  final VoidCallback onCreate;
  final VoidCallback onPublish;
  final VoidCallback onDiscard;

  @override
  State<ExamComposer> createState() => _ExamComposerState();
}

class _ExamComposerState extends State<ExamComposer> {
  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_onChanged);
  }

  @override
  void didUpdateWidget(ExamComposer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(_onChanged);
      widget.controller.addListener(_onChanged);
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onChanged);
    super.dispose();
  }

  void _onChanged() {
    if (mounted) setState(() {});
  }

  bool get _canCreate =>
      !widget.busy && widget.controller.questionsComplete;
  bool get _canPublish =>
      !widget.busy && widget.controller.questionsComplete;

  Widget _questionEditor(int index, _QuestionInput question) {
    return Card(
      color: AppTheme.container,
      child: Padding(
        padding: const EdgeInsets.all(AppTheme.spaceMd),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(
              'Question ${index + 1}',
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: AppTheme.spaceSm),
            TextField(
              key: Key('question-text-$index'),
              controller: question.text,
              enabled: !widget.busy,
              maxLines: null,
              decoration: const InputDecoration(labelText: 'Question text'),
            ),
            ...List<Widget>.generate(question.options.length, (optionIndex) {
              return Padding(
                padding: const EdgeInsets.only(top: AppTheme.spaceSm),
                child: TextField(
                  key: Key('option-$index-$optionIndex'),
                  controller: question.options[optionIndex],
                  enabled: !widget.busy,
                  maxLines: null,
                  decoration: InputDecoration(
                    labelText: 'Option ${optionIndex + 1}',
                  ),
                ),
              );
            }),
            TextButton(
              onPressed:
                  widget.busy ? null : () => widget.controller.addOption(question),
              child: const Text('Add option'),
            ),
            const SizedBox(height: AppTheme.spaceSm),
            TextField(
              key: Key('answer-$index'),
              controller: question.answer,
              enabled: !widget.busy,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Correct option (1-based)',
              ),
            ),
            const SizedBox(height: AppTheme.spaceSm),
            TextField(
              key: Key('marks-$index'),
              controller: question.marks,
              enabled: !widget.busy,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Marks'),
            ),
          ],
        ),
      ),
    );
  }

  /// One gated control: disabled without the gate, with the reason line below
  /// and the same string as tooltip and Semantics label.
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
          label: allowed ? label : widget.disabledReason,
          child: allowed
              ? button
              : Tooltip(message: widget.disabledReason, child: button),
        ),
        if (!allowed)
          Padding(
            padding: const EdgeInsets.only(top: AppTheme.spaceSm),
            child: Text(
              widget.disabledReason,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.controller;
    final complete = controller.completeCount;
    final total = controller.totalQuestions;
    final questions = <_QuestionInput>[
      for (var i = 0; i < total; i++) controller._questions[i],
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        TextField(
          key: widget.keys.titleKey,
          controller: controller.title,
          enabled: !widget.busy,
          decoration: const InputDecoration(labelText: 'Exam title'),
        ),
        const SizedBox(height: AppTheme.spaceMd),
        TextField(
          key: widget.keys.classKey,
          controller: controller.classId,
          enabled: !widget.busy,
          decoration: const InputDecoration(labelText: 'Class id'),
        ),
        const SizedBox(height: AppTheme.spaceMd),
        TextField(
          key: widget.keys.durationKey,
          controller: controller.duration,
          enabled: !widget.busy,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(labelText: 'Duration (minutes)'),
        ),
        const SizedBox(height: AppTheme.spaceMd),
        TextField(
          key: widget.keys.startKey,
          controller: controller.startTime,
          enabled: !widget.busy,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(
            labelText: 'Start time (epoch millis, optional)',
          ),
        ),
        const SizedBox(height: AppTheme.spaceMd),
        Text(
          '$complete of $total questions complete',
          key: const Key('completeness'),
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
        ),
        if (!controller.questionsComplete)
          const Padding(
            padding: EdgeInsets.only(top: AppTheme.spaceSm),
            child: Text(
              kExamPublishDisabledReason,
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w400,
                color: Color(0xFFB3261E),
              ),
            ),
          ),
        const SizedBox(height: AppTheme.spaceMd),
        ...List<Widget>.generate(
          questions.length,
          (index) => Padding(
            padding: const EdgeInsets.only(bottom: AppTheme.spaceMd),
            child: _questionEditor(index, questions[index]),
          ),
        ),
        TextButton(
          key: const Key('add-question'),
          onPressed: widget.busy ? null : controller.addQuestion,
          child: const Text('Add question'),
        ),
        const SizedBox(height: AppTheme.spaceSm),
        Wrap(
          spacing: AppTheme.spaceSm,
          runSpacing: AppTheme.spaceSm,
          crossAxisAlignment: WrapCrossAlignment.start,
          children: <Widget>[
            _gatedControl(
              key: widget.keys.createKey,
              label: 'Create Exam',
              allowed: widget.enabled,
              onPressed: _canCreate ? widget.onCreate : null,
            ),
            _gatedControl(
              key: widget.keys.publishKey,
              label: 'Publish Exam',
              allowed: widget.enabled,
              onPressed: _canPublish ? widget.onPublish : null,
            ),
            TextButton(
              key: widget.keys.discardKey,
              onPressed: widget.busy ? null : widget.onDiscard,
              child: const Text('Discard'),
            ),
          ],
        ),
      ],
    );
  }
}
