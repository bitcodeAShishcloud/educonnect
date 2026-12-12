// Audit log browse surface (AUDT-02, T-06-15).
//
// Read-only: the UI never writes an audit entry. Filters are staged locally and
// applied on demand; every parameter is validated by the server (06-02) and the
// screen renders only the server projection fields. A 403 fails closed with
// fixed copy and no data (T-06-13).
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/permissions/caller_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/error_banner.dart';
import 'admin_read_providers.dart';

/// Verbatim UI-SPEC empty-state heading.
const String kAuditEmptyHeading = 'Nothing here yet';

/// Verbatim UI-SPEC empty-state body (no filters).
const String kAuditEmptyBody =
    "Privileged admin actions will appear here once they're performed.";

/// Verbatim UI-SPEC empty-state body (filters active).
const String kAuditNoMatchBody =
    'No audit entries match these filters. Try clearing filters or widening the date range.';

/// Injectable date-picker seam: production uses [showDatePicker]; tests supply
/// fixed dates so the range validation is provable without the calendar UI.
typedef AuditDatePicker = Future<DateTime?> Function(
  BuildContext context,
  DateTime initialDate,
);

Future<DateTime?> _defaultAuditDatePicker(
  BuildContext context,
  DateTime initialDate,
) {
  return showDatePicker(
    context: context,
    initialDate: initialDate,
    firstDate: DateTime(2020),
    lastDate: DateTime(2100),
  );
}

class AuditLogScreen extends ConsumerStatefulWidget {
  const AuditLogScreen({super.key, this.datePicker});

  final AuditDatePicker? datePicker;

  @override
  ConsumerState<AuditLogScreen> createState() => _AuditLogScreenState();
}

class _AuditLogScreenState extends ConsumerState<AuditLogScreen> {
  final TextEditingController _actor = TextEditingController();
  final TextEditingController _target = TextEditingController();
  String? _action;
  DateTime? _from;
  DateTime? _to;
  String? _paginationError;

  @override
  void dispose() {
    _actor.dispose();
    _target.dispose();
    super.dispose();
  }

  AuditFilters get _staged {
    final actor = _actor.text.trim();
    final target = _target.text.trim();
    return AuditFilters(
      actor: actor.isEmpty ? null : actor,
      action: _action,
      target: target.isEmpty ? null : target,
      from: _from,
      to: _to,
    );
  }

  Future<DateTime?> _pickDate(DateTime? current) {
    final picker = widget.datePicker ?? _defaultAuditDatePicker;
    return picker(context, current ?? DateTime.now());
  }

  Future<void> _apply() async {
    setState(() => _paginationError = null);
    await ref.read(auditLogProvider.notifier).applyFilters(_staged);
  }

  void _clear() {
    _actor.clear();
    _target.clear();
    setState(() {
      _action = null;
      _from = null;
      _to = null;
      _paginationError = null;
    });
    ref.read(auditLogProvider.notifier).clearFilters();
  }

  Future<void> _loadMore() async {
    setState(() => _paginationError = null);
    try {
      await ref.read(auditLogProvider.notifier).loadMore();
    } on Object {
      if (!mounted) return;
      setState(() => _paginationError = kAdminLoadErrorCopy);
    }
  }

