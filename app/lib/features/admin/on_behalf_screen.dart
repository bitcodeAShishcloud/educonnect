// Admin on-behalf surface (BHLF-01/02/04, T-07-15/18): a teacher picker with a
// persistent attribution banner and the shared teacher composers. The selection
// is local UI state only - it never repoints the signed-in session, the token
// or teacherUidProvider; every request keeps the admin's bearer token and names
// the target teacher in the body, where the server re-validates it.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/permissions/caller_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/error_banner.dart';
import 'acting_as_provider.dart';
import 'admin_read_providers.dart';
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

  @override
  void initState() {
    super.initState();
    _draft = widget.draftGuard ?? OnBehalfDraftGuard();
    _ownsDraft = widget.draftGuard == null;
  }

  @override
  void dispose() {
    if (_ownsDraft) _draft.dispose();
    super.dispose();
  }

  void _refresh() {
    ref.invalidate(teacherPermissionsProvider);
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
    final notifier = ref.read(actingAsProvider.notifier);
    if (next == null) {
      notifier.clear();
    } else {
      notifier.select(next);
    }
  }

  Widget _pickerCard(AsyncValue<List<TeacherPermission>> asyncTeachers) {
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
                  onPressed: () => ref.invalidate(teacherPermissionsProvider),
                  child: const Text('Retry'),
                ),
              ],
            ),
            data: (teachers) => teachers.isEmpty
                ? Column(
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
                : _picker(teachers),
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
    final selectedTeacher =
        selectedValue == null ? null : sorted.firstWhere((t) => t.uid == selectedValue);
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
        onChanged: (String? uid) {
          if (uid == null) return;
          _requestSwitch(sorted.firstWhere((t) => t.uid == uid));
        },
      ),
    );
  }

  Widget _section({
    required String title,
    required bool enabled,
    required Widget child,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(title, style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: AppTheme.spaceMd),
        if (!enabled)
          Text(
            kOnBehalfNoTeacherReason,
            style: Theme.of(context).textTheme.bodyMedium,
          )
        else
          child,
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
                  _section(
                    title: 'Meetings',
                    enabled: enabled,
                    child: const SizedBox.shrink(),
                  ),
                  const SizedBox(height: AppTheme.spaceLg),
                  _section(
                    title: 'Exams',
                    enabled: enabled,
                    child: const SizedBox.shrink(),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
