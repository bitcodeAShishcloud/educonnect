// Admin announcement composer/history surface (ANNC-01..03).
//
// The client is never authoritative: it posts a plain-text message plus an
// audience target name and renders the server's estimate, history projection
// and fixed client copy keyed by HTTP status code. The raw server message is
// never rendered (T-10-15, T-10-16).
import 'dart:async';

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

/// Verbatim UI-SPEC send-outcome copy, keyed by HTTP status at the widget.
const String kAnnouncementSendErrorCopy =
    "We couldn't send that. Check your connection and try again.";
// The announcement is committed but the whole fan-out failed: never render the
// success chip in that case (WR-01).
const String kAnnouncementDeliveryFailedCopy =
    "The announcement was saved, but we couldn't deliver it. Recipients may "
    'not be notified.';
const String kAnnouncementInvalidCopy =
    "That announcement wasn't accepted. Check the message and audience, then "
    'try again.';
const String kAnnouncementAudienceGoneCopy =
    'That audience no longer exists. Pick another one.';
const String kAnnouncementRateLimitedCopy =
    "You're sending too quickly. Wait a minute, then try again.";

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

  bool _sending = false;

  /// The request_id of the current logical send, reused by Retry and cleared
  /// on success or on any composer edit (T-10-17).
  String? _pendingRequestId;

  String? _sendError;
  bool _sendRetryable = false;

  /// UX-only 429 countdown; the server stays authoritative (A-10-11).
  int _rateLimitSeconds = 0;
  Timer? _rateLimitTimer;

  /// A failed next history page; the loaded entries stay visible.
  String? _historyMoreError;

  @override
  void dispose() {
    _rateLimitTimer?.cancel();
    _message.dispose();
    super.dispose();
  }

  /// Any composer edit invalidates the success chip and the pending logical
  /// send, so the next send gets a fresh request_id.
  void _composerChanged() {
    setState(() {
      _sentCount = null;
      _pendingRequestId = null;
      _sendError = null;
      _sendRetryable = false;
    });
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
    if (_sending || _rateLimitSeconds > 0) return false;
    if (_message.text.trim().isEmpty || _message.text.length > 500) {
      return false;
    }
    return _reasonFor(estimate) == null;
  }

  /// Resolved display name for the confirmation sentence.
  String _audienceName() {
    switch (_audience) {
      case AnnouncementAudience.user:
        final users =
            ref.read(announcementUserChoicesProvider).value ??
                const <AnnouncementUserChoice>[];
        for (final user in users) {
          if (user.uid == _userId) return user.email;
        }
        return _userId ?? '';
      case AnnouncementAudience.classAudience:
        final classes =
            ref.read(announcementClassChoicesProvider).value ??
                const <AnnouncementClassChoice>[];
        for (final klass in classes) {
          if (klass.classId == _classId) return klass.batchName;
        }
        return _classId ?? '';
      case AnnouncementAudience.all:
        return 'everyone';
    }
  }

  /// Irreversible-send confirmation naming the audience and the server
  /// estimate. Cancel keeps every entered value and sends nothing.
  Future<void> _confirmAndSend(int count) async {
    final name = _audienceName();
    final sentence = switch (_audience) {
      AnnouncementAudience.user =>
        'Send to $name? They will receive it as a push notification. '
            "A sent announcement can't be edited or recalled.",
      AnnouncementAudience.classAudience =>
        'Send to $name? About $count recipients will receive it as a push '
            "notification. A sent announcement can't be edited or recalled.",
      AnnouncementAudience.all =>
        'Send to everyone? About $count students and teachers will receive '
            "it as a push notification. Admins won't. A sent announcement "
            "can't be edited or recalled.",
    };
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext dialogContext) => AlertDialog(
        title: const Text('Send announcement?'),
        content: Text(sentence),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            key: const Key('announcement-send-confirm'),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Send announcement'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) await _send();
  }

  Future<void> _send() async {
    final requestId = _pendingRequestId ??= newAnnouncementRequestId();
    setState(() {
      _sending = true;
      _sendError = null;
      _sendRetryable = false;
      _sentCount = null;
    });
    try {
      final outcome = await ref.read(announcementSendProvider.notifier).send(
            audience: _audience,
            classId: _classId,
            uid: _userId,
            body: _message.text.trim(),
            requestId: requestId,
          );
      if (!mounted) return;
      setState(() {
        _sending = false;
        _pendingRequestId = null;
        _message.clear();
        if (outcome.deliveryFailed) {
          // Committed but undelivered: the request id is done (a retry would
          // only replay the stored duplicate), and success must not be shown.
          _sendError = kAnnouncementDeliveryFailedCopy;
          _sendRetryable = false;
        } else {
          _sentCount = outcome.recipientCount;
        }
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      _handleSendError(error);
    } on Object {
      if (!mounted) return;
      setState(() {
        _sending = false;
        _sendError = kAnnouncementSendErrorCopy;
        _sendRetryable = true;
      });
    }
  }

  /// Fixed client copy keyed by status code; the server message is never
  /// rendered (T-10-15).
  void _handleSendError(ApiException error) {
    if (error.code == 'TOKEN_STALE') {
      ref.invalidate(callerProvider);
      setState(() {
        _sending = false;
        _sendError = kSessionStaleCopy;
        _sendRetryable = false;
      });
      return;
    }
    switch (error.statusCode) {
      case 400:
        setState(() {
          _sending = false;
          _sendError = kAnnouncementInvalidCopy;
          _sendRetryable = false;
        });
      case 403:
        setState(() {
          _sending = false;
          _sendError = kPermissionDeniedAdminCopy;
          _sendRetryable = false;
        });
      case 404:
        setState(() {
          _sending = false;
          _sendError = kAnnouncementAudienceGoneCopy;
          _sendRetryable = false;
          _userId = null;
          _classId = null;
          _pickerEpoch++;
          // The target is gone: a retry must not replay the old request id.
          _pendingRequestId = null;
        });
      case 429:
        setState(() {
          _sending = false;
          _sendError = kAnnouncementRateLimitedCopy;
          _sendRetryable = false;
        });
        _startRateLimit();
      default:
        setState(() {
          _sending = false;
          _sendError = kAnnouncementSendErrorCopy;
          _sendRetryable = true;
        });
    }
  }

  void _startRateLimit() {
    _rateLimitTimer?.cancel();
    setState(() => _rateLimitSeconds = 60);
    _rateLimitTimer = Timer.periodic(const Duration(seconds: 1), (Timer timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      setState(() {
        _rateLimitSeconds -= 1;
        if (_rateLimitSeconds <= 0) {
          _rateLimitSeconds = 0;
          timer.cancel();
        }
      });
    });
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
          enabled: !_sending,
          minLines: 3,
          maxLines: 6,
          maxLength: 500,
          maxLengthEnforcement: MaxLengthEnforcement.none,
          textCapitalization: TextCapitalization.sentences,
          onChanged: (_) => _composerChanged(),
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
              onChanged: _sending
                  ? null
                  : (AnnouncementAudience? value) {
                      if (value == null) return;
                      _audience = value;
                      // A target change is a composer edit: the next send is a
                      // new logical request, never a replay of the old one
                      // (WR-02).
                      _composerChanged();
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
            onChanged: loading || failed || users.isEmpty || _sending
                ? null
                : (String? value) {
                    _userId = value;
                    _composerChanged();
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
            onChanged: loading || failed || classes.isEmpty || _sending
                ? null
                : (String? value) {
                    _classId = value;
                    _composerChanged();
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
          if (_sendError != null) ...<Widget>[
            const SizedBox(height: AppTheme.spaceSm),
            ErrorBanner(
              key: _sendError == kAnnouncementRateLimitedCopy
                  ? const Key('announcement-rate-limited')
                  : null,
              message: _sendError,
            ),
            if (_sendRetryable)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  key: const Key('announcement-send-retry'),
                  onPressed: _send,
                  child: const Text('Retry'),
                ),
              )
            else if (_rateLimitSeconds == 0)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => setState(() => _sendError = null),
                  child: const Text('Dismiss'),
                ),
              ),
          ],
          const SizedBox(height: AppTheme.spaceMd),
          Row(
            children: <Widget>[
              FilledButton(
                key: const Key('announcement-send'),
                onPressed: _canSend(estimate)
                    ? () => _confirmAndSend(estimate?.value ?? 0)
                    : null,
                child: _sending
                    ? Row(
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          const SizedBox(
                            key: Key('announcement-sending-indicator'),
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: AppTheme.surface,
                            ),
                          ),
                          const SizedBox(width: AppTheme.spaceSm),
                          const Text('Sending…'),
                        ],
                      )
                    : const Text('Send announcement'),
              ),
              if (_rateLimitSeconds > 0) ...<Widget>[
                const SizedBox(width: AppTheme.spaceMd),
                Text(
                  'Try again in ${_rateLimitSeconds}s',
                  key: const Key('announcement-rate-limit-countdown'),
                  style: Theme.of(context).textTheme.labelLarge,
                ),
              ],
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

  // --- history -------------------------------------------------------------

  Future<void> _loadMoreHistory() async {
    setState(() => _historyMoreError = null);
    try {
      await ref.read(announcementHistoryProvider.notifier).loadMore();
    } on Object {
      // Keep the loaded entries: a failed next page is not a failed view.
      if (!mounted) return;
      setState(() => _historyMoreError = kAdminLoadErrorCopy);
    }
  }

  Widget _audienceChip(AnnouncementHistoryEntry entry) {
    final IconData icon = switch (entry.audience) {
      'user' => Icons.person_outline,
      'class' => Icons.school_outlined,
      _ => Icons.public,
    };
    final label = entry.audienceChipLabel;
    return Semantics(
      label: label,
      child: Tooltip(
        message: label,
        child: Container(
          padding: const EdgeInsets.symmetric(
            horizontal: AppTheme.spaceSm,
            vertical: AppTheme.spaceXs,
          ),
          color: AppTheme.container,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Icon(icon, size: 16),
              const SizedBox(width: AppTheme.spaceXs),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.labelLarge,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _historyEntry(AnnouncementHistoryEntry entry) {
    return Card(
      key: Key('announcement-history-entry-${entry.id}'),
      color: AppTheme.surface,
      child: Padding(
        padding: const EdgeInsets.all(AppTheme.spaceMd),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(
              entry.body,
              style: Theme.of(context).textTheme.bodyLarge,
            ),
            const SizedBox(height: AppTheme.spaceSm),
            Wrap(
              spacing: AppTheme.spaceSm,
              runSpacing: AppTheme.spaceXs,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: <Widget>[
                _audienceChip(entry),
                Text(
                  entry.recipientLabel,
                  style: Theme.of(context).textTheme.labelLarge,
                ),
                Text(
                  entry.senderLabel,
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
                Text(
                  entry.createdAt == null
                      ? 'Unknown time'
                      : formatAuditTimestamp(entry.createdAt!),
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _historyBody(AnnouncementHistoryState state) {
    if (state.entries.isEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            'No announcements yet',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: AppTheme.spaceSm),
          Text(
            'Announcements you send will appear here with their audience '
            'and recipient count.',
            style: Theme.of(context).textTheme.bodyLarge,
          ),
        ],
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(
          'Showing ${state.entries.length} announcements',
          style: Theme.of(context).textTheme.labelLarge,
        ),
        const SizedBox(height: AppTheme.spaceMd),
        for (final entry in state.entries) ...<Widget>[
          _historyEntry(entry),
          const SizedBox(height: AppTheme.spaceMd),
        ],
        if (_historyMoreError != null) ...<Widget>[
          ErrorBanner(message: _historyMoreError!),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              key: const Key('announcement-history-more-retry'),
              onPressed: _loadMoreHistory,
              child: const Text('Retry'),
            ),
          ),
        ],
        if (state.loadingMore)
          const Center(
            child: Padding(
              padding: EdgeInsets.all(AppTheme.spaceSm),
              child: SizedBox(
                key: Key('announcement-history-loading-more'),
                width: 16,
                height: 16,
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
            ),
          )
        else if (state.hasMore)
          Center(
            child: TextButton(
              key: const Key('announcement-history-load-more'),
              onPressed: _loadMoreHistory,
              child: const Text('Load more'),
            ),
          ),
      ],
    );
  }

  Widget _historyErrorBody(Object error) {
    if (error is ApiException && error.statusCode == 403) {
      return Text(
        kPermissionDeniedAdminCopy,
        style: Theme.of(context).textTheme.bodyLarge,
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        const ErrorBanner(message: kAdminLoadErrorCopy),
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(
            onPressed: () => ref.invalidate(announcementHistoryProvider),
            child: const Text('Retry'),
          ),
        ),
      ],
    );
  }

  Widget _historySection() {
    final async = ref.watch(announcementHistoryProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text('History', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: AppTheme.spaceMd),
        async.when(
          loading: () => const Center(
            child: Padding(
              padding: EdgeInsets.all(AppTheme.spaceLg),
              child: SizedBox(
                key: Key('announcement-history-loading'),
                width: 40,
                height: 40,
                child: CircularProgressIndicator(),
              ),
            ),
          ),
          error: (Object error, StackTrace _) => _historyErrorBody(error),
          data: _historyBody,
        ),
      ],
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
            if (_sentCount != null) ...<Widget>[
              _successChip(),
              const SizedBox(height: AppTheme.spaceLg),
            ],
            _historySection(),
          ],
        ),
      ),
    );
  }
}
