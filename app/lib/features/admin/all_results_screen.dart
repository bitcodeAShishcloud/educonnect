// Admin All results (BHLF-03): every teacher's submissions, read-only,
// filterable by class or exam. The client renders the server projection and
// owns no authority; a 403 fails closed with fixed copy and no data.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

class AllResultsScreen extends ConsumerStatefulWidget {
  const AllResultsScreen({super.key, this.initialExamId});

  /// Deep link from an exam card's "View results" action (07-04).
  final String? initialExamId;

  @override
  ConsumerState<AllResultsScreen> createState() => _AllResultsScreenState();
}

class _AllResultsScreenState extends ConsumerState<AllResultsScreen> {
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('All results'),
        leading: const BackButton(),
      ),
      body: const SizedBox.shrink(),
    );
  }
}
