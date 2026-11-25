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
// accent is used only for the selected indicator/icon (never for body text).
// Destination *content* is supplied by the caller from the rebuilt role claim;
// this widget is UX only — server requireRole and Firestore rules authorize.
import 'package:flutter/material.dart';

import '../notifications/desktop_notice.dart';
import '../notifications/local_platform.dart';
import '../theme/app_theme.dart';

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
  });

  final String label;
  final IconData icon;
  final IconData? selectedIcon;
  final String? tooltip;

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
          child: Center(child: Icon(data, size: 24)),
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
  });

  final String title;
  final List<AdaptiveDestination> destinations;
  final AdaptiveBodyBuilder bodyBuilder;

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
    if (index < 0 || index >= widget.destinations.length) return;
    setState(() => _selected = index);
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
                    onDestinationSelected: _select,
                    destinations:
                        widget.destinations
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
                        onDestinationSelected: _select,
                        labelType: NavigationRailLabelType.all,
                        useIndicator: true,
                        destinations:
                            widget.destinations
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
