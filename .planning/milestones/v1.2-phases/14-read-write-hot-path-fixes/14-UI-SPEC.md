# Phase 14 UI-SPEC (Additive, UI hint)

No new dialogs or navigation. Phase 14 changes client behavior and pagination controls only.

## Draft autosave (`ExamAttemptController`)

- No new copy/keys. Preserve existing `saveStatus` values/copy (`saving`, `saved`, `failed` + `kOfflineSaveCopy`) and submit flow.
- Autosave timing: 2 s trailing debounce, 5 s max wait, single in-flight request with coalesced follow-up, unchanged payload skipped, flush before submit.

## Admin lists pagination

- Reuse the shipped Load more pattern from `audit_log_screen.dart`/`announcements_screen.dart`: `OutlinedButton`/`TextButton` labeled `Load more`; while a next page is loading show an inline 40dp `CircularProgressIndicator` (hide/disable the button); on failure keep loaded rows, show `ErrorBanner` with `kAdminLoadErrorCopy` ("We couldn't load this. Check your connection and try again.") and keep Load more enabled to retry.
- Keys: `admin-users-load-more` (UsersScreen), `admin-classes-load-more` (ClassesScreen), `admin-permissions-load-more` (PermissionsScreen).
- Existing row/card visuals, empty states and all existing keys/copy remain unchanged.
- Appends must deduplicate by stable id (`uid` for users/teachers, `classId` for classes); first page resets on create/update/delete/refresh.
