// Admin announcement providers (ANNC-01..03). RED skeleton: the surface exists
// so the widget tests compile and fail on the planned assertions; the GREEN
// implementation follows in the same task.
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Audience selection for a broadcast.
enum AnnouncementAudience {
  user('user', 'One user'),
  classAudience('class', 'One class'),
  all('all', 'Everyone');

  const AnnouncementAudience(this.wire, this.label);

  final String wire;
  final String label;
}

/// Value-equal identity of one estimate request.
class AnnouncementEstimateKey {
  const AnnouncementEstimateKey({required this.audience, this.classId, this.uid});

  final AnnouncementAudience audience;
  final String? classId;
  final String? uid;
}

/// Server-resolved recipient estimate. Skeleton answers zero.
final announcementEstimateProvider =
    FutureProvider.family<int, AnnouncementEstimateKey>(
  (ref, key) async => 0,
  retry: (retryCount, error) => null,
);
