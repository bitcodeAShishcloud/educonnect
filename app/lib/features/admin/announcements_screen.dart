// Admin announcement composer/history surface (ANNC-01..03).
//
// The client is never authoritative: it posts a plain-text message plus an
// audience target name and renders the server's estimate, history projection
// and fixed client copy keyed by HTTP status code. The raw server message is
// never rendered (T-10-15, T-10-16).
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/permissions/caller_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/error_banner.dart';
import 'admin_read_providers.dart';
import 'announcements_providers.dart';

/// Verbatim UI-SPEC composer copy.
const String kAnnouncementMessageHelper = 'Plain text only. 500 characters max.';
const String kAnnouncementOverLimitCopy = 'Keep it to 500 characters or fewer.';
const String kAnnouncementEmptyCopy = 'Write a message before sending.';
const String kAnnouncementChooseUserCopy = 'Choose a user to send to.';
const String kAnnouncementChooseClassCopy = 'Choose a class to send to.';
const String kAnnouncementEstimateLoadingCopy = 'Estimating recipients…';
const String kAnnouncementEstimateErrorCopy =
    "We couldn't estimate recipients. Check your connection and try again.";
const String kAnnouncementEstimateCaption =
    'The server recomputes this when you send.';
const String kAnnouncementEveryoneHelper =
    'Every student and teacher receives this. Admins are excluded and can read '
    'the history here instead.';
const String kAnnouncementClassHelper = 'Everyone in this class receives it.';

class AnnouncementsScreen extends ConsumerStatefulWidget {
  const AnnouncementsScreen({super.key});

  @override
  ConsumerState<AnnouncementsScreen> createState() =>
      _AnnouncementsScreenState();
}

class _AnnouncementsScreenState extends ConsumerState<AnnouncementsScreen> {
  final TextEditingController _message = TextEditingController();
  AnnouncementAudience _audience = AnnouncementAudience.user;
  String? _userId;
  String? _classId;

  /// Bumped whenever a selection is cleared externally (a 404), so the
  /// FormField subtree is recreated with the cleared initial value.
  int _pickerEpoch = 0;

  /// Success chip count; null when absent.
  int? _sentCount;

  @override
  void dispose() {
    _message.dispose();
    super.dispose();
  }

  void _edited() {
    // Any composer edit invalidates the success chip (UI-SPEC success slot
    // persists only until the admin edits or sends again).
    setState(() => _sentCount = null);
  }

  AnnouncementEstimateKey? get _estimateKey {
    switch (_audience) {
      case AnnouncementAudience.user:
        return _userId == null
            ? null
            : AnnouncementEstimateKey(
                audience: AnnouncementAudience.user,
                uid: _userId,
              );
      case AnnouncementAudience.classAudience:
        return _classId == null
            ? null
            : AnnouncementEstimateKey(
                audience: AnnouncementAudience.classAudience,
                classId: _classId,
              );
      case AnnouncementAudience.all:
        return const AnnouncementEstimateKey(
          audience: AnnouncementAudience.all,
        );
    }
  }

  /// The single highest-priority unmet requirement above the actions row.
  /// Message problems render inline under the field instead.
  String? _reasonFor(AsyncValue<int>? estimate) {
    if (_message.text.trim().isEmpty || _message.text.length > 500) return null;
    if (_audience == AnnouncementAudience.user && _userId == null) {
      return kAnnouncementChooseUserCopy;
    }
    if (_audience == AnnouncementAudience.classAudience && _classId == null) {
      return kAnnouncementChooseClassCopy;
    }
    if (estimate == null) return null;
    if (estimate.isLoading) return 'Wait for the recipient estimate.';
    if (estimate.hasError) return 'Retry the recipient estimate.';
    if ((estimate.value ?? 0) <= 0) return 'This audience has no members.';
    return null;
  }

  bool _canSend(AsyncValue<int>? estimate) {
    if (_message.text.trim().isEmpty || _message.text.length > 500) {
      return false;
    }
    return _reasonFor(estimate) == null;
  }

