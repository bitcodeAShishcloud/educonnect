// Audit log browse surface (AUDT-02). Delivered fully by Task 2 of 06-04; this
// placeholder only exists so the Overview navigation tile resolves at the end
// of Task 1's commit.
import 'package:flutter/material.dart';

class AuditLogScreen extends StatelessWidget {
  const AuditLogScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Audit log'),
        leading: const BackButton(),
      ),
      body: const SizedBox.shrink(),
    );
  }
}
