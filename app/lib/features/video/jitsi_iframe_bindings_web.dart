// Web-only bridge to JitsiMeetExternalAPI (meet.jit.si iframe API).
//
// This file is reachable ONLY through the `dart.library.js_interop` conditional
// import in jitsi_iframe_platform.dart. It never compiles on a native target,
// so no mobile-only plugin is imported on Web and no Web-only library leaks
// into desktop tests.

import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';

import 'dart:ui_web' as ui_web;

import 'package:web/web.dart' as web;

@JS('JitsiMeetExternalAPI')
extension type _JitsiExternalApi._(JSObject _) implements JSObject {
  external factory _JitsiExternalApi(String domain, JSObject options);
  external void executeCommand(String command);
  external void dispose();
}

@JS('JSON.parse')
external JSObject _parseJson(String source);

// Flutter Web's platformViewRegistry asserts on a duplicate viewType. A meeting
// screen can rejoin (Retry/Rejoin) and mount a fresh controller with the same
// room-derived elementId, so register each factory exactly once for the app's
// lifetime instead of treating a repeat registration as a blocked browser.
final Set<String> _registeredViewTypes = <String>{};

abstract class JitsiIframeController {
  void executeCommand(String command);
  void dispose();
}

Future<JitsiIframeController> createJitsiIframeController(
  String roomName,
  String elementId,
) async {
  await _ensureExternalApiLoaded();

  if (_registeredViewTypes.add(elementId)) {
    ui_web.platformViewRegistry.registerViewFactory(elementId, (int viewId) {
      final div = web.document.createElement('div') as web.HTMLDivElement;
      div.id = elementId;
      div.style.width = '100%';
      div.style.height = '100%';
      return div;
    });
  }

  // parentNode is the registered DOM id; the room name is the server's secret
  // and is never logged. public meet.jit.si needs no key or JWT (D-03).
  final options = _parseJson(jsonEncode(<String, Object?>{
    'roomName': roomName,
    'parentNode': elementId,
    'width': '100%',
    'height': '100%',
    'configOverwrite': <String, Object?>{
      'startWithAudioMuted': true,
      'startWithVideoMuted': false,
      'recordingEnabled': false,
    },
  }));
  return _WebJitsiIframeController(_JitsiExternalApi('meet.jit.si', options));
}

Future<void> _ensureExternalApiLoaded() async {
  final doc = web.document;
  if (doc.querySelector('script[data-educonnect-jitsi-api]') != null) return;

  final script = doc.createElement('script') as web.HTMLScriptElement;
  script.src = 'https://meet.jit.si/external_api.js';
  script.setAttribute('data-educonnect-jitsi-api', 'true');
  final loaded = Completer<void>();
  script.addEventListener(
    'load',
    (web.Event event) {
      if (!loaded.isCompleted) loaded.complete();
    }.toJS,
  );
  script.addEventListener(
    'error',
    (web.Event event) {
      if (!loaded.isCompleted) {
        loaded.completeError(StateError('Jitsi external_api.js failed to load'));
      }
    }.toJS,
  );
  doc.head!.append(script);
  await loaded.future;
}

class _WebJitsiIframeController implements JitsiIframeController {
  _WebJitsiIframeController(this._api);

  final _JitsiExternalApi _api;

  @override
  void executeCommand(String command) => _api.executeCommand(command);

  @override
  void dispose() => _api.dispose();
}
