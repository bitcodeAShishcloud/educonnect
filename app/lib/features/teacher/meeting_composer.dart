// Shared meeting form (BHLF-01, A-06). One widget serves the teacher and admin
// surfaces: the caller supplies the key set and the gate, so no permission
// logic leaks into the form and the admin wrapper can never be disabled by the
// target teacher's flags.
import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';

/// Default scheduled time when the field is blank or unparsable.
const int kDefaultMeetingTime = 1800000000000;

/// The empty-field reason shared by both surfaces.
const String kScheduleDisabledReason =
    'Enter a meeting title and a class id to schedule a meeting.';

/// The per-surface widget key set: the teacher screen keeps its exact keys and
/// the admin surface uses the on-behalf prefix.
class MeetingComposerKeys {
  const MeetingComposerKeys({
    required this.titleKey,
    required this.classKey,
    required this.timeKey,
    required this.submitKey,
  });

  final Key titleKey;
  final Key classKey;
  final Key timeKey;
  final Key submitKey;

  factory MeetingComposerKeys.teacher() => const MeetingComposerKeys(
        titleKey: Key('meeting-title'),
        classKey: Key('meeting-class-id'),
        timeKey: Key('meeting-scheduled-time'),
        submitKey: Key('schedule-meeting'),
      );

  factory MeetingComposerKeys.onBehalf() => const MeetingComposerKeys(
        titleKey: Key('on-behalf-meeting-title'),
        classKey: Key('on-behalf-meeting-class'),
        timeKey: Key('on-behalf-meeting-time'),
        submitKey: Key('on-behalf-schedule'),
      );
}

/// The meeting form fields plus the single submit control. [enabled] is the
/// caller's gate (permission for a teacher, teacher selection for an admin);
/// the form itself never reads a permission flag.
class MeetingComposer extends StatefulWidget {
  const MeetingComposer({
    super.key,
    required this.keys,
    required this.enabled,
    required this.busy,
    required this.disabledReason,
    required this.onSubmit,
    this.onContentChanged,
  });

  final MeetingComposerKeys keys;
  final bool enabled;
  final bool busy;
  final String disabledReason;
  final void Function(String title, String classId, int scheduledMillis)
      onSubmit;

  /// Reports whether the form holds unsaved content (title or class text), so
  /// a teacher switch can confirm before discarding it (A-09).
  final ValueChanged<bool>? onContentChanged;

  @override
  State<MeetingComposer> createState() => MeetingComposerState();
}

class MeetingComposerState extends State<MeetingComposer> {
  final TextEditingController _title = TextEditingController();
  final TextEditingController _classId = TextEditingController();
  final TextEditingController _scheduledTime =
      TextEditingController(text: '$kDefaultMeetingTime');

  bool _lastHasContent = false;

  @override
  void initState() {
    super.initState();
    // Listen to the controllers themselves: a text change must rebuild the
    // enablement even when it arrives without an onChanged callback.
    _title.addListener(_onChanged);
    _classId.addListener(_onChanged);
  }

  void _onChanged() {
    final hasContent =
        _title.text.trim().isNotEmpty || _classId.text.trim().isNotEmpty;
    if (hasContent != _lastHasContent) {
      _lastHasContent = hasContent;
      widget.onContentChanged?.call(hasContent);
    }
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _title.removeListener(_onChanged);
    _classId.removeListener(_onChanged);
    _title.dispose();
    _classId.dispose();
    _scheduledTime.dispose();
    super.dispose();
  }

  bool get _hasEmptyField =>
      _title.text.trim().isEmpty || _classId.text.trim().isEmpty;
  bool get _canSubmit => widget.enabled && !widget.busy && !_hasEmptyField;

  void _submit() {
    if (!_canSubmit) return;
    widget.onSubmit(
      _title.text.trim(),
      _classId.text.trim(),
      int.tryParse(_scheduledTime.text.trim()) ?? kDefaultMeetingTime,
    );
  }

  @override
  Widget build(BuildContext context) {
    final button = FilledButton(
      key: widget.keys.submitKey,
      onPressed: _canSubmit ? _submit : null,
      child: const Text('Schedule Meeting'),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        TextField(
          key: widget.keys.titleKey,
          controller: _title,
          enabled: !widget.busy,
          decoration: const InputDecoration(labelText: 'Meeting title'),
        ),
        const SizedBox(height: AppTheme.spaceMd),
        TextField(
          key: widget.keys.classKey,
          controller: _classId,
          enabled: !widget.busy,
          decoration: const InputDecoration(labelText: 'Class id'),
        ),
        const SizedBox(height: AppTheme.spaceMd),
        TextField(
          key: widget.keys.timeKey,
          controller: _scheduledTime,
          enabled: !widget.busy,
          decoration: const InputDecoration(
            labelText: 'Scheduled time (epoch millis)',
          ),
        ),
        if (widget.enabled && _hasEmptyField)
          Padding(
            padding: const EdgeInsets.only(top: AppTheme.spaceSm),
            child: Text(
              kScheduleDisabledReason,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w400,
                color: Color(0xFFB3261E),
              ),
            ),
          ),
        const SizedBox(height: AppTheme.spaceMd),
        Semantics(
          enabled: widget.enabled,
          label: widget.enabled ? 'Schedule Meeting' : widget.disabledReason,
          // The reason tooltip is only attached to a blocked control.
          child: widget.enabled
              ? button
              : Tooltip(message: widget.disabledReason, child: button),
        ),
        if (!widget.enabled)
          Padding(
            padding: const EdgeInsets.only(top: AppTheme.spaceSm),
            child: Text(
              widget.disabledReason,
              style: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w400,
                height: 1.5,
              ),
            ),
          ),
      ],
    );
  }
}