  Widget _forbiddenBody() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppTheme.spaceLg),
        child: Text(
          kPermissionDeniedAdminCopy,
          style: Theme.of(context).textTheme.bodyLarge,
          textAlign: TextAlign.center,
        ),
      ),
    );
  }

  Widget _errorBody() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppTheme.spaceLg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            const ErrorBanner(message: kAdminLoadErrorCopy),
            const SizedBox(height: AppTheme.spaceMd),
            TextButton(
              onPressed: () => ref.invalidate(auditLogProvider),
              child: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _dateButton(
    String label,
    String key,
    DateTime? value,
    ValueChanged<DateTime?> onChanged,
  ) {
    return Row(
      children: <Widget>[
        Expanded(
          child: OutlinedButton(
            key: Key(key),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(48, 48),
            ),
            onPressed: () async {
              final picked = await _pickDate(value);
              if (picked != null) onChanged(picked);
            },
            child: Text(
              value == null ? label : '$label: ${formatAuditDate(value)}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ),
        if (value != null)
          IconButton(
            key: Key('$key-clear'),
            tooltip: 'Clear $label',
            icon: const Icon(Icons.clear, size: 18),
            onPressed: () => onChanged(null),
          ),
      ],
    );
  }

  Widget _filterPanel(AuditLogState state) {
    final staged = _staged;
    final showClear = staged.isActive || state.filters.isActive;
    final valid = staged.isValidRange;
    return Container(
      color: AppTheme.container,
      padding: const EdgeInsets.all(AppTheme.spaceMd),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          TextField(
            key: const Key('audit-filter-actor'),
            controller: _actor,
            decoration: const InputDecoration(
              labelText: 'Actor',
              isDense: true,
              border: OutlineInputBorder(),
            ),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: AppTheme.spaceMd),
          InputDecorator(
            decoration: const InputDecoration(
              labelText: 'Action',
              isDense: true,
              border: OutlineInputBorder(),
            ),
            child: DropdownButtonHideUnderline(
              child: DropdownButton<String?>(
                key: const Key('audit-filter-action'),
                value: _action,
                isExpanded: true,
                items: <DropdownMenuItem<String?>>[
                  const DropdownMenuItem<String?>(
                    value: null,
                    child: Text('All actions'),
                  ),
                  for (final code in AuditActionCodes.all)
                    DropdownMenuItem<String?>(
                      value: code,
                      child: Text(code),
                    ),
                ],
                onChanged: (String? value) =>
                    setState(() => _action = value),
              ),
            ),
          ),
          const SizedBox(height: AppTheme.spaceMd),
          TextField(
            key: const Key('audit-filter-target'),
            controller: _target,
            decoration: const InputDecoration(
              labelText: 'Target',
              isDense: true,
              border: OutlineInputBorder(),
            ),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: AppTheme.spaceMd),
          Row(
            children: <Widget>[
              Expanded(
                child: _dateButton(
                  'From',
                  'audit-filter-from',
                  _from,
                  (DateTime? value) => setState(() => _from = value),
                ),
              ),
              const SizedBox(width: AppTheme.spaceMd),
              Expanded(
                child: _dateButton(
                  'To',
                  'audit-filter-to',
                  _to,
                  (DateTime? value) => setState(() => _to = value),
                ),
              ),
            ],
          ),
          if (!valid) ...<Widget>[
            const SizedBox(height: AppTheme.spaceSm),
            Text(
              kInvalidAuditRangeCopy,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w400,
                color: AppTheme.destructive,
              ),
            ),
          ],
          const SizedBox(height: AppTheme.spaceMd),
          Row(
            children: <Widget>[
              FilledButton(
                key: const Key('audit-apply-filters'),
                onPressed: valid ? _apply : null,
                child: const Text('Apply filters'),
              ),
              if (showClear) ...<Widget>[
                const SizedBox(width: AppTheme.spaceSm),
                TextButton(
                  key: const Key('audit-clear-filters'),
                  onPressed: _clear,
                  child: const Text('Clear filters'),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }

  Widget _emptyState(AuditLogState state) {
    final filtered = state.filters.isActive;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(AppTheme.spaceLg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            const Icon(Icons.inbox_outlined, size: 48),
            const SizedBox(height: AppTheme.spaceLg),
            Text(
              kAuditEmptyHeading,
              style: Theme.of(context).textTheme.headlineSmall,
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: AppTheme.spaceMd),
            Text(
              filtered ? kAuditNoMatchBody : kAuditEmptyBody,
              style: Theme.of(context).textTheme.bodyLarge,
              textAlign: TextAlign.center,
            ),
            if (filtered) ...<Widget>[
              const SizedBox(height: AppTheme.spaceSm),
              TextButton(
                onPressed: _clear,
                child: const Text('Clear filters'),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _ellipsized(String value) {
    return Tooltip(
      message: value,
      child: Text(
        value,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: Theme.of(context).textTheme.bodyMedium,
      ),
    );
  }

  Widget _outcomeChip(AuditEntry entry) {
    final success = entry.outcome == 'success';
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppTheme.spaceSm,
        vertical: AppTheme.spaceXs,
      ),
      color: AppTheme.container,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(
            success ? Icons.check_circle_outline : Icons.error_outline,
            size: 16,
          ),
          const SizedBox(width: AppTheme.spaceXs),
          Text(
            entry.outcomeLabel,
            style: Theme.of(context).textTheme.labelLarge,
          ),
        ],
      ),
    );
  }

  Widget _cardField(String label, Widget value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppTheme.spaceXs),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          SizedBox(
            width: 88,
            child: Text(
              '$label:',
              style: Theme.of(context).textTheme.labelLarge,
            ),
          ),
          Expanded(child: value),
        ],
      ),
    );
  }

  Widget _entry(AuditEntry entry, bool wide) {
    final when = _ellipsized(entry.timeLabel);
    final actor = _ellipsized(entry.actor);
    final action = _ellipsized(entry.action ?? 'Unknown');
    final target = _ellipsized(entry.target);
    final outcome = _outcomeChip(entry);
    final summary = Text(
      formatAuditSummary(
        entry.summary,
        exclude: const <String>{'on_behalf_of'},
      ),
      style: Theme.of(context).textTheme.bodyLarge,
    );

    final visual = Container(
      color: AppTheme.surface,
      padding: const EdgeInsets.symmetric(
        horizontal: AppTheme.spaceMd,
        vertical: AppTheme.spaceSm,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (wide)
            Row(
              children: <Widget>[
                Expanded(flex: 3, child: when),
                Expanded(flex: 2, child: actor),
                Expanded(flex: 2, child: action),
                Expanded(flex: 2, child: target),
                Expanded(flex: 2, child: outcome),
              ],
            )
          else ...<Widget>[
            _cardField('When', when),
            _cardField('Actor', actor),
            _cardField('Action', action),
            _cardField('Target', target),
            _cardField('Outcome', outcome),
          ],
          const SizedBox(height: AppTheme.spaceSm),
          if (entry.onBehalfOf != null) ...<Widget>[
            Container(
              key: Key('audit-on-behalf-${entry.id}'),
              padding: const EdgeInsets.symmetric(
                horizontal: AppTheme.spaceSm,
                vertical: AppTheme.spaceXs,
              ),
              color: AppTheme.container,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  const Icon(Icons.supervisor_account_outlined, size: 16),
                  const SizedBox(width: AppTheme.spaceXs),
                  Flexible(
                    child: Text(
                      'On behalf of ${entry.onBehalfOf}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.labelLarge,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: AppTheme.spaceXs),
          ],
          summary,
          const Divider(height: AppTheme.spaceMd),
        ],
      ),
    );

    // Exactly one semantics node per entry: the composed label carries every
    // field, so descendants are excluded from the tree.
    return Semantics(
      key: Key('audit-entry-${entry.id}'),
      container: true,
      excludeSemantics: true,
      label: entry.semanticsLabel,
      child: visual,
    );
  }

  Widget _tableHeader() {
    final style = Theme.of(context).textTheme.labelLarge;
    Widget cell(int flex, String label) =>
        Expanded(flex: flex, child: Text(label, style: style));
    return Container(
      key: const Key('audit-table-header'),
      color: AppTheme.container,
      padding: const EdgeInsets.symmetric(
        horizontal: AppTheme.spaceMd,
        vertical: AppTheme.spaceSm,
      ),
      child: Row(
        children: <Widget>[
          cell(3, 'When'),
          cell(2, 'Actor'),
          cell(2, 'Action'),
          cell(2, 'Target'),
          cell(2, 'Outcome'),
        ],
      ),
    );
  }

  Widget _pagination(AuditLogState state) {
    if (state.loadingMore) {
      return const Padding(
        padding: EdgeInsets.all(AppTheme.spaceSm),
        child: Center(
          child: SizedBox(
            key: Key('audit-loading-more'),
            width: 40,
            height: 40,
            child: CircularProgressIndicator(),
          ),
        ),
      );
    }
    if (!state.hasMore) return const SizedBox.shrink();
    return Center(
      child: TextButton(
        key: const Key('audit-load-more'),
        onPressed: _loadMore,
        child: const Text('Load more'),
      ),
    );
  }

  Widget _dataBody(AuditLogState state) {
    return LayoutBuilder(
      builder: (BuildContext context, BoxConstraints constraints) {
        final wide = constraints.maxWidth >= 600;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            _filterPanel(state),
            if (_paginationError != null)
              Padding(
                padding: const EdgeInsets.all(AppTheme.spaceMd),
                child: ErrorBanner(message: _paginationError!),
              ),
            if (state.entries.isEmpty)
              Expanded(child: _emptyState(state))
            else ...<Widget>[
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppTheme.spaceMd,
                  AppTheme.spaceMd,
                  AppTheme.spaceMd,
                  AppTheme.spaceSm,
                ),
                child: Text(
                  'Showing ${state.entries.length} entries',
                  style: Theme.of(context).textTheme.labelLarge,
                ),
              ),
              if (wide) _tableHeader(),
              Expanded(
                child: ListView.builder(
                  itemCount: state.entries.length,
                  itemBuilder: (BuildContext context, int index) =>
                      _entry(state.entries[index], wide),
                ),
              ),
              _pagination(state),
            ],
          ],
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(auditLogProvider);
    final error = async.error;
    final forbidden = error is ApiException && error.statusCode == 403;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Audit log'),
        leading: const BackButton(),
        actions: <Widget>[
          IconButton(
            key: const Key('audit-refresh'),
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.read(auditLogProvider.notifier).refresh(),
          ),
        ],
      ),
      body: forbidden
          ? _forbiddenBody()
          : async.when(
              loading: () => const Center(
                child: SizedBox(
                  width: 40,
                  height: 40,
                  child: CircularProgressIndicator(),
                ),
              ),
              error: (Object _, StackTrace __) => _errorBody(),
              data: _dataBody,
            ),
    );
  }
}
