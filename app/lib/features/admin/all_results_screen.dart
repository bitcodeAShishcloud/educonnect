// Admin All results (BHLF-03): every teacher's submissions, read-only,
// filterable by class or exam. The client renders the server projection and
// owns no authority (T-07-14); a 403 fails closed with fixed copy and no data
// (T-07-11). No raw server message is ever rendered.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/permissions/caller_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/error_banner.dart';
import 'admin_read_providers.dart' show kAdminLoadErrorCopy, formatAuditTimestamp;
import 'all_results_providers.dart';

/// Verbatim UI-SPEC copy for the results surface.
const String kResultsIntroCopy =
    "Every teacher's submissions and results, read-only. Filter by class or exam.";
const String kResultsEmptyHeading = 'No results yet';
const String kResultsEmptyBody =
    'No results yet. Submissions will appear here after students submit.';
const String kResultsNoMatchBody =
    'No results match these filters. Try clearing filters.';
const String kResultsAutoSubmittedLabel = 'Auto-submitted';

class AllResultsScreen extends ConsumerStatefulWidget {
  const AllResultsScreen({super.key, this.initialExamId});

  /// Deep link from an exam card's "View results" action (07-04): the exam
  /// filter starts applied and the dropdown shows that exam.
  final String? initialExamId;

  @override
  ConsumerState<AllResultsScreen> createState() => _AllResultsScreenState();
}

class _AllResultsScreenState extends ConsumerState<AllResultsScreen> {
  String? _stagedClassId;
  String? _stagedExamId;
  String? _appliedClassId;
  String? _appliedExamId;
  int _visible = kResultsChunkSize;

  @override
  void initState() {
    super.initState();
    _stagedExamId = widget.initialExamId;
    _appliedExamId = widget.initialExamId;
  }

  AdminResultsFilters get _applied =>
      AdminResultsFilters(classId: _appliedClassId, examId: _appliedExamId);

  void _applyFilters() {
    setState(() {
      _appliedClassId = _stagedClassId;
      _appliedExamId = _stagedExamId;
      _visible = kResultsChunkSize;
    });
  }

  void _clearFilters() {
    setState(() {
      _stagedClassId = null;
      _stagedExamId = null;
      _appliedClassId = null;
      _appliedExamId = null;
      _visible = kResultsChunkSize;
    });
  }

  void _loadMore() {
    setState(() => _visible += kResultsChunkSize);
  }

