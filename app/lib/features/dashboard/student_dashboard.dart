// Student role dashboard (AUTH-02, D-09) — mobile-first content body.
// Navigation is owned by the shared AdaptiveShell wired in app_router.dart;
// keeping this widget content-only avoids two competing navigation surfaces.
// Data views arrive in Phase 4; until then the shared empty-state copy is shown.
// 03-03 hosts the dedicated iOS permission control and its non-blocking note
// here (student-only; no notification center, no second navigation surface).
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_providers.dart';
import '../../core/auth/auth_providers.dart';
import '../../core/notifications/foreground_toast.dart';
import '../../core/notifications/notification_service.dart';
import '../../core/routing/section_provider.dart';
import '../../features/auth/enable_notifications_button.dart';
import '../../features/student/exam_attempt_screen.dart';
import '../../features/student/home_screen.dart';
import '../../features/student/meeting_screen.dart';
import '../../shared/widgets/empty_state.dart';
import '../../shared/widgets/permission_note.dart';

/// Positions in the verbatim kStudentDestinations allow-list in app_router.dart.
const int kStudentClassesSection = 0;
const int kStudentMeetingsSection = 1;
const int kStudentExamsSection = 2;

/// Test seam for the destination pushed by the Meetings Join Class CTA.
/// Production uses [StudentDashboard.buildMeetingScreen].
typedef MeetingScreenBuilder = Widget Function(String meetingId);

class StudentDashboard extends ConsumerStatefulWidget {
  /// The role decoded from the signed claim. Display/accessibility only — never
  /// an authorization input.
  const StudentDashboard({
    super.key,
    this.role = 'student',
    this.multiPane = false,
    this.sectionOverride,
    this.meetingScreenBuilder,
  });

  final String role;

  /// True at the 840dp expanded breakpoint supplied by AdaptiveShell.
  final bool multiPane;

  /// Test-only seam for the UX-only section index. Production reads the shared
  /// provider written by AdaptiveShell; no authority is derived from either.
  final int? sectionOverride;

  /// Test-only seam; the default target is the authorized [MeetingScreen].
  final MeetingScreenBuilder? meetingScreenBuilder;

  /// The one production navigation target: only the meeting id crosses into
  /// the screen; the room secret is fetched server-side from the join route.
  static MeetingScreen buildMeetingScreen(String meetingId, ApiClient apiClient) {
    return MeetingScreen(meetingId: meetingId, apiClient: apiClient);
  }

  @override
  ConsumerState<StudentDashboard> createState() => _StudentDashboardState();
}

class _StudentDashboardState extends ConsumerState<StudentDashboard> {
  /// null = no attempt yet; true = token registered; false = denied/unavailable.
  bool? _permissionGranted;

  /// Every valid student destination reaches the one home surface. The
  /// Meetings section now owns the Join Class CTA; out-of-range indices fall
  /// back to the first destination so a forged index reveals no privileged
  /// surface (T-04-04). Navigation passes only an id — the room secret is
  /// fetched by the meeting screen through the server join route (D-06).
  Widget _bodyFor(BuildContext context, int section) {
    if (section < kStudentClassesSection ||
        section > kStudentExamsSection) {
      section = kStudentClassesSection;
    }
    final apiClient = ref.read(apiClientProvider);
    final builder = widget.meetingScreenBuilder ??
        (String meetingId) =>
            StudentDashboard.buildMeetingScreen(meetingId, apiClient);
    return StudentHomeScreen(
      onStartExam: (examId) => Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => ExamAttemptScreen(examId: examId),
        ),
      ),
      onJoinMeeting: (meetingId) => Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => builder(meetingId),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final uid = ref.watch(authStateProvider).value?.uid;
    final int section =
        widget.sectionOverride ?? ref.watch(roleSectionProvider) ?? 0;
    final body = _bodyFor(context, section);
    final content = widget.multiPane
        ? Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Expanded(child: body),
              const SizedBox(width: 32),
              const Expanded(child: EmptyState()),
            ],
          )
        : body;

    return _ForegroundToastPresenter(
      child: Semantics(
        label: 'Student dashboard for ${widget.role}',
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              if (uid != null)
                EnableNotificationsButton(
                  uid: uid,
                  onResult: (granted) {
                    if (!mounted) return;
                    setState(() => _permissionGranted = granted);
                  },
                ),
              const SizedBox(height: 8),
              PermissionNote(
                denied: _permissionGranted == false,
                // Desktop already renders DesktopNotice with the honest
                // "only while the app is open" limitation; a second "not
                // available" note here would contradict it (WR-02).
                unavailable: !notificationService.isDesktopFallback &&
                    !notificationService.isSupported,
              ),
              const SizedBox(height: 24),
              Expanded(child: content),
            ],
          ),
        ),
      ),
    );
  }
}

/// Attaches the facade's single `onMessage` toast to a visible presenter.
/// ScaffoldMessenger replaces the current snack bar on each new message, which
/// gives the required 0-or-1 latest-wins behaviour. No notification center.
class _ForegroundToastPresenter extends StatefulWidget {
  const _ForegroundToastPresenter({required this.child});

  final Widget child;

  @override
  State<_ForegroundToastPresenter> createState() =>
      _ForegroundToastPresenterState();
}

class _ForegroundToastPresenterState extends State<_ForegroundToastPresenter> {
  @override
  void initState() {
    super.initState();
    notificationService.setPresenter(_present);
  }

  @override
  void dispose() {
    notificationService.setPresenter(null);
    super.dispose();
  }

  void _present(RemoteMessage message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: ForegroundToastBanner(
          message: message,
          // Detail destination is a Phase 4 feature screen (NOTF-01 is out of
          // this phase); the tap affordance and semantics are already present.
          onOpenDetail: () {},
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