  void _refresh() {
    ref.invalidate(announcementUserChoicesProvider);
    ref.invalidate(announcementClassChoicesProvider);
    ref.invalidate(announcementEstimateProvider);
    ref.invalidate(announcementHistoryProvider);
  }

  // --- composer ------------------------------------------------------------

  Widget _messageField() {
    final overLimit = _message.text.length > 500;
    final whitespaceOnly = _message.text.trim().isEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        TextField(
          key: const Key('announcement-message'),
          controller: _message,
          minLines: 3,
          maxLines: 6,
          maxLength: 500,
          maxLengthEnforcement: MaxLengthEnforcement.none,
          textCapitalization: TextCapitalization.sentences,
          onChanged: (_) => _edited(),
          decoration: const InputDecoration(
            labelText: 'Message',
            helperText: kAnnouncementMessageHelper,
            counterText: '',
            border: OutlineInputBorder(),
          ),
        ),
        Align(
          alignment: Alignment.centerRight,
          child: Text(
            '${_message.text.length}/500',
            key: const Key('announcement-counter'),
            style: Theme.of(context).textTheme.labelLarge?.copyWith(
                  color: overLimit ? AppTheme.destructive : null,
                ),
          ),
        ),
        if (overLimit)
          Text(
            kAnnouncementOverLimitCopy,
            style: Theme.of(context)
                .textTheme
                .bodyLarge
                ?.copyWith(color: AppTheme.destructive),
          )
        else if (whitespaceOnly)
          Text(
            kAnnouncementEmptyCopy,
            style: Theme.of(context)
                .textTheme
                .bodyLarge
                ?.copyWith(color: AppTheme.destructive),
          ),
      ],
    );
  }

  Widget _audienceField() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text('Audience', style: Theme.of(context).textTheme.labelLarge),
        const SizedBox(height: AppTheme.spaceSm),
        InputDecorator(
          decoration: const InputDecoration(
            isDense: true,
            border: OutlineInputBorder(),
            contentPadding: EdgeInsets.symmetric(
              horizontal: AppTheme.spaceMd,
              vertical: AppTheme.spaceSm,
            ),
          ),
          child: DropdownButtonHideUnderline(
            child: DropdownButton<AnnouncementAudience>(
              key: const Key('announcement-audience'),
              value: _audience,
              isExpanded: true,
              items: <DropdownMenuItem<AnnouncementAudience>>[
                for (final audience in AnnouncementAudience.values)
                  DropdownMenuItem<AnnouncementAudience>(
                    value: audience,
                    child: Text(audience.label),
                  ),
              ],
              onChanged: (AnnouncementAudience? value) {
                if (value == null) return;
                setState(() {
                  _audience = value;
                  _sentCount = null;
                });
              },
            ),
          ),
        ),
      ],
    );
  }

  Widget _retryRow(VoidCallback onRetry) {
    return Align(
      alignment: Alignment.centerRight,
      child: TextButton(onPressed: onRetry, child: const Text('Retry')),
    );
  }

  Widget _userPicker(AsyncValue<List<AnnouncementUserChoice>> async) {
    final users = async.value ?? const <AnnouncementUserChoice>[];
    final loading = async.isLoading;
    final failed = async.hasError;
    AnnouncementUserChoice? selected;
    for (final user in users) {
      if (user.uid == _userId) selected = user;
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        KeyedSubtree(
          key: ValueKey<String>('announcement-user-picker-epoch-$_pickerEpoch'),
          child: DropdownButtonFormField<String>(
            key: const Key('announcement-user-picker'),
            initialValue: selected == null ? null : _userId,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: 'User',
              border: const OutlineInputBorder(),
              helperText: selected == null ? null : 'Role: ${selected.role}',
              suffixIcon: loading
                  ? Padding(
                      padding: const EdgeInsets.all(AppTheme.spaceMd),
                      child: SizedBox(
                        key: const Key('announcement-user-picker-loading'),
                        width: 16,
                        height: 16,
                        child: const CircularProgressIndicator(strokeWidth: 2),
                      ),
                    )
                  : null,
            ),
            items: <DropdownMenuItem<String>>[
              for (final user in users)
                DropdownMenuItem<String>(
                  value: user.uid,
                  child: Text(
                    user.email,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
            ],
            onChanged: loading || failed || users.isEmpty
                ? null
                : (String? value) {
                    setState(() {
                      _userId = value;
                      _sentCount = null;
                    });
                  },
          ),
        ),
        if (failed) ...<Widget>[
          const SizedBox(height: AppTheme.spaceSm),
          const ErrorBanner(message: kAdminLoadErrorCopy),
          _retryRow(() => ref.invalidate(announcementUserChoicesProvider)),
        ],
        if (!loading && !failed && users.isEmpty) ...<Widget>[
          const SizedBox(height: AppTheme.spaceSm),
          Text('No users yet',
              style: Theme.of(context).textTheme.headlineSmall),
          Text(
            'User accounts will appear here once an admin creates them.',
            style: Theme.of(context).textTheme.bodyLarge,
          ),
        ],
      ],
    );
  }

  Widget _classPicker(AsyncValue<List<AnnouncementClassChoice>> async) {
    final classes = async.value ?? const <AnnouncementClassChoice>[];
    final loading = async.isLoading;
    final failed = async.hasError;
    final selected =
        classes.where((klass) => klass.classId == _classId).isEmpty
            ? null
            : _classId;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        KeyedSubtree(
          key: ValueKey<String>('announcement-class-picker-epoch-$_pickerEpoch'),
          child: DropdownButtonFormField<String>(
            key: const Key('announcement-class-picker'),
            initialValue: selected,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: 'Class',
              border: const OutlineInputBorder(),
              helperText: kAnnouncementClassHelper,
              suffixIcon: loading
                  ? Padding(
                      padding: const EdgeInsets.all(AppTheme.spaceMd),
                      child: SizedBox(
                        key: const Key('announcement-class-picker-loading'),
                        width: 16,
                        height: 16,
                        child: const CircularProgressIndicator(strokeWidth: 2),
                      ),
                    )
                  : null,
            ),
            items: <DropdownMenuItem<String>>[
              for (final klass in classes)
                DropdownMenuItem<String>(
                  value: klass.classId,
                  child: Text(
                    klass.batchName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
            ],
            onChanged: loading || failed || classes.isEmpty
                ? null
                : (String? value) {
                    setState(() {
                      _classId = value;
                      _sentCount = null;
                    });
                  },
          ),
        ),
        if (failed) ...<Widget>[
          const SizedBox(height: AppTheme.spaceSm),
          const ErrorBanner(message: kAdminLoadErrorCopy),
          _retryRow(() => ref.invalidate(announcementClassChoicesProvider)),
        ],
        if (!loading && !failed && classes.isEmpty) ...<Widget>[
          const SizedBox(height: AppTheme.spaceSm),
          Text('No active classes yet',
              style: Theme.of(context).textTheme.headlineSmall),
          Text(
            'Create a class before sending to one.',
            style: Theme.of(context).textTheme.bodyLarge,
          ),
        ],
      ],
    );
  }

  Widget _targetSection() {
    switch (_audience) {
      case AnnouncementAudience.user:
        return _userPicker(ref.watch(announcementUserChoicesProvider));
      case AnnouncementAudience.classAudience:
        return _classPicker(ref.watch(announcementClassChoicesProvider));
      case AnnouncementAudience.all:
        return Text(
          kAnnouncementEveryoneHelper,
          style: Theme.of(context).textTheme.bodyLarge,
        );
    }
  }

  Widget _estimateCard(AsyncValue<int>? estimate) {
    final Widget content;
    if (estimate == null) {
      content = Text(
        '–',
        style: Theme.of(context).textTheme.displaySmall,
      );
    } else if (estimate.isLoading) {
      content = Row(
        children: <Widget>[
          const SizedBox(
            key: Key('announcement-estimate-loading'),
            width: 16,
            height: 16,
            child: CircularProgressIndicator(strokeWidth: 2),
          ),
          const SizedBox(width: AppTheme.spaceSm),
          Text(
            kAnnouncementEstimateLoadingCopy,
            style: Theme.of(context).textTheme.bodyLarge,
          ),
        ],
      );
    } else if (estimate.hasError) {
      final error = estimate.error;
      final forbidden = error is ApiException && error.statusCode == 403;
      content = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            forbidden
                ? kPermissionDeniedAdminCopy
                : kAnnouncementEstimateErrorCopy,
            style: Theme.of(context).textTheme.bodyLarge,
          ),
          if (!forbidden)
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                key: const Key('announcement-estimate-retry'),
                onPressed: () {
                  final key = _estimateKey;
                  if (key != null) {
                    ref.invalidate(announcementEstimateProvider(key));
                  }
                },
                child: const Text('Retry'),
              ),
            ),
        ],
      );
    } else {
      final count = estimate.value ?? 0;
      content = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            '$count',
            key: const Key('announcement-estimate'),
            style: Theme.of(context).textTheme.displaySmall?.copyWith(
                  fontFeatures: const <FontFeature>[
                    FontFeature.tabularFigures(),
                  ],
                ),
          ),
          if (count == 0)
            Text(
              'This audience has no members right now.',
              style: Theme.of(context).textTheme.bodyLarge,
            ),
          Text(
            kAnnouncementEstimateCaption,
            style: Theme.of(context).textTheme.bodyLarge,
          ),
        ],
      );
    }
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(AppTheme.spaceMd),
      color: AppTheme.surface,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            'Estimated recipients',
            style: Theme.of(context).textTheme.labelLarge,
          ),
          const SizedBox(height: AppTheme.spaceSm),
          content,
        ],
      ),
    );
  }

  Widget _composerCard(AsyncValue<int>? estimate) {
    final reason = _reasonFor(estimate);
    return Container(
      color: AppTheme.container,
      padding: const EdgeInsets.all(AppTheme.spaceMd),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            'Compose announcement',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: AppTheme.spaceMd),
          _messageField(),
          const SizedBox(height: AppTheme.spaceMd),
          _audienceField(),
          const SizedBox(height: AppTheme.spaceMd),
          _targetSection(),
          const SizedBox(height: AppTheme.spaceMd),
          _estimateCard(estimate),
          if (reason != null) ...<Widget>[
            const SizedBox(height: AppTheme.spaceSm),
            Text(reason, style: Theme.of(context).textTheme.labelLarge),
          ],
          const SizedBox(height: AppTheme.spaceMd),
          Row(
            children: <Widget>[
              FilledButton(
                key: const Key('announcement-send'),
                onPressed: _canSend(estimate) ? () {} : null,
                child: const Text('Send announcement'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _successChip() {
    if (_sentCount == null) return const SizedBox.shrink();
    final count = _sentCount!;
    return Container(
      key: const Key('announcement-sent-confirmation'),
      padding: const EdgeInsets.all(AppTheme.spaceMd),
      color: AppTheme.surface,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          const Icon(Icons.check_circle_outline),
          const SizedBox(width: AppTheme.spaceSm),
          Flexible(
            child: Text(
              count == 1
                  ? 'Announcement sent to 1 recipient.'
                  : 'Announcement sent to $count recipients.',
              style: Theme.of(context).textTheme.labelLarge,
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final key = _estimateKey;
    final estimate =
        key == null ? null : ref.watch(announcementEstimateProvider(key));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Announcements'),
        leading: const BackButton(),
        actions: <Widget>[
          IconButton(
            key: const Key('announcements-refresh'),
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: _refresh,
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(AppTheme.spaceLg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            _composerCard(estimate),
            const SizedBox(height: AppTheme.spaceLg),
            _successChip(),
          ],
        ),
      ),
    );
  }
}