  void _refresh() {
    setState(() => _visible = kResultsChunkSize);
    ref.invalidate(adminExamsProvider);
    ref.invalidate(adminClassesProvider);
    ref.invalidate(allResultsProvider);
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
              onPressed: _refresh,
              child: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _dropdown<T>({
    required String key,
    required String label,
    required T? value,
    required List<DropdownMenuItem<T?>> items,
    required ValueChanged<T?> onChanged,
  }) {
    return InputDecorator(
      decoration: InputDecoration(
        labelText: label,
        isDense: true,
        border: const OutlineInputBorder(),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<T?>(
          key: Key(key),
          value: value,
          isExpanded: true,
          items: items,
          onChanged: onChanged,
        ),
      ),
    );
  }

  Widget _filterPanel(
    List<AdminExamSummary> exams,
    List<AdminClassSummary> classes,
  ) {
    final classValue =
        classes.any((c) => c.classId == _stagedClassId) ? _stagedClassId : null;
    final examValue =
        exams.any((e) => e.examId == _stagedExamId) ? _stagedExamId : null;
    return Container(
      color: AppTheme.container,
      padding: const EdgeInsets.all(AppTheme.spaceMd),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(kResultsIntroCopy, style: Theme.of(context).textTheme.bodyLarge),
          const SizedBox(height: AppTheme.spaceMd),
          _dropdown<String>(
            key: 'results-filter-class',
            label: 'Class',
            value: classValue,
            items: <DropdownMenuItem<String?>>[
              const DropdownMenuItem<String?>(
                value: null,
                child: Text('All classes'),
              ),
              for (final klass in classes)
                DropdownMenuItem<String?>(
                  value: klass.classId,
                  child: Text(klass.label),
                ),
            ],
            onChanged: (String? value) =>
                setState(() => _stagedClassId = value),
          ),
          const SizedBox(height: AppTheme.spaceMd),
          _dropdown<String>(
            key: 'results-filter-exam',
            label: 'Exam',
            value: examValue,
            items: <DropdownMenuItem<String?>>[
              const DropdownMenuItem<String?>(
                value: null,
                child: Text('All exams'),
              ),
              for (final exam in exams)
                DropdownMenuItem<String?>(
                  value: exam.examId,
                  child: Text(exam.title),
                ),
            ],
            onChanged: (String? value) => setState(() => _stagedExamId = value),
          ),
          const SizedBox(height: AppTheme.spaceMd),
          Row(
            children: <Widget>[
              FilledButton(
                key: const Key('results-apply-filters'),
                onPressed: _applyFilters,
                child: const Text('Apply filters'),
              ),
              if (_applied.isActive) ...<Widget>[
                const SizedBox(width: AppTheme.spaceSm),
                TextButton(
                  key: const Key('results-clear-filters'),
                  onPressed: _clearFilters,
                  child: const Text('Clear filters'),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }

  Widget _emptyState() {
    final filtered = _applied.isActive;
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(AppTheme.spaceLg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            const Icon(Icons.assessment_outlined, size: 48),
            const SizedBox(height: AppTheme.spaceLg),
            Text(
              kResultsEmptyHeading,
              style: Theme.of(context).textTheme.headlineSmall,
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: AppTheme.spaceMd),
            Text(
              filtered ? kResultsNoMatchBody : kResultsEmptyBody,
              style: Theme.of(context).textTheme.bodyLarge,
              textAlign: TextAlign.center,
            ),
            if (filtered) ...<Widget>[
              const SizedBox(height: AppTheme.spaceSm),
              TextButton(
                onPressed: _clearFilters,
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

  String _submittedLabel(AdminResultRow row) => row.submittedAt == null
      ? 'Unknown time'
      : formatAuditTimestamp(row.submittedAt!);

  Widget _submittedValue(AdminResultRow row) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        _ellipsized(_submittedLabel(row)),
        if (row.autoSubmitted)
          Container(
            margin: const EdgeInsets.only(top: AppTheme.spaceXs),
            padding: const EdgeInsets.symmetric(
              horizontal: AppTheme.spaceSm,
              vertical: AppTheme.spaceXs,
            ),
            color: AppTheme.container,
            child: Text(
              kResultsAutoSubmittedLabel,
              style: Theme.of(context).textTheme.labelLarge,
            ),
          ),
      ],
    );
  }

  String _semanticsLabel(AdminResultRow row) {
    final auto = row.autoSubmitted ? ', auto-submitted' : '';
    return 'Student ${row.studentId}, exam ${row.examTitle}, '
        'class ${row.classId}, teacher ${row.teacherId}, '
        'marks ${row.marksObtained}, submitted ${_submittedLabel(row)}$auto';
  }

  Widget _field(String label, Widget value) {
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

  Widget _row(AdminResultRow row, bool wide) {
    final submitted = _submittedValue(row);
    final visual = Container(
      color: AppTheme.surface,
      padding: const EdgeInsets.symmetric(
        horizontal: AppTheme.spaceMd,
        vertical: AppTheme.spaceSm,
      ),
      child: wide
          ? Row(
              children: <Widget>[
                Expanded(flex: 2, child: _ellipsized(row.studentId)),
                Expanded(flex: 3, child: _ellipsized(row.examTitle)),
                Expanded(flex: 2, child: _ellipsized(row.classId)),
                Expanded(flex: 2, child: _ellipsized(row.teacherId)),
                Expanded(flex: 1, child: _ellipsized('${row.marksObtained}')),
                Expanded(flex: 3, child: submitted),
              ],
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                _field('Student', _ellipsized(row.studentId)),
                _field('Exam', _ellipsized(row.examTitle)),
                _field('Class', _ellipsized(row.classId)),
                _field('Teacher', _ellipsized(row.teacherId)),
                _field('Marks', _ellipsized('${row.marksObtained}')),
                _field('Submitted', submitted),
              ],
            ),
    );

    // Exactly one semantics node per row: the composed label carries every
    // field, so descendants are excluded from the tree.
    return Semantics(
      key: Key('results-row-${row.submissionId}'),
      container: true,
      excludeSemantics: true,
      label: _semanticsLabel(row),
      child: visual,
    );
  }

  Widget _tableHeader() {
    final style = Theme.of(context).textTheme.labelLarge;
    Widget cell(int flex, String label) =>
        Expanded(flex: flex, child: Text(label, style: style));
    return Container(
      key: const Key('results-table-header'),
      color: AppTheme.container,
      padding: const EdgeInsets.symmetric(
        horizontal: AppTheme.spaceMd,
        vertical: AppTheme.spaceSm,
      ),
      child: Row(
        children: <Widget>[
          cell(2, 'Student'),
          cell(3, 'Exam'),
          cell(2, 'Class'),
          cell(2, 'Teacher'),
          cell(1, 'Marks'),
          cell(3, 'Submitted'),
        ],
      ),
    );
  }

  Widget _dataBody(
    List<AdminResultRow> rows,
    List<AdminExamSummary> exams,
    List<AdminClassSummary> classes,
  ) {
    final visible = rows.length < _visible ? rows.length : _visible;
    return LayoutBuilder(
      builder: (BuildContext context, BoxConstraints constraints) {
        final wide = constraints.maxWidth >= 600;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            _filterPanel(exams, classes),
            if (rows.isEmpty)
              Expanded(child: _emptyState())
            else ...<Widget>[
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppTheme.spaceMd,
                  AppTheme.spaceMd,
                  AppTheme.spaceMd,
                  AppTheme.spaceSm,
                ),
                child: Text(
                  'Showing $visible results',
                  style: Theme.of(context).textTheme.labelLarge,
                ),
              ),
              if (wide) _tableHeader(),
              Expanded(
                child: ListView.builder(
                  itemCount: visible,
                  itemBuilder: (BuildContext context, int index) =>
                      _row(rows[index], wide),
                ),
              ),
              if (visible < rows.length)
                Center(
                  child: TextButton(
                    key: const Key('results-load-more'),
                    onPressed: _loadMore,
                    child: const Text('Load more'),
                  ),
                ),
            ],
          ],
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final asyncRows = ref.watch(allResultsProvider(_applied));
    final exams = ref.watch(adminExamsProvider).value ??
        const <AdminExamSummary>[];
    final classes = ref.watch(adminClassesProvider).value ??
        const <AdminClassSummary>[];
    final error = asyncRows.error;
    final forbidden = error is ApiException && error.statusCode == 403;

    return Scaffold(
      appBar: AppBar(
        title: const Text('All results'),
        leading: const BackButton(),
        actions: <Widget>[
          IconButton(
            key: const Key('results-refresh'),
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: _refresh,
          ),
        ],
      ),
      body: forbidden
          ? _forbiddenBody()
          : asyncRows.when(
              loading: () => const Center(
                child: SizedBox(
                  width: 40,
                  height: 40,
                  child: CircularProgressIndicator(),
                ),
              ),
              error: (Object _, StackTrace __) => _errorBody(),
              data: (List<AdminResultRow> rows) =>
                  _dataBody(rows, exams, classes),
            ),
    );
  }
}
