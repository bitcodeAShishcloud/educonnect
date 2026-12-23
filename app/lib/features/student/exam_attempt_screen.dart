// Timed exam attempt (STUD-03, EXAM-04, D-06/D-08/D-09). The device clock is
// untrusted: remaining time is derived from a serverTime offset that is
// recomputed on every successful fetch/reconnect. The shuffle is a pure
// examId+uid seed so reconnect preserves order, answers stay keyed by question
// id, and only examId/answers/autoSubmitted cross the submit boundary. Marks,
// the window and the answer key are never computed here.
import 'dart:async';
import 'dart:math';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_providers.dart';
import '../student/home_screen.dart' show studentUidProvider;
import 'result_screen.dart';

// Verbatim copy from 04-UI-SPEC.md (countdown / autosave / auto-submit / errors).
const String kRunningOutCopy =
    'Time is running out — answers save automatically';
const String kTimesUpCopy = "Time's up — submitting your answers.";
const String kAutoSubmittedChip = 'Auto-submitted';
const String kSavingCopy = 'Saving…';
const String kAllSavedCopy = 'All answers saved';
const String kOfflineSaveCopy =
    "We couldn't save your answers. We'll retry when you're back online — don't close this screen.";
const String kAlreadySubmittedCopy =
    "You've already submitted this exam. Your result is shown below.";
const String kOutsideWindowCopy =
    "This exam isn't available right now. It opens at {startTime} and closes at {endTime}.";
const String kForbiddenCopy = "You don't have access to this.";
const String kAttemptLoadErrorCopy =
    "We couldn't load this. Check your connection and try again.";
const String kSubmitExamLabel = 'Submit Exam';
const String kSubmitAnywayLabel = 'Submit anyway';
const String kDiscardLabel = 'Discard';

/// Server-side inclusive window grace (functions/src/utils/time.js). Mirrored
/// only for copy; it never widens a client-side accept decision (T-04-21).
const int kServerGraceMillis = 60000;

/// Offset applied to the untrusted device clock. Positive means the server is
/// ahead of the device.
int serverOffsetMillis({required int serverTime, required int deviceNow}) =>
    serverTime - deviceNow;

/// Remaining visible time from the server projection. The device clock is
/// always corrected by the offset before subtraction (T-04-16).
int remainingMillis({
  required int startTimeMillis,
  required int durationMinutes,
  required int offsetMillis,
  required int deviceNow,
}) =>
    startTimeMillis +
    durationMinutes * 60000 -
    (deviceNow + offsetMillis);

/// Human-readable HH:mm used only for the server-provided window copy.
String formatClockTime(int millis) {
  final local = DateTime.fromMillisecondsSinceEpoch(millis);
  final hour = local.hour.toString().padLeft(2, '0');
  final minute = local.minute.toString().padLeft(2, '0');
  return '$hour:$minute';
}

/// Fills the UI-SPEC placeholders from server values only. No client value can
/// widen the window; this is display copy for a server-rejected fetch/submit.
String outsideWindowText(int startTimeMillis, int durationMinutes) {
  // A fetch rejected before the projection arrives has no times to interpolate.
  if (startTimeMillis <= 0) {
    return "This exam isn't available right now. Check the exam schedule and try again.";
  }
  final end = startTimeMillis + durationMinutes * 60000 + kServerGraceMillis;
  return "This exam isn't available right now. It opens at "
      "${formatClockTime(startTimeMillis)} and closes at "
      "${formatClockTime(end)}.";
}

/// mm:ss with tabular digits; a negative remaining time clamps to zero.
String formatCountdown(int millis) {
  final seconds = (millis <= 0 ? 0 : millis) ~/ 1000;
  final minutes = seconds ~/ 60;
  final rest = seconds % 60;
  return '${minutes.toString().padLeft(2, '0')}:${rest.toString().padLeft(2, '0')}';
}

/// FNV-1a over examId+uid: stable across rebuilds, processes and platforms.
int examSeed(String examId, String uid) {
  var hash = 0x811c9dc5;
  for (final codeUnit in '$examId:$uid'.codeUnits) {
    hash = (hash ^ codeUnit) * 0x01000193;
    hash &= 0xffffffff;
  }
  return hash;
}

