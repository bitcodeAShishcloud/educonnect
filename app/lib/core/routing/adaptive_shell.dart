// Shared Material 3 adaptive navigation shell (AUTH-04, D-06, D-09).
//
// One navigation surface for every role and every target: NavigationBar below
// 600dp, NavigationRail from 600dp, and a multi-pane body from 840dp. These are
// the canonical Material 3 window-size-class breakpoints in the approved
// UI-SPEC; the same thresholds apply on Web. No responsive-layout package is
// added — LayoutBuilder and package:flutter/material.dart are sufficient.
//
// Every destination exposes a 48x48dp hit region even though its glyph is 24dp,
// and icon-only controls carry both Tooltip and Semantics labels. The #0D47A1
// accent is used only for the selected indicator/icon and the dialog's primary
// action (never for body text); the destructive token is reserved for the
// sign-out control. Destination *content* is supplied by the caller from the
// rebuilt role claim; this widget is UX only — server requireRole and Firestore
// rules authorize.
//
// Sign out is reachable from every role dashboard and every window class: an
// AppBar action (all breakpoints) plus a trailing destination in the compact
// NavigationBar and the medium/expanded NavigationRail. Both open the same
// destructive confirmation; Confirm goes through `signOut()`, so AuthGate's
// auth listener unregisters this device's FCM token (NOTIF-02).
import 'package:flutter/material.dart';

import '../../features/auth/account_screen.dart';
import '../auth/auth_providers.dart';
import '../notifications/desktop_notice.dart';
import '../notifications/local_platform.dart';
import '../theme/app_theme.dart';

/// Destructive-confirmation copy, verbatim from UI-SPEC:87 (Copywriting
/// Contract). Sign out is the only destructive action in Phase 3.
const String kSignOutConfirmationCopy =
    "Sign out of EduConnect? This also removes this device's notifications. "
    "You'll need to sign in again.";

/// Accessible name of every sign-out affordance (Tooltip + Semantics).
const String kSignOutLabel = 'Sign out';

/// Compact < 600dp: bottom bar. Medium/expanded >= 600dp: rail.
const double kCompactBreakpoint = 600;

/// Expanded >= 840dp: the body builder may lay out multiple panes.
const double kMultiPaneBreakpoint = 840;

/// A navigation destination. The label doubles as the accessibility/tooltip
/// name so icon-only controls are never unlabelled.
class AdaptiveDestination {
  const AdaptiveDestination({
    required this.label,
    required this.icon,
    this.selectedIcon,
    this.tooltip,
    this.color,
  });

  final String label;
  final IconData icon;
  final IconData? selectedIcon;
  final String? tooltip;

  /// Optional explicit glyph color. Only the sign-out destination sets it, to
  /// the destructive token; role destinations inherit the nav theme's accent.
  final Color? color;

  String get accessibleLabel => tooltip ?? label;

  Widget _glyph(IconData data, {required bool selected}) {
    return Semantics(
      label: accessibleLabel,
      button: true,
      selected: selected,
      child: Tooltip(
        message: accessibleLabel,
        child: SizedBox(
          // 48x48dp minimum interactive region (UI-SPEC spacing exception).
          width: 48,
          height: 48,
          child: Center(child: Icon(data, size: 24, color: color)),
        ),
      ),
    );
  }

  NavigationDestination get asNavigationDestination => NavigationDestination(
    icon: _glyph(icon, selected: false),
    selectedIcon: _glyph(selectedIcon ?? icon, selected: true),
    label: label,
  );

  NavigationRailDestination get asNavigationRailDestination =>
      NavigationRailDestination(
        icon: _glyph(icon, selected: false),
        selectedIcon: _glyph(selectedIcon ?? icon, selected: true),
        label: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
      );
}

/// Builds the content area. [multiPane] is true at >= 840dp so a role may
/// arrange secondary panes there without introducing a second breakpoint.
typedef AdaptiveBodyBuilder =
    Widget Function(BuildContext context, bool multiPane);

/// A stateful shell so the selected destination survives rebuilds of the body
/// (for example after a forced claims refresh re-routes the role branch).
class AdaptiveShell extends StatefulWidget {
  const AdaptiveShell({
    super.key,
    required this.title,
    required this.destinations,
    required this.bodyBuilder,
    this.onSectionChanged,
    this.onSignOut,
  });

  final String title;
  final List<AdaptiveDestination> destinations;
  final AdaptiveBodyBuilder bodyBuilder;

  /// Optional seam that publishes the selected role-destination index. Called
  /// only for role destinations; the trailing Sign out destination opens the
  /// confirmation instead and never writes a section. The owning dashboard
  /// watches the provider, so this stays UX state and never an authority input.
  final ValueChanged<int>? onSectionChanged;

  /// Overridable logout seam for tests. Defaults to [signOut], the Firebase
  /// Auth call that drives the NOTIF-02 token-removal listener in AuthGate.
  final Future<void> Function()? onSignOut;

  @override
  State<AdaptiveShell> createState() => _AdaptiveShellState();
}

class _AdaptiveShellState extends State<AdaptiveShell> {
  int _selected = 0;

  int get _safeIndex {
    if (widget.destinations.isEmpty) return 0;
    return _selected.clamp(0, widget.destinations.length - 1);
  }

