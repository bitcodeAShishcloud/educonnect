// Native-side stub for the Web-only Jitsi IFrame bridge.
//
// This file is selected by the conditional import in jitsi_iframe_platform.dart
// whenever dart:js_interop is unavailable (tests, Linux, Windows, macOS,
// Android and iOS). It keeps the facade's public controller shape identical
// across targets without importing any Web-only library.

abstract class JitsiIframeController {
  void executeCommand(String command);
  void dispose();
}

JitsiIframeController createJitsiIframeController(
  String roomName,
  String elementId,
) {
  throw UnsupportedError('The Jitsi IFrame API is Web-only.');
}
