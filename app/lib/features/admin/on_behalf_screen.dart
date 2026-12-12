// Admin on-behalf surface (BHLF-01/02/04, T-07-15/18): a teacher picker with a
// persistent attribution banner and the shared teacher composers. The selection
// is local UI state only - it never repoints the signed-in session, the token
// or teacherUidProvider; every request keeps the admin's bearer token and names
// the target teacher in the body, where the server re-validates it.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Verbatim UI-SPEC copy.
const String kOnBehalfIntroCopy =
    "Take a teacher's actions with full attribution. Every action is recorded "
    'in the audit log with you as the actor and the teacher as the target.';
const String kOnBehalfNoTeacherReason =
    'Select a teacher to act on their behalf.';
const String kOnBehalfPickerHelper = 'Choose a teacher to begin.';
const String kSwitchTeacherTitle = 'Switch teacher?';
const String kOnBehalfTeacherGoneCopy =
    'That teacher no longer exists. Pick another teacher.';
const String kOnBehalfActionErrorCopy =
    "We couldn't complete that action. Check your connection and try again.";
const String kOnBehalfMeetingsEmptyBody =
    'No meetings yet. Schedule a meeting for this teacher above.';
const String kOnBehalfExamsEmptyBody =
    'No exams yet. Create an exam for this teacher above.';

/// Tracks unsaved form content across the on-behalf sections so a teacher
/// switch can confirm before discarding it (A-09). The composers report into
/// this guard; the picker only reads it.
class OnBehalfDraftGuard extends ChangeNotifier {
  bool _meeting = false;
  bool _exam = false;

  bool get hasContent => _meeting || _exam;

  void setMeeting(bool value) {
    if (_meeting == value) return;
    _meeting = value;
    notifyListeners();
  }

  void setExam(bool value) {
    if (_exam == value) return;
    _exam = value;
    notifyListeners();
  }

  void clear() {
    if (!hasContent) return;
    _meeting = false;
    _exam = false;
    notifyListeners();
  }
}

class OnBehalfScreen extends ConsumerStatefulWidget {
  const OnBehalfScreen({super.key, this.draftGuard});

  /// Injectable so widget tests can prove the switch confirmation without
  /// typing into a full form; production always owns its own guard.
  final OnBehalfDraftGuard? draftGuard;

  @override
  ConsumerState<OnBehalfScreen> createState() => _OnBehalfScreenState();
}

class _OnBehalfScreenState extends ConsumerState<OnBehalfScreen> {
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Act on behalf'),
        leading: const BackButton(),
      ),
      body: const SizedBox.shrink(),
    );
  }
}