  void _select(int index) {
    // The trailing sign-out destination is outside the role range, so it can
    // never reach this callback (or the provider) - it only confirms logout.
    if (index < 0 || index >= widget.destinations.length) return;
    setState(() => _selected = index);
    widget.onSectionChanged?.call(index);
  }

  // Sign out is a trailing nav destination in BOTH window classes, in addition
  // to the always-present AppBar action. It is never "selected": tapping it
  // opens the confirmation instead of changing the current role destination.
  AdaptiveDestination get _signOutDestination => const AdaptiveDestination(
    label: kSignOutLabel,
    icon: Icons.logout,
    tooltip: kSignOutLabel,
    color: AppTheme.destructive,
  );

  List<AdaptiveDestination> get _navDestinations =>
      <AdaptiveDestination>[...widget.destinations, _signOutDestination];

  void _onDestinationSelected(int index) {
    if (index == widget.destinations.length) {
      _confirmSignOut();
      return;
    }
    _select(index);
  }

  /// Neutral account entry present on every role shell and every breakpoint.
  /// Pushes the Account screen on the root navigator so the back arrow returns
  /// to the dashboard with its selected section intact.
  Widget _appBarAccountButton() {
    return Semantics(
      label: 'Account',
      button: true,
      child: IconButton(
        key: const Key('appbar-account'),
        tooltip: 'Account',
        icon: const Icon(Icons.account_circle_outlined, color: Colors.black87),
        constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
        onPressed: () {
          Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const AccountScreen()),
          );
        },
      ),
    );
  }

  /// The AppBar action covers every breakpoint (compact bottom bar and
  /// medium/expanded rail alike), so no role dashboard can hide sign out.
  Widget _appBarSignOutButton() {
    return Semantics(
      label: kSignOutLabel,
      button: true,
      child: IconButton(
        tooltip: kSignOutLabel,
        icon: const Icon(Icons.logout, color: AppTheme.destructive),
        constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
        onPressed: _confirmSignOut,
      ),
    );
  }

  Future<void> _confirmSignOut() async {
    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext context) {
        return AlertDialog(
          title: const Text(kSignOutLabel),
          content: const Text(kSignOutConfirmationCopy),
          actions: <Widget>[
            TextButton(
              style: TextButton.styleFrom(
                foregroundColor: Colors.black87,
                minimumSize: const Size(48, 48),
              ),
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Cancel'),
            ),
            // UI-SPEC: the accent is reserved for the primary dialog action.
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: AppTheme.accent,
                foregroundColor: AppTheme.surface,
                minimumSize: const Size(48, 48),
              ),
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text(kSignOutLabel),
            ),
          ],
        );
      },
    );
    if (confirmed != true || !mounted) return;
    // Go through the shared seam: FirebaseAuth.signOut() emits the null auth
    // event that AuthGate turns into notificationService.unregister(uid).
    await (widget.onSignOut ?? signOut)();
  }

  // NOTIF-06: desktop targets show the honest only-while-open limitation in
  // every window class (medium rail and expanded multi-pane included). Mobile
  // and Web bodies stay exactly as they were — no navigation logic is touched.
  Widget _decoratedBody(Widget body) {
    if (!desktopFallbackSupported) return body;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[Flexible(child: body), const DesktopNotice()],
    );
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (BuildContext context, BoxConstraints constraints) {
        final compact = constraints.maxWidth < kCompactBreakpoint;
        final multiPane = constraints.maxWidth >= kMultiPaneBreakpoint;
        final body = _decoratedBody(widget.bodyBuilder(context, multiPane));

        return Scaffold(
          appBar: AppBar(
            title: Text(
              widget.title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            actions: <Widget>[_appBarAccountButton(), _appBarSignOutButton()],
          ),
          bottomNavigationBar: compact
              ? NavigationBarTheme(
                  data: NavigationBarThemeData(
                    indicatorColor: AppTheme.accent,
                    iconTheme: WidgetStateProperty.resolveWith<IconThemeData>((
                      states,
                    ) {
                      return IconThemeData(
                        color: states.contains(WidgetState.selected)
                            ? AppTheme.accent
                            : Colors.black87,
                      );
                    }),
                  ),
                  child: NavigationBar(
                    selectedIndex: _safeIndex,
                    onDestinationSelected: _onDestinationSelected,
                    destinations:
                        _navDestinations
                            .map((d) => d.asNavigationDestination)
                            .toList(),
                  ),
                )
              : null,
          body: compact
              ? body
              : Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    NavigationRailTheme(
                      data: NavigationRailThemeData(
                        indicatorColor: AppTheme.accent,
                        selectedIconTheme: const IconThemeData(
                          color: AppTheme.accent,
                        ),
                        unselectedIconTheme: const IconThemeData(
                          color: Colors.black87,
                        ),
                        selectedLabelTextStyle: const TextStyle(
                          color: AppTheme.accent,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                        unselectedLabelTextStyle: const TextStyle(
                          color: Colors.black87,
                          fontSize: 14,
                          fontWeight: FontWeight.w400,
                        ),
                      ),
                      child: NavigationRail(
                        selectedIndex: _safeIndex,
                        onDestinationSelected: _onDestinationSelected,
                        labelType: NavigationRailLabelType.all,
                        useIndicator: true,
                        destinations:
                            _navDestinations
                                .map((d) => d.asNavigationRailDestination)
                                .toList(),
                      ),
                    ),
                    const VerticalDivider(width: 1),
                    Expanded(child: body),
                  ],
                ),
        );
      },
    );
  }
}
