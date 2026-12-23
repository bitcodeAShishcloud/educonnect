// Admin on-behalf surface (BHLF-01/02/04, T-07-15/18): a teacher picker with a
// persistent attribution banner and the shared teacher composers. The selection
// is local UI state only - it never repoints the signed-in session, the token
// or teacherUidProvider; every request keeps the admin's bearer token and names
// the target teacher in the body, where the server re-validates it.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_providers.dart';
import '../../core/auth/token_refresh_hook.dart';
import '../../core/permissions/caller_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/error_banner.dart';
import '../teacher/exam_builder_screen.dart'
    show TeacherExamMetadata, examIdFromCreateResponse;
import '../teacher/exam_composer.dart';
import '../teacher/meeting_composer.dart';
import '../teacher/meetings_screen.dart'
    show TeacherMeeting, kEndClassLabel, kStartClassLabel, statusChipLabel;
import 'acting_as_provider.dart';
import 'admin_read_providers.dart';
import 'all_results_screen.dart';
import 'on_behalf_providers.dart';
import 'permissions_screen.dart'
    show kPermissionsEmptyBody, kPermissionsEmptyHeading;

/// Verbatim UI-SPEC copy.
const String kOnBehalfIntroCopy =
    "Take a teacher's actions with full attribution. Every action is recorded "
    'in the audit log with you as the actor and the teacher as the target.';
const String kOnBehalfNoTeacherReason =
    'Select a teacher to act on their behalf.';
const String kOnBehalfPickerHelper = 'Choose a teacher to begin.';
const String kOnBehalfPickerLabel = 'Act as teacher';
const String kSwitchTeacherTitle = 'Switch teacher?';
const String kOnBehalfTeacherGoneCopy =
    'That teacher no longer exists. Pick another teacher.';
const String kOnBehalfItemGoneCopy =
    'That item no longer exists. Refresh the list and try again.';
const String kOnBehalfActionErrorCopy =
    "We couldn't complete that action. Check your connection and try again.";
const String kOnBehalfMeetingsEmptyBody =
    'No meetings yet. Schedule a meeting for this teacher above.';
const String kOnBehalfExamsEmptyBody =
    'No exams yet. Create an exam for this teacher above.';

/// Fixed copy for a 409 EXAM_HAS_ATTEMPTS unpublish refusal: the server's
/// message is never rendered, and the published chip stays put.
const String kOnBehalfUnpublishHasAttemptsCopy =
    'This exam has attempts, so it cannot be unpublished. Close it instead.';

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

/// Persistent attribution: the selected teacher is always visible above the
/// scroll body, so no section can hide who an action belongs to (T-07-18).
class ActingAsBanner extends StatelessWidget {
  const ActingAsBanner({super.key, required this.teacher, required this.onStop});

