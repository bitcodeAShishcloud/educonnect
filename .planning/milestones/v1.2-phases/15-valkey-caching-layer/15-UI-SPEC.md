# Phase 15 UI-SPEC (Additive — no new visual surface)

Phase 15 adds no screens, dialogs or copy. The only client-visible change is the data source behind the teacher roster.

## Teacher roster (`RosterScreen` / `teacherClassesProvider`)

- Existing loading spinner (40 dp), empty copy (`kTeacherRosterEmptyBody`), error copy (`kTeacherRosterErrorCopy`) + `Retry`, class cards and archived reason copy stay verbatim.
- `teacherClassesProvider` fetches `GET teacher/classes` through `apiClientProvider` instead of reading Firestore directly. Response is a bare JSON array of `{class_id, batch_name, teacher_id, student_ids, archived_at}` objects. Malformed body throws `ApiException(502, INVALID_RESPONSE, message)`.
- Missing signed-in uid keeps returning `[]` without a request. Keep the defensive `teacherId == uid` render filter and `retry: (_, __) => null` with explicit Retry invalidation.
- No keys change. Existing `RosterScreen` widget tests that override `teacherClassesProvider` remain valid; provider-level tests cover the new API parse path and malformed response.