/// Deterministic Fisher-Yates shuffle. A reconnect reorders identically; no
/// correct-option field is ever read or produced (D-08).
List<StudentAttemptQuestion> shuffleQuestions(
  List<StudentAttemptQuestion> questions,
  String examId,
  String uid,
) {
  final result = List<StudentAttemptQuestion>.of(questions);
  final random = Random(examSeed(examId, uid));
  for (var i = result.length - 1; i > 0; i--) {
    final j = random.nextInt(i + 1);
    final tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/// Answer-free question projection from the sanitized exam route.
class StudentAttemptQuestion {
  const StudentAttemptQuestion({
    required this.id,
    required this.questionText,
    required this.options,
    required this.marks,
  });

  final String id;
  final String questionText;
  final List<String> options;
  final int marks;
}

/// Only what the server's submit response projects back: marks, the student's
/// own answers and the non-authoritative auto flag. No correct-option field.
class ExamResult {
  const ExamResult({
    required this.examId,
    required this.marksObtained,
    required this.totalMarks,
    required this.answers,
    required this.autoSubmitted,
  });

  final String examId;
  final int marksObtained;
  final int totalMarks;
  final Map<String, int> answers;
  final bool autoSubmitted;
}

/// Owner-only read of the Plan 08 server-written draft. The document id is the
/// deterministic examId_uid; rules pin the read to the signed-in student and
/// deny every client write, so a forged reader cannot reach another student's
/// answers (D-01, T-04-17).
Future<Map<String, int>> readOwnDraft(
  FirebaseFirestore db,
  String examId,
  String uid,
) async {
  final snap = await db.collection('exam_drafts').doc('${examId}_${uid}').get();
  final raw = snap.data()?['answers'];
  if (raw is! Map) return <String, int>{};
  final restored = <String, int>{};
  raw.forEach((key, value) {
    if (value is num) restored[key.toString()] = value.toInt();
  });
  return restored;
}

enum ExamAttemptPhase {
  loading,
  ready,
  timeUp,
  submitting,
  result,
  outsideWindow,
  alreadySubmitted,
  forbidden,
  error,
}

/// Framework-free controller so timing, autosave and submit can be proven with
/// an injected clock and HTTP client — no Firebase, emulator or credentials.
class ExamAttemptController extends ChangeNotifier {
  ExamAttemptController({
    required this.apiClient,
    required this.examId,
    required this.uid,
    int Function()? now,
    this.debounce = const Duration(seconds: 2),
    this.maxWait = const Duration(seconds: 5),
    Future<Map<String, int>> Function(String examId, String uid)? draftReader,
  })  : _now = now ?? (() => DateTime.now().millisecondsSinceEpoch),
        _draftReader = draftReader;

  final ApiClient apiClient;
  final String examId;
  final String uid;
  final Duration debounce;

  /// Upper bound from the first unsaved change even under continuous edits.
  final Duration maxWait;
  final int Function() _now;
  final Future<Map<String, int>> Function(String examId, String uid)?
      _draftReader;

  ExamAttemptPhase phase = ExamAttemptPhase.loading;
  int? offsetMillis;
  int startTimeMillis = 0;
  int durationMinutes = 0;
  int totalMarks = 0;
  List<StudentAttemptQuestion> questions = const <StudentAttemptQuestion>[];
  final Map<String, int> answers = <String, int>{};
  String saveStatus = 'idle';
  String? errorCopy;
  /// Distinguishes a failed submit (Retry resubmits) from a failed load
  /// (Retry reconnects), so the error view never asks for the wrong action.
  bool submitFailed = false;
  ExamResult? result;
  Timer? _debounceTimer;
  Timer? _maxWaitTimer;
  Timer? _autoSubmitTimer;

  /// The single serialized draft writer; non-null while a request (and any
  /// coalesced follow-up) is active.
  Future<void>? _saveDrain;
  Map<String, int>? _inFlightSnapshot;
  Map<String, int> _lastSaved = <String, int>{};
  bool _submitStarted = false;
  bool _disposed = false;

  /// The Time's up overlay is shown briefly before the hint-only submit so the
  /// student actually sees why the submission happened (UI-SPEC auto-submit).
  static const Duration autoSubmitDelay = Duration(milliseconds: 500);

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  bool _sameAnswers(Map<String, int> a, Map<String, int> b) {
    if (identical(a, b)) return true;
    if (a.length != b.length) return false;
    for (final entry in a.entries) {
      if (!b.containsKey(entry.key) || b[entry.key] != entry.value) {
        return false;
      }
    }
    return true;
  }

  void _cancelAutosaveTimers() {
    _debounceTimer?.cancel();
    _debounceTimer = null;
    _maxWaitTimer?.cancel();
    _maxWaitTimer = null;
  }

  void _scheduleAutosave() {
    _debounceTimer?.cancel();
    _debounceTimer = Timer(debounce, _onAutosaveTimer);
    // The max-wait deadline starts at the first unsaved change and is not
    // extended by later edits.
    _maxWaitTimer ??= Timer(maxWait, _onAutosaveTimer);
  }

  void _onAutosaveTimer() {
    _cancelAutosaveTimers();
    if (_disposed) return;
    // An active drain handles any change made during flight as its single
    // coalesced follow-up snapshot; never overlap requests.
    if (_saveDrain != null) return;
    if (_sameAnswers(answers, _lastSaved)) {
      if (saveStatus == 'saving' || saveStatus == 'failed') {
        saveStatus = 'saved';
        errorCopy = null;
        _notify();
      }
      return;
    }
    _ensureSaved();
  }

  /// Serializes draft writes: at most one request is in flight, and changes
  /// made during that request are coalesced into one follow-up save of the
  /// latest answers.
  Future<void> _ensureSaved() {
    final existing = _saveDrain;
    if (existing != null) return existing;
    if (_disposed) return Future<void>.value();
    if (_sameAnswers(answers, _lastSaved)) {
      _cancelAutosaveTimers();
      if (saveStatus == 'saving' || saveStatus == 'failed') {
        saveStatus = 'saved';
        errorCopy = null;
        _notify();
      }
      return Future<void>.value();
    }
    final completer = Completer<void>();
    final future = completer.future;
    _saveDrain = future;
    () async {
      try {
        await _drainSaves();
      } finally {
        if (identical(_saveDrain, future)) _saveDrain = null;
        _inFlightSnapshot = null;
        if (!completer.isCompleted) completer.complete();
      }
    }();
    return future;
  }

  Future<void> _drainSaves() async {
    while (!_disposed) {
      _cancelAutosaveTimers();
      if (_sameAnswers(answers, _lastSaved)) {
        if (saveStatus == 'saving' || saveStatus == 'failed') {
          saveStatus = 'saved';
          errorCopy = null;
          _notify();
        }
        return;
      }
      final snapshot = Map<String, int>.from(answers);
      _inFlightSnapshot = snapshot;
      try {
        await apiClient.postJson('exams/draft', <String, dynamic>{
          'examId': examId,
          'answers': snapshot,
        });
        if (_disposed) return;
        _lastSaved = snapshot;
        saveStatus = 'saved';
        errorCopy = null;
        _notify();
      } on Object {
        if (_disposed) return;
        saveStatus = 'failed';
        errorCopy = kOfflineSaveCopy;
        _cancelAutosaveTimers();
        _notify();
        // Keep last-saved unchanged and stop: reconnect is the explicit retry,
        // never an unbounded self-retry loop.
        return;
      }
      if (_disposed) return;
      // submit() owns its own single flush once it starts.
      if (_submitStarted) return;
      if (_sameAnswers(answers, _lastSaved)) {
        _cancelAutosaveTimers();
        return;
      }
      // Answers changed during the flight: loop once with the latest snapshot.
    }
  }

  int remainingNow() => remainingMillis(
        startTimeMillis: startTimeMillis,
        durationMinutes: durationMinutes,
        offsetMillis: offsetMillis ?? 0,
        deviceNow: _now(),
      );

  Future<void> load() async {
    if (_disposed) return;
    phase = ExamAttemptPhase.loading;
    errorCopy = null;
    submitFailed = false;
    _notify();
    try {
      final body = await apiClient.getJson('student/exams/$examId');
      if (_disposed) return;
      if (body is! Map) {
        throw const ApiException(
          statusCode: 502,
          code: 'INVALID_RESPONSE',
          message: 'Malformed exam response',
        );
      }
      final serverTime = body['serverTime'];
      final start = body['start_time'];
      final duration = body['duration_minutes'];
      final marks = body['total_marks'];
      startTimeMillis = start is num ? start.toInt() : 0;
      durationMinutes = duration is num ? duration.toInt() : 0;
      totalMarks = marks is num ? marks.toInt() : 0;
      // Resync ALWAYS: every successful fetch replaces the previous offset.
      offsetMillis = serverOffsetMillis(
        serverTime: serverTime is num ? serverTime.toInt() : _now(),
        deviceNow: _now(),
      );
      final rawQuestions = body['questions'];
      questions = rawQuestions is List
          ? shuffleQuestions(
              rawQuestions.whereType<Map>().map((raw) {
                final options = raw['options'];
                return StudentAttemptQuestion(
                  id: (raw['id'] ?? '').toString(),
                  questionText: (raw['question_text'] ?? '').toString(),
                  options: options is List
                      ? options.map((o) => o.toString()).toList()
                      : const <String>[],
                  marks: raw['marks'] is num ? (raw['marks'] as num).toInt() : 0,
                );
              }).toList(),
              examId,
              uid,
            )
          : const <StudentAttemptQuestion>[];

      if (_draftReader != null) {
        final saved = await _draftReader(examId, uid);
        if (_disposed) return;
        // Merge: a reconnect restores missed answers without dropping fresh ones.
        saved.forEach((id, index) => answers.putIfAbsent(id, () => index));
        // Restored server answers are already persisted, so they seed the
        // last-saved snapshot and never trigger an unchanged draft write.
        _lastSaved = Map<String, int>.from(saved);
      }
      phase = ExamAttemptPhase.ready;
    } on ApiException catch (error) {
      if (_disposed) return;
      if (error.code == 'OUTSIDE_WINDOW') {
        phase = ExamAttemptPhase.outsideWindow;
        errorCopy = kOutsideWindowCopy;
      } else if (error.code == 'FORBIDDEN' || error.code == 'NOT_FOUND') {
        phase = ExamAttemptPhase.forbidden;
        errorCopy = kForbiddenCopy;
      } else {
        phase = ExamAttemptPhase.error;
        errorCopy = kAttemptLoadErrorCopy;
      }
    } on Object {
      if (_disposed) return;
      phase = ExamAttemptPhase.error;
      errorCopy = kAttemptLoadErrorCopy;
    }
    _notify();
  }

  /// Debounced, owner-scoped draft write (D-01). Only examId and answers leave
  /// the device; the server is the sole draft writer.
  void answer(String questionId, int optionIndex) {
    if (phase != ExamAttemptPhase.ready) return;
    if (answers[questionId] == optionIndex) return;
    answers[questionId] = optionIndex;
    if (_saveDrain != null) {
      // A request is in flight; the drain loop coalesces any difference from
      // the in-flight snapshot into one follow-up save after it completes.
      if (_inFlightSnapshot != null &&
          !_sameAnswers(answers, _inFlightSnapshot!)) {
        saveStatus = 'saving';
      }
      if (_sameAnswers(answers, _lastSaved)) {
        _cancelAutosaveTimers();
      } else {
        _scheduleAutosave();
      }
      _notify();
      return;
    }
    if (_sameAnswers(answers, _lastSaved)) {
      // Reverted to the last successfully saved answers before the timer: no
      // request is needed.
      _cancelAutosaveTimers();
      if (saveStatus == 'saving' || saveStatus == 'failed') {
        saveStatus = 'saved';
        errorCopy = null;
      }
      _notify();
      return;
    }
    saveStatus = 'saving';
    _notify();
    _scheduleAutosave();
  }

  Future<void> saveNow() async {
    if (_disposed) return;
    _cancelAutosaveTimers();
    await _ensureSaved();
  }

  /// Reconnect: resync the offset from a fresh server fetch, then retry a
  /// failed draft write before accepting any further answers.
  Future<void> reconnect() async {
    await load();
    if (_disposed) return;
    if (saveStatus == 'failed') await saveNow();
  }

  /// One-second UI tick; at zero it shows the overlay and auto-submits once.
  Future<void> tick() async {
    if (phase != ExamAttemptPhase.ready) return;
    if (remainingNow() > 0) {
      _notify();
      return;
    }
    phase = ExamAttemptPhase.timeUp;
    _notify();
    _autoSubmitTimer?.cancel();
    _autoSubmitTimer = Timer(autoSubmitDelay, () {
      submit(auto: true);
    });
  }

  Future<void> _flushBeforeSubmit() async {
    final active = _saveDrain;
    if (active != null) {
      await active;
    }
    if (_disposed) return;
    if (_sameAnswers(answers, _lastSaved)) return;
    final snapshot = Map<String, int>.from(answers);
    try {
      await apiClient.postJson('exams/draft', <String, dynamic>{
        'examId': examId,
        'answers': snapshot,
      });
      if (_disposed) return;
      _lastSaved = snapshot;
      saveStatus = 'saved';
      errorCopy = null;
      _notify();
    } on Object {
      if (_disposed) return;
      saveStatus = 'failed';
      errorCopy = kOfflineSaveCopy;
      _notify();
      // A failed flush must never block the submit request.
    }
  }

  Future<void> submit({bool auto = false}) async {
    _cancelAutosaveTimers();
    _autoSubmitTimer?.cancel();
    _autoSubmitTimer = null;
    _submitStarted = true;
    phase = ExamAttemptPhase.submitting;
    _notify();
    await _flushBeforeSubmit();
    if (_disposed) return;
    try {
      final body = await apiClient.postJson('exams/submit', <String, dynamic>{
        'examId': examId,
        'answers': Map<String, int>.from(answers),
        // Non-authoritative hint only; grading and the window stay server-side.
        'autoSubmitted': auto,
      });
      if (_disposed) return;
      final map = body is Map ? body : <dynamic, dynamic>{};
      final marks = map['marks_obtained'];
      result = ExamResult(
        examId: examId,
        marksObtained: marks is num ? marks.toInt() : 0,
        totalMarks: totalMarks,
        answers: Map<String, int>.from(answers),
        autoSubmitted: map['auto_submitted'] == true,
      );
      errorCopy = null;
      submitFailed = false;
      phase = ExamAttemptPhase.result;
    } on ApiException catch (error) {
      if (_disposed) return;
      if (error.code == 'OUTSIDE_WINDOW') {
        phase = ExamAttemptPhase.outsideWindow;
        errorCopy = kOutsideWindowCopy;
      } else if (error.code == 'ALREADY_SUBMITTED') {
        phase = ExamAttemptPhase.alreadySubmitted;
        errorCopy = kAlreadySubmittedCopy;
      } else if (error.code == 'FORBIDDEN') {
        phase = ExamAttemptPhase.forbidden;
        errorCopy = kForbiddenCopy;
      } else {
        phase = ExamAttemptPhase.error;
        errorCopy = kOfflineSaveCopy;
        submitFailed = true;
      }
    } on Object {
      if (_disposed) return;
      phase = ExamAttemptPhase.error;
      errorCopy = kOfflineSaveCopy;
      submitFailed = true;
    }
    _notify();
  }

  @override
  void dispose() {
    _disposed = true;
    _cancelAutosaveTimers();
    _autoSubmitTimer?.cancel();
    _autoSubmitTimer = null;
    super.dispose();
  }
}

class ExamAttemptScreen extends ConsumerStatefulWidget {
  const ExamAttemptScreen({
    super.key,
    required this.examId,
    this.controller,
    this.uid,
  });

  final String examId;
  final ExamAttemptController? controller;
  final String? uid;

  @override
  ConsumerState<ExamAttemptScreen> createState() => _ExamAttemptScreenState();
}

class _ExamAttemptScreenState extends ConsumerState<ExamAttemptScreen>
    with WidgetsBindingObserver {
  late final ExamAttemptController _controller;
  Timer? _ticker;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _controller = widget.controller ??
        ExamAttemptController(
          apiClient: ref.read(apiClientProvider),
          examId: widget.examId,
          uid: widget.uid ?? ref.read(studentUidProvider),
          // Production restores the owner-only server draft after reconnect;
          // tests inject a fake reader and never open Firestore.
          draftReader: (examId, uid) =>
              readOwnDraft(FirebaseFirestore.instance, examId, uid),
        );
    _controller.addListener(_onControllerChanged);
    _controller.load();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      _controller.tick();
    });
  }

  void _onControllerChanged() {
    if (mounted) setState(() {});
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Returning from background is the production signal that connectivity and
    // the app are usable again: resync the server offset and retry a failed
    // draft write. The periodic ticker stays alive across this transition, so
    // auto-submit is still armed after the reconnect (WR-05).
    if (state == AppLifecycleState.resumed && mounted) {
      _controller.reconnect();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _ticker?.cancel();
    _controller.removeListener(_onControllerChanged);
    _controller.dispose();
    super.dispose();
  }

  Future<void> _confirmSubmit() async {
    final unanswered = _controller.questions
        .where((q) => !_controller.answers.containsKey(q.id))
        .length;
    if (unanswered > 0) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (BuildContext context) => AlertDialog(
          title: const Text('Submit exam?'),
          // Neutral confirmation — no destructive or accent emphasis (UI-SPEC).
          content: Text(
            'You have $unanswered unanswered questions. Submit anyway?',
          ),
          actions: <Widget>[
            TextButton(
              style: TextButton.styleFrom(
                foregroundColor: Colors.black87,
                minimumSize: const Size(48, 48),
              ),
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text(kDiscardLabel),
            ),
            TextButton(
              style: TextButton.styleFrom(
                foregroundColor: Colors.black87,
                minimumSize: const Size(48, 48),
              ),
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text(kSubmitAnywayLabel),
            ),
          ],
        ),
      );
      if (confirmed != true) return;
    }
    await _controller.submit();
  }

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    if (controller.phase == ExamAttemptPhase.loading) {
      return const Center(
        key: Key('attempt-loading'),
        child: CircularProgressIndicator(),
      );
    }
    if (controller.phase == ExamAttemptPhase.result && controller.result != null) {
      return ResultScreen(
        result: controller.result!,
        questions: controller.questions,
      );
    }
    if (controller.phase == ExamAttemptPhase.outsideWindow ||
        controller.phase == ExamAttemptPhase.forbidden ||
        controller.phase == ExamAttemptPhase.alreadySubmitted ||
        controller.phase == ExamAttemptPhase.error) {
      return Center(
        child: SingleChildScrollView(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(
                  controller.phase == ExamAttemptPhase.outsideWindow
                      ? outsideWindowText(
                          controller.startTimeMillis,
                          controller.durationMinutes,
                        )
                      : controller.errorCopy ?? kAttemptLoadErrorCopy,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 16),
                // A failed submit resubmits; every other failure reconnects
                // (resync + failed-draft retry). No dead-end error screen.
                TextButton(
                  key: const Key('attempt-retry'),
                  style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
                  onPressed: () {
                    if (controller.phase == ExamAttemptPhase.error &&
                        controller.submitFailed) {
                      controller.submit();
                    } else {
                      controller.reconnect();
                    }
                  },
                  child: const Text('Retry'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    final remaining = controller.remainingNow();
    final runningOut = remaining <= 60000;
    return Stack(
      children: <Widget>[
        ListView(
          padding: const EdgeInsets.all(16),
          children: <Widget>[
            Text(
              formatCountdown(remaining),
              key: const Key('countdown'),
              style: TextStyle(
                fontSize: 28,
                fontWeight: FontWeight.w600,
                fontFeatures: const <FontFeature>[FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(height: 8),
            Text(
              runningOut ? kRunningOutCopy : 'Time remaining',
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 8),
            Text(
              controller.saveStatus == 'saving'
                  ? kSavingCopy
                  : controller.saveStatus == 'failed'
                      ? kOfflineSaveCopy
                      : kAllSavedCopy,
              key: const Key('autosave'),
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 16),
            ...controller.questions.map((question) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      question.questionText,
                      style: const TextStyle(
                          fontSize: 16, fontWeight: FontWeight.w400),
                    ),
                    const SizedBox(height: 8),
                    ...question.options.asMap().entries.map((option) {
                      return ListTile(
                        key: Key('option-${question.id}-${option.key}'),
                        title: Text(option.value),
                        leading: Radio<int>(
                          value: option.key,
                          groupValue: controller.answers[question.id],
                          onChanged: (value) {
                            if (value != null) {
                              controller.answer(question.id, value);
                            }
                          },
                        ),
                      );
                    }),
                  ],
                ),
              );
            }),
            FilledButton(
              key: const Key('submit-exam'),
              style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: controller.phase == ExamAttemptPhase.submitting
                  ? null
                  : _confirmSubmit,
              child: const Text(kSubmitExamLabel),
            ),
          ],
        ),
        if (controller.phase == ExamAttemptPhase.timeUp)
          Positioned.fill(
            child: Container(
              color: const Color(0x99000000),
              child: Center(
                child: Text(
                  kTimesUpCopy,
                  key: const Key('times-up-overlay'),
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                      fontSize: 20, fontWeight: FontWeight.w600),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