  final TeacherPermission teacher;
  final VoidCallback onStop;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      key: const Key('acting-as-banner'),
      liveRegion: true,
      label: 'Acting as ${teacher.displayName}, ${teacher.email}',
      child: Container(
        width: double.infinity,
        color: AppTheme.container,
        padding: const EdgeInsets.all(AppTheme.spaceMd),
        child: Row(
          children: <Widget>[
            const Icon(
              Icons.supervisor_account_outlined,
              color: AppTheme.accent,
            ),
            const SizedBox(width: AppTheme.spaceSm),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Text(
                    'Acting as ${teacher.displayName}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                  Text(
                    teacher.email,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodyLarge,
                  ),
                ],
              ),
            ),
            TextButton(onPressed: onStop, child: const Text('Stop')),
          ],
        ),
      ),
    );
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
  late final OnBehalfDraftGuard _draft;
  late final bool _ownsDraft;

  bool _meetingBusy = false;
  String? _meetingError;
  VoidCallback? _meetingRetry;
  final List<TeacherMeeting> _createdMeetings = <TeacherMeeting>[];
  final Map<String, String> _meetingStatus = <String, String>{};

  final ExamComposerController _examComposer = ExamComposerController();
  bool _examBusy = false;
  String? _examError;
  VoidCallback? _examRetry;
  String? _createdExamId;
  final Map<String, String> _examStatus = <String, String>{};
  String? _teachersPageError;

  ApiClient get _api => ref.read(apiClientProvider);

  @override
  void initState() {
    super.initState();
    _draft = widget.draftGuard ?? OnBehalfDraftGuard();
    _ownsDraft = widget.draftGuard == null;
    _examComposer.addListener(_onExamContentChanged);
  }

  void _onExamContentChanged() {
    _draft.setExam(_examComposer.hasContent);
  }

  @override
  void dispose() {
    _examComposer.removeListener(_onExamContentChanged);
    _examComposer.dispose();
    if (_ownsDraft) _draft.dispose();
    super.dispose();
  }

  void _refresh() {
    setState(() => _teachersPageError = null);
    ref.read(teacherPermissionsProvider.notifier).refresh();
    final acting = ref.read(actingAsProvider);
    if (acting != null) {
      ref.invalidate(onBehalfMeetingsProvider(acting.uid));
      ref.invalidate(onBehalfExamsProvider(acting.uid));
    }
  }

  Future<void> _loadMoreTeachers() async {
    setState(() => _teachersPageError = null);
    try {
      await ref.read(teacherPermissionsProvider.notifier).loadMore();
    } on Object {
      if (!mounted) return;
      setState(() => _teachersPageError = kAdminLoadErrorCopy);
    }
  }

  /// Switching or clearing the teacher discards unsaved form content, so it is
  /// confirmed first; Cancel keeps both the selection and the content (A-09).
  Future<void> _requestSwitch(TeacherPermission? next) async {
    final current = ref.read(actingAsProvider);
    if (next?.uid == current?.uid) return;
    if (current != null && _draft.hasContent) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (BuildContext dialogContext) => AlertDialog(
          title: const Text(kSwitchTeacherTitle),
          content: Text(
            'You have unsaved work for ${current.displayName}. '
            'Switching to ${next?.displayName ?? 'no teacher'} clears it.',
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('Switch'),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
    }
    _draft.clear();
    _examComposer.discard();
    setState(() {
      _createdMeetings.clear();
      _meetingStatus.clear();
      _meetingError = null;
      _meetingRetry = null;
      _createdExamId = null;
      _examStatus.clear();
      _examError = null;
      _examRetry = null;
    });
    final notifier = ref.read(actingAsProvider.notifier);
    if (next == null) {
      notifier.clear();
    } else {
      notifier.select(next);
    }
  }

  /// Fixed client copy keyed by code, never the server message. Only a 404
  /// from target resolution (`TARGET_NOT_FOUND`) means the teacher vanished:
  /// then the selection is cleared and the forms are disabled. A missing
  /// class/meeting/exam is retryable and keeps the picker intact (WR-03).
  void _handleActionError(ApiException error, VoidCallback retry) {
    if (!mounted) return;
    if (error.statusCode == 404) {
      if (error.code == 'TARGET_NOT_FOUND') {
        ref.read(actingAsProvider.notifier).clear();
        setState(() {
          _meetingError = kOnBehalfTeacherGoneCopy;
          _meetingRetry = null;
        });
        return;
      }
      setState(() {
        _meetingError = kOnBehalfItemGoneCopy;
        _meetingRetry = retry;
      });
      return;
    }
    final denied = handlePermissionDenied(ref.invalidate, error);
    final stale = handleStaleSession(ref.invalidate, error);
    setState(() {
      _meetingError = denied ?? stale ?? kOnBehalfActionErrorCopy;
      _meetingRetry = retry;
    });
  }

  Future<void> _scheduleMeeting(
    String teacherUid,
    String title,
    String classId,
    int scheduled,
  ) async {
    setState(() {
      _meetingBusy = true;
      _meetingError = null;
      _meetingRetry = null;
    });
    try {
      final response = await withStaleTokenRetry(
        () => ref.read(tokenRefreshHandlerProvider)(),
        () => _api.postJson('admin/on-behalf/meetings', <String, dynamic>{
          'class_id': classId,
          'title': title,
          'scheduled_time': scheduled,
          'teacher_id': teacherUid,
        }),
      );
      final created = response is Map
          ? TeacherMeeting.fromJson(Map<String, dynamic>.from(response))
          : null;
      if (mounted && ref.read(actingAsProvider)?.uid == teacherUid) {
        setState(() {
          if (created != null && created.meetingId.isNotEmpty) {
            _createdMeetings.add(created);
          }
        });
      }
      ref.invalidate(onBehalfMeetingsProvider(teacherUid));
    } on ApiException catch (error) {
      if (error.statusCode == 409) {
        ref.invalidate(onBehalfMeetingsProvider(teacherUid));
      }
      _handleActionError(
        error,
        () => _scheduleMeeting(teacherUid, title, classId, scheduled),
      );
    } on Object {
      if (mounted) {
        setState(() {
          _meetingError = kOnBehalfActionErrorCopy;
          _meetingRetry = () =>
              _scheduleMeeting(teacherUid, title, classId, scheduled);
        });
      }
    } finally {
      if (mounted) setState(() => _meetingBusy = false);
    }
  }

  Future<void> _setMeetingStatus(
    String teacherUid,
    TeacherMeeting meeting,
    String status,
  ) async {
    setState(() {
      _meetingBusy = true;
      _meetingError = null;
      _meetingRetry = null;
    });
    try {
      final response = await withStaleTokenRetry(
        () => ref.read(tokenRefreshHandlerProvider)(),
        () => _api.patchJson(
          'admin/on-behalf/meetings/${meeting.meetingId}/status',
          <String, dynamic>{'status': status, 'teacher_id': teacherUid},
        ),
      );
      final returned = response is Map ? response['status'] : null;
      // A response applies only to the teacher it was issued for (A-09).
      if (mounted && ref.read(actingAsProvider)?.uid == teacherUid) {
        setState(() {
          _meetingStatus[meeting.meetingId] =
              returned is String ? returned : status;
        });
      }
      ref.invalidate(onBehalfMeetingsProvider(teacherUid));
    } on ApiException catch (error) {
      if (error.statusCode == 409) {
        ref.invalidate(onBehalfMeetingsProvider(teacherUid));
      }
      _handleActionError(
        error,
        () => _setMeetingStatus(teacherUid, meeting, status),
      );
    } on Object {
      if (mounted) {
        setState(() {
          _meetingError = kOnBehalfActionErrorCopy;
          _meetingRetry = () => _setMeetingStatus(teacherUid, meeting, status);
        });
      }
    } finally {
      if (mounted) setState(() => _meetingBusy = false);
    }
  }

  Future<void> _confirmCancelMeeting(
    String teacherUid,
    TeacherMeeting meeting,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext dialogContext) => AlertDialog(
        title: const Text('Cancel meeting'),
        content: Text(
          'Cancel ${meeting.title}? Students will no longer be able to join '
          'this class.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            key: const Key('cancel-meeting-dialog-confirm'),
            style: FilledButton.styleFrom(
              backgroundColor: AppTheme.destructive,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Cancel meeting'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _cancelMeeting(teacherUid, meeting);
  }

  Future<void> _cancelMeeting(
    String teacherUid,
    TeacherMeeting meeting,
  ) async {
    setState(() {
      _meetingBusy = true;
      _meetingError = null;
      _meetingRetry = null;
    });
    try {
      final response = await withStaleTokenRetry(
        () => ref.read(tokenRefreshHandlerProvider)(),
        () => _api.postJson(
          'admin/on-behalf/meetings/${meeting.meetingId}/cancel',
          <String, dynamic>{'teacher_id': teacherUid},
        ),
      );
      final returned = response is Map ? response['status'] : null;
      // A response applies only to the teacher it was issued for (A-09), and
      // only a confirmed server state may move the chip (no optimistic status).
      if (mounted && ref.read(actingAsProvider)?.uid == teacherUid) {
        setState(() {
          _meetingStatus[meeting.meetingId] =
              returned is String ? returned : 'cancelled';
        });
      }
      ref.invalidate(onBehalfMeetingsProvider(teacherUid));
    } on ApiException catch (error) {
      if (error.statusCode == 409) {
        ref.invalidate(onBehalfMeetingsProvider(teacherUid));
      }
      _handleActionError(
        error,
        () => _cancelMeeting(teacherUid, meeting),
      );
    } on Object {
      if (mounted) {
        setState(() {
          _meetingError = kOnBehalfActionErrorCopy;
          _meetingRetry = () => _cancelMeeting(teacherUid, meeting);
        });
      }
    } finally {
      if (mounted) setState(() => _meetingBusy = false);
    }
  }

  void _handleExamError(ApiException error, VoidCallback retry) {
    if (!mounted) return;
    if (error.statusCode == 404) {
      if (error.code == 'TARGET_NOT_FOUND') {
        ref.read(actingAsProvider.notifier).clear();
        setState(() {
          _examError = kOnBehalfTeacherGoneCopy;
          _examRetry = null;
        });
        return;
      }
      setState(() {
        _examError = kOnBehalfItemGoneCopy;
        _examRetry = retry;
      });
      return;
    }
    final denied = handlePermissionDenied(ref.invalidate, error);
    final stale = handleStaleSession(ref.invalidate, error);
    setState(() {
      _examError = denied ?? stale ?? kOnBehalfActionErrorCopy;
      _examRetry = retry;
    });
  }

  Future<String?> _createExam(String teacherUid) async {
    setState(() {
      _examBusy = true;
      _examError = null;
      _examRetry = null;
    });
    try {
      final entered = int.tryParse(_examComposer.startTime.text.trim());
      final body = _examComposer.createBody(startTime: entered);
      body['teacher_id'] = teacherUid;
      final response = await withStaleTokenRetry(
        () => ref.read(tokenRefreshHandlerProvider)(),
        () => _api.postJson('admin/on-behalf/exams', body),
      );
      final id = examIdFromCreateResponse(response);
      if (mounted && ref.read(actingAsProvider)?.uid == teacherUid) {
        setState(() {
          // The create response may carry the answer key: it is discarded.
          _examComposer.clearAnswerKeys();
          _createdExamId = id.isEmpty ? null : id;
        });
      }
      ref.invalidate(onBehalfExamsProvider(teacherUid));
      return id.isEmpty ? null : id;
    } on ApiException catch (error) {
      if (error.statusCode == 409) {
        ref.invalidate(onBehalfExamsProvider(teacherUid));
      }
      _handleExamError(error, () => _createExam(teacherUid));
      return null;
    } on Object {
      if (mounted) {
        setState(() {
          _examError = kOnBehalfActionErrorCopy;
          _examRetry = () => _createExam(teacherUid);
        });
      }
      return null;
    } finally {
      if (mounted) setState(() => _examBusy = false);
    }
  }

  Future<void> _publishExam(String teacherUid, {String? examId}) async {
    var id = examId ?? _createdExamId;
    if (id == null || id.isEmpty) {
      id = await _createExam(teacherUid);
      if (id == null || id.isEmpty) return;
    }
    setState(() {
      _examBusy = true;
      _examError = null;
      _examRetry = null;
    });
    try {
      final response = await withStaleTokenRetry(
        () => ref.read(tokenRefreshHandlerProvider)(),
        () => _api.postJson(
          'admin/on-behalf/exams/$id/publish',
          <String, dynamic>{'teacher_id': teacherUid},
        ),
      );
      final returned = response is Map ? response['status'] : null;
      if (mounted && ref.read(actingAsProvider)?.uid == teacherUid) {
        setState(() =>
            _examStatus[id!] = returned is String ? returned : 'published');
      }
      ref.invalidate(onBehalfExamsProvider(teacherUid));
    } on ApiException catch (error) {
      if (error.statusCode == 409) {
        ref.invalidate(onBehalfExamsProvider(teacherUid));
      }
      _handleExamError(error, () => _publishExam(teacherUid, examId: id));
    } on Object {
      if (mounted) {
        setState(() {
          _examError = kOnBehalfActionErrorCopy;
          _examRetry = () => _publishExam(teacherUid, examId: id);
        });
      }
    } finally {
      if (mounted) setState(() => _examBusy = false);
    }
  }

  Future<void> _confirmCloseExam(
    String teacherUid,
    TeacherExamMetadata exam,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext dialogContext) => AlertDialog(
        title: const Text('Close exam'),
        content: Text(
          'Close ${exam.title}? It will stop accepting new attempts. '
          "This can't be undone from this screen.",
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            key: const Key('close-exam-dialog-confirm'),
            style: FilledButton.styleFrom(
              backgroundColor: AppTheme.destructive,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Close exam'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _closeExam(teacherUid, exam);
  }

  Future<void> _closeExam(
    String teacherUid,
    TeacherExamMetadata exam,
  ) async {
    setState(() {
      _examBusy = true;
      _examError = null;
      _examRetry = null;
    });
    try {
      final response = await withStaleTokenRetry(
        () => ref.read(tokenRefreshHandlerProvider)(),
        () => _api.postJson(
          'admin/on-behalf/exams/${exam.examId}/close',
          <String, dynamic>{'teacher_id': teacherUid},
        ),
      );
      final returned = response is Map ? response['status'] : null;
      if (mounted && ref.read(actingAsProvider)?.uid == teacherUid) {
        setState(() =>
            _examStatus[exam.examId] = returned is String ? returned : 'closed');
      }
      ref.invalidate(onBehalfExamsProvider(teacherUid));
    } on ApiException catch (error) {
      if (error.statusCode == 409) {
        ref.invalidate(onBehalfExamsProvider(teacherUid));
      }
      _handleExamError(error, () => _closeExam(teacherUid, exam));
    } on Object {
      if (mounted) {
        setState(() {
          _examError = kOnBehalfActionErrorCopy;
          _examRetry = () => _closeExam(teacherUid, exam);
        });
      }
    } finally {
      if (mounted) setState(() => _examBusy = false);
    }
  }

  Future<void> _confirmUnpublishExam(
    String teacherUid,
    TeacherExamMetadata exam,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext dialogContext) => AlertDialog(
        title: const Text('Unpublish exam'),
        content: Text(
          'Unpublish ${exam.title}? It returns to draft and students can no '
          'longer start it.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            key: const Key('unpublish-exam-dialog-confirm'),
            style: FilledButton.styleFrom(
              backgroundColor: AppTheme.destructive,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Unpublish exam'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _unpublishExam(teacherUid, exam);
  }

  Future<void> _unpublishExam(
    String teacherUid,
    TeacherExamMetadata exam,
  ) async {
    setState(() {
      _examBusy = true;
      _examError = null;
      _examRetry = null;
    });
    try {
      final response = await withStaleTokenRetry(
        () => ref.read(tokenRefreshHandlerProvider)(),
        () => _api.postJson(
          'admin/on-behalf/exams/${exam.examId}/unpublish',
          <String, dynamic>{'teacher_id': teacherUid},
        ),
      );
      final returned = response is Map ? response['status'] : null;
      if (mounted && ref.read(actingAsProvider)?.uid == teacherUid) {
        setState(() =>
            _examStatus[exam.examId] = returned is String ? returned : 'draft');
      }
      ref.invalidate(onBehalfExamsProvider(teacherUid));
    } on ApiException catch (error) {
      if (error.statusCode == 409) {
        ref.invalidate(onBehalfExamsProvider(teacherUid));
      }
      if (error.statusCode == 409 && error.code == 'EXAM_HAS_ATTEMPTS') {
        // Fixed client copy, never the server message; the chip is untouched.
        if (mounted) {
          setState(() {
            _examError = kOnBehalfUnpublishHasAttemptsCopy;
            _examRetry = () => _unpublishExam(teacherUid, exam);
          });
        }
      } else {
        _handleExamError(error, () => _unpublishExam(teacherUid, exam));
      }
    } on Object {
      if (mounted) {
        setState(() {
          _examError = kOnBehalfActionErrorCopy;
          _examRetry = () => _unpublishExam(teacherUid, exam);
        });
      }
    } finally {
      if (mounted) setState(() => _examBusy = false);
    }
  }

  void _discardExam() {
    setState(() {
      _examComposer.discard();
      _createdExamId = null;
      _examError = null;
      _examRetry = null;
    });
  }

  Widget _pickerCard(AsyncValue<TeacherPermissionsState> asyncTeachers) {
    return Container(
      color: AppTheme.container,
      padding: const EdgeInsets.all(AppTheme.spaceMd),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            kOnBehalfIntroCopy,
            style: Theme.of(context).textTheme.bodyLarge,
          ),
          const SizedBox(height: AppTheme.spaceMd),
          asyncTeachers.when(
            loading: () => const Center(
              child: Padding(
                padding: EdgeInsets.all(AppTheme.spaceMd),
                child: SizedBox(
                  width: 40,
                  height: 40,
                  child: CircularProgressIndicator(),
                ),
              ),
            ),
            error: (_, __) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                const ErrorBanner(message: kAdminLoadErrorCopy),
                TextButton(
                  onPressed: () =>
                      ref.read(teacherPermissionsProvider.notifier).refresh(),
                  child: const Text('Retry'),
                ),
              ],
            ),
            data: (state) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                if (state.teachers.isEmpty)
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Text(
                        kPermissionsEmptyHeading,
                        style: Theme.of(context).textTheme.headlineSmall,
                      ),
                      const SizedBox(height: AppTheme.spaceSm),
                      Text(
                        kPermissionsEmptyBody,
                        style: Theme.of(context).textTheme.bodyLarge,
                      ),
                    ],
                  )
                else
                  _picker(state.teachers),
                if (_teachersPageError != null) ...<Widget>[
                  const SizedBox(height: AppTheme.spaceSm),
                  ErrorBanner(message: _teachersPageError!),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                      key: const Key('on-behalf-teachers-more-retry'),
                      onPressed: _loadMoreTeachers,
                      child: const Text('Retry'),
                    ),
                  ),
                ],
                if (state.loadingMore)
                  const Padding(
                    padding: EdgeInsets.all(AppTheme.spaceSm),
                    child: Center(
                      child: SizedBox(
                        key: Key('on-behalf-teachers-loading-more'),
                        width: 40,
                        height: 40,
                        child: CircularProgressIndicator(),
                      ),
                    ),
                  )
                else if (state.hasMore)
                  Center(
                    child: TextButton(
                      key: const Key('on-behalf-teachers-load-more'),
                      onPressed: _loadMoreTeachers,
                      child: const Text('Load more'),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _picker(List<TeacherPermission> teachers) {
    final sorted = <TeacherPermission>[...teachers]..sort(
        (TeacherPermission a, TeacherPermission b) {
          final byName =
              a.displayName.toLowerCase().compareTo(b.displayName.toLowerCase());
          if (byName != 0) return byName;
          return a.email.toLowerCase().compareTo(b.email.toLowerCase());
        },
      );
    final selected = ref.watch(actingAsProvider);
    final selectedValue =
        selected != null && sorted.any((t) => t.uid == selected.uid)
            ? selected.uid
            : null;
    final selectedTeacher = selectedValue == null
        ? null
        : sorted.firstWhere((t) => t.uid == selectedValue);
    final busy = _meetingBusy || _examBusy;
    return KeyedSubtree(
      // DropdownButtonFormField reads its value once; rekeying on the selection
      // makes an external clear or switch rebuild the field from state.
      key: ValueKey<String?>(selectedValue),
      child: DropdownButtonFormField<String>(
        key: const Key('on-behalf-teacher-picker'),
        initialValue: selectedValue,
        isExpanded: true,
        decoration: InputDecoration(
          labelText: kOnBehalfPickerLabel,
          helperText: selectedTeacher?.email ?? kOnBehalfPickerHelper,
          border: const OutlineInputBorder(),
        ),
        items: <DropdownMenuItem<String>>[
          for (final teacher in sorted)
            DropdownMenuItem<String>(
              value: teacher.uid,
              child: Text(
                teacher.displayName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
        ],
        onChanged: busy
            ? null
            : (String? uid) {
                if (uid == null) return;
                _requestSwitch(sorted.firstWhere((t) => t.uid == uid));
              },
      ),
    );
  }

  Widget _examCard(TeacherExamMetadata exam, String teacherUid, bool enabled) {
    final status = _examStatus[exam.examId] ?? exam.status;
    return Card(
      key: Key('on-behalf-exam-${exam.examId}'),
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
                  label: Text(status),
                  backgroundColor: AppTheme.container,
                ),
              ],
            ),
            const SizedBox(height: AppTheme.spaceXs),
            Text(
              '${exam.totalMarks} marks · ${exam.durationMinutes} min',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: AppTheme.spaceSm),
            Wrap(
              spacing: AppTheme.spaceSm,
              runSpacing: AppTheme.spaceSm,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: <Widget>[
                TextButton(
                  key: Key('on-behalf-view-results-${exam.examId}'),
                  onPressed: () => Navigator.of(context, rootNavigator: true)
                      .push(
                    MaterialPageRoute<void>(
                      builder: (_) =>
                          AllResultsScreen(initialExamId: exam.examId),
                    ),
                  ),
                  child: const Text('View results'),
                ),
                if (status == 'draft')
                  FilledButton(
                    key: Key('on-behalf-publish-${exam.examId}'),
                    onPressed: enabled && !_examBusy
                        ? () => _publishExam(teacherUid, examId: exam.examId)
                        : null,
                    child: const Text('Publish Exam'),
                  ),
                if (status == 'published')
                  TextButton(
                    key: Key('on-behalf-close-exam-${exam.examId}'),
                    onPressed: enabled && !_examBusy
                        ? () => _confirmCloseExam(teacherUid, exam)
                        : null,
                    child: const Text('Close exam'),
                  ),
                if (status == 'published')
                  TextButton(
                    key: Key('on-behalf-unpublish-${exam.examId}'),
                    onPressed: enabled && !_examBusy
                        ? () => _confirmUnpublishExam(teacherUid, exam)
                        : null,
                    child: const Text('Unpublish exam'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _examsSection(TeacherPermission? acting, bool enabled) {
    final uid = acting?.uid ?? '';
    final asyncExams = ref.watch(onBehalfExamsProvider(uid));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        _sectionHeading('Exams'),
        const SizedBox(height: AppTheme.spaceMd),
        if (acting == null)
          Text(
            kOnBehalfNoTeacherReason,
            style: Theme.of(context).textTheme.bodyMedium,
          )
        else ...<Widget>[
          Card(
            color: AppTheme.container,
            child: Padding(
              padding: const EdgeInsets.all(AppTheme.spaceMd),
              child: ExamComposer(
                keys: ExamComposerKeys.onBehalf(),
                controller: _examComposer,
                enabled: enabled,
                busy: _examBusy,
                disabledReason: kOnBehalfNoTeacherReason,
                onCreate: () => _createExam(uid),
                onPublish: () => _publishExam(uid),
                onDiscard: _discardExam,
              ),
            ),
          ),
          const SizedBox(height: AppTheme.spaceMd),
          asyncExams.when(
            loading: () => const Padding(
              padding: EdgeInsets.all(AppTheme.spaceMd),
              child: Center(
                child: SizedBox(
                  width: 40,
                  height: 40,
                  child: CircularProgressIndicator(),
                ),
              ),
            ),
            error: (_, __) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                const ErrorBanner(message: kAdminLoadErrorCopy),
                TextButton(
                  onPressed: () => ref.invalidate(onBehalfExamsProvider(uid)),
                  child: const Text('Retry'),
                ),
              ],
            ),
            data: (exams) {
              if (exams.isEmpty) {
                return Text(
                  kOnBehalfExamsEmptyBody,
                  style: Theme.of(context).textTheme.bodyMedium,
                );
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  for (var i = 0; i < exams.length; i++) ...<Widget>[
                    if (i > 0) const SizedBox(height: AppTheme.spaceMd),
                    _examCard(exams[i], uid, enabled),
                  ],
                ],
              );
            },
          ),
        ],
      ],
    );
  }

  Widget _sectionHeading(String title) {
    return Text(title, style: Theme.of(context).textTheme.headlineSmall);
  }

  Widget _actionError() {
    if (_meetingError == null && _examError == null) {
      return const SizedBox.shrink();
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        if (_meetingError != null) ...<Widget>[
          ErrorBanner(message: _meetingError!),
          if (_meetingRetry != null)
            TextButton(
              onPressed: _meetingBusy ? null : _meetingRetry,
              child: const Text('Retry'),
            ),
          const SizedBox(height: AppTheme.spaceMd),
        ],
        if (_examError != null) ...<Widget>[
          ErrorBanner(message: _examError!),
          if (_examRetry != null)
            TextButton(
              onPressed: _examBusy ? null : _examRetry,
              child: const Text('Retry'),
            ),
          const SizedBox(height: AppTheme.spaceMd),
        ],
      ],
    );
  }

  Widget _meetingCard(TeacherMeeting meeting, String teacherUid, bool enabled) {
    final status = _meetingStatus[meeting.meetingId] ?? meeting.status;
    return Card(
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
                    meeting.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                Chip(
                  label: Text(statusChipLabel(status)),
                  backgroundColor: AppTheme.container,
                ),
              ],
            ),
            const SizedBox(height: AppTheme.spaceSm),
            Row(
              children: <Widget>[
                // A cancelled meeting is terminal: no Start and no Cancel.
                if (status != 'cancelled') ...<Widget>[
                  // Never permission-gated: the admin acts for the teacher (A-06).
                  FilledButton(
                    key: Key('on-behalf-start-${meeting.meetingId}'),
                    onPressed: enabled && !_meetingBusy
                        ? () => _setMeetingStatus(teacherUid, meeting, 'ongoing')
                        : null,
                    child: const Text(kStartClassLabel),
                  ),
                  const SizedBox(width: AppTheme.spaceSm),
                ],
                if (status == 'scheduled') ...<Widget>[
                  TextButton(
                    key: Key('on-behalf-cancel-${meeting.meetingId}'),
                    onPressed: enabled && !_meetingBusy
                        ? () => _confirmCancelMeeting(teacherUid, meeting)
                        : null,
                    child: const Text('Cancel meeting'),
                  ),
                  const SizedBox(width: AppTheme.spaceSm),
                ],
                // WR-06: a cancelled meeting is terminal — the server
                // refuses every status transition out of it with 409, so
                // End is hidden for cancelled exactly like Start/Cancel.
                if (status != 'cancelled')
                  TextButton(
                    key: Key('on-behalf-end-${meeting.meetingId}'),
                    onPressed: enabled && !_meetingBusy
                        ? () => _setMeetingStatus(teacherUid, meeting, 'ended')
                        : null,
                    child: const Text(kEndClassLabel),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _meetingsSection(TeacherPermission? acting, bool enabled) {
    final uid = acting?.uid ?? '';
    final asyncMeetings = ref.watch(onBehalfMeetingsProvider(uid));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        _sectionHeading('Meetings'),
        const SizedBox(height: AppTheme.spaceMd),
        if (acting == null)
          Text(
            kOnBehalfNoTeacherReason,
            style: Theme.of(context).textTheme.bodyMedium,
          )
        else ...<Widget>[
          Card(
            color: AppTheme.container,
            child: Padding(
              padding: const EdgeInsets.all(AppTheme.spaceMd),
              child: MeetingComposer(
                // A new teacher means a new form: the keyed composer drops the
                // previous teacher's text instead of leaking it across (A-09).
                key: ValueKey<String>('on-behalf-meeting-composer-$uid'),
                keys: MeetingComposerKeys.onBehalf(),
                enabled: enabled,
                busy: _meetingBusy,
                disabledReason: kOnBehalfNoTeacherReason,
                onContentChanged: _draft.setMeeting,
                onSubmit: (String title, String classId, int scheduled) =>
                    _scheduleMeeting(uid, title, classId, scheduled),
              ),
            ),
          ),
          const SizedBox(height: AppTheme.spaceMd),
          asyncMeetings.when(
            loading: () => const Padding(
              padding: EdgeInsets.all(AppTheme.spaceMd),
              child: Center(
                child: SizedBox(
                  width: 40,
                  height: 40,
                  child: CircularProgressIndicator(),
                ),
              ),
            ),
            error: (_, __) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                const ErrorBanner(message: kAdminLoadErrorCopy),
                TextButton(
                  onPressed: () =>
                      ref.invalidate(onBehalfMeetingsProvider(uid)),
                  child: const Text('Retry'),
                ),
              ],
            ),
            data: (stored) {
              // The create response is echoed locally AND the invalidated list
              // refetch contains the same row: de-duplicate by id so one
              // meeting never renders twice (WR-02).
              final seen = <String>{};
              final meetings = <TeacherMeeting>[
                ..._createdMeetings.where((m) => m.teacherId == uid),
                ...stored,
              ].where((m) => seen.add(m.meetingId)).toList();
              if (meetings.isEmpty) {
                return Text(
                  kOnBehalfMeetingsEmptyBody,
                  style: Theme.of(context).textTheme.bodyMedium,
                );
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  for (var i = 0; i < meetings.length; i++) ...<Widget>[
                    if (i > 0) const SizedBox(height: AppTheme.spaceMd),
                    _meetingCard(meetings[i], uid, enabled),
                  ],
                ],
              );
            },
          ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final acting = ref.watch(actingAsProvider);
    final asyncTeachers = ref.watch(teacherPermissionsProvider);
    // A-06: an admin's empty permission map still enables every on-behalf
    // control; the target teacher's flags are never consulted.
    final isAdmin = ref.watch(callerProvider).value?.role == 'admin';
    final enabled = acting != null && isAdmin;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Act on behalf'),
        leading: const BackButton(),
        actions: <Widget>[
          IconButton(
            key: const Key('on-behalf-refresh'),
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: _refresh,
          ),
        ],
      ),
      body: Column(
        children: <Widget>[
          if (acting != null)
            ActingAsBanner(
              teacher: acting,
              onStop: () => _requestSwitch(null),
            ),
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(AppTheme.spaceLg),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  _pickerCard(asyncTeachers),
                  const SizedBox(height: AppTheme.spaceLg),
                  // Outside the per-section branches: a 404 that clears the
                  // selection must still explain itself.
                  _actionError(),
                  _meetingsSection(acting, enabled),
                  const SizedBox(height: AppTheme.spaceLg),
                  _examsSection(acting, enabled),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
