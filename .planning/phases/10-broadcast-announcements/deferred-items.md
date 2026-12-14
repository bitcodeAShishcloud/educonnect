# Deferred Items — Phase 10

Out-of-scope discoveries logged during execution (not fixed here).

| Item | File | Found during | Why deferred |
|------|------|--------------|--------------|
| Audit cursor pagination uses `startAfter(Timestamp, docId)` with a single `orderBy('created_at','desc')`; the Firestore SDK rejects that pair with `Too many cursor values specified`. The same fix as 10-02 (an explicit `FieldPath.documentId()` orderBy on cursor pages) applies. Fixed in Phase 11 (IN-01): document-id `orderBy` mirror with oversized-cursor 422; superseded, no longer deferred. | `functions/src/services/auditService.js` (`listAuditLog`) | 10-02 Task 3 emulator proof | resolved |
