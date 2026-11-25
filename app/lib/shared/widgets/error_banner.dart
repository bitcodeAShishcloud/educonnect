// Inline error banner (UI-SPEC Copywriting Contract, T-03-04).
// Renders the documented copy as PLAIN text. No rich-HTML rendering path exists
// on the primary client boundary, so backend envelopes cannot inject markup.
import 'package:flutter/material.dart';

const String kSignInErrorCopy =
    "We couldn't sign you in. Check your email and password, then try again.";

class ErrorBanner extends StatelessWidget {
  /// Defaults to the exact UI-SPEC copy. Pass only trusted, fixed strings.
  final String? message;

  const ErrorBanner({super.key, this.message});

  @override
  Widget build(BuildContext context) {
    final text = message ?? kSignInErrorCopy;
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: const Color(0xFFFFFFFF),
          border: Border.all(color: const Color(0xFFB3261E)),
          borderRadius: BorderRadius.circular(4),
        ),
        child: Text(
          text,
          style: const TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w400,
            color: Color(0xFFB3261E),
            height: 1.4,
          ),
        ),
      ),
    );
  }
}
