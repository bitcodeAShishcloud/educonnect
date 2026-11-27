// Immediate server-graded result (STUD-04, A-20, D-06). The screen is derived
// ONLY from the submit response and the student's own answers. No correct-option
// index, marks authority or answer key exists on the client: correctness is
// conveyed with the accent check on the server-provided marks summary and a
// neutral outline plus the explicit "Your answer"/"Correct answer" labels on
// each question row — no new semantic color is introduced (04-UI-SPEC.md:79).
import 'package:flutter/material.dart';

import '../student/exam_attempt_screen.dart'
    show ExamResult, StudentAttemptQuestion, kAutoSubmittedChip;

class ResultScreen extends StatelessWidget {
  const ResultScreen({
    super.key,
    required this.result,
    required this.questions,
  });

  final ExamResult result;
  final List<StudentAttemptQuestion> questions;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: <Widget>[
        Row(
          children: <Widget>[
            const Icon(
              Icons.check_circle,
              key: Key('grade-check'),
              color: Color(0xFF0D47A1),
              size: 28,
            ),
            const SizedBox(width: 8),
            Text(
              'Marks obtained: ${result.marksObtained} / ${result.totalMarks}',
              style: const TextStyle(
                  fontSize: 20, fontWeight: FontWeight.w600),
            ),
          ],
        ),
        if (result.autoSubmitted) ...<Widget>[
          const SizedBox(height: 8),
          Chip(
            key: const Key('auto-submitted-chip'),
            label: const Text(kAutoSubmittedChip),
          ),
        ],
        const SizedBox(height: 24),
        ...questions.map((question) {
          final selected = result.answers[question.id];
          final yourAnswer = selected != null &&
                  selected >= 0 &&
                  selected < question.options.length
              ? question.options[selected]
              : 'Not answered';
          return Padding(
            padding: const EdgeInsets.only(bottom: 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  question.questionText,
                  style: const TextStyle(
                      fontSize: 16, fontWeight: FontWeight.w400),
                ),
                const SizedBox(height: 8),
                Text('Your answer: $yourAnswer'),
                const SizedBox(height: 4),
                Row(
                  children: const <Widget>[
                    Icon(
                      Icons.radio_button_unchecked,
                      key: Key('correct-outline'),
                      color: Color(0xFF000000),
                      size: 20,
                    ),
                    SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Correct answer: Graded on the server',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          );
        }),
      ],
    );
  }
}
