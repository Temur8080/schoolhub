import 'dart:convert';

import 'package:latlong2/latlong.dart';

import 'api_client.dart';


class OsrmService {
  static final _cache = <String, List<LatLng>>{};

  static Future<List<LatLng>> fetchRoadGeometry(
    String orgId,
    List<LatLng> anchors, {
    String? cacheKey,
  }) async {
    if (anchors.length < 2) return anchors;
    if (cacheKey != null && _cache.containsKey(cacheKey)) {
      return _cache[cacheKey]!;
    }

    final points = anchors.length <= 2
        ? anchors
        : [anchors.first, anchors.last];

    final res = await ApiClient.post(
      '/organizations/$orgId/telematics/route-geometry',
      {
        'waypoints': points
            .map((p) => {'lat': p.latitude, 'lng': p.longitude})
            .toList(),
      },
    );

    if (res.statusCode != 200 && res.statusCode != 201) {
      return anchors;
    }

    final data = jsonDecode(res.body) as Map<String, dynamic>;
    final geometry = (data['geometry'] as List<dynamic>? ?? [])
        .map(
          (p) => LatLng(
            (p['lat'] as num).toDouble(),
            (p['lng'] as num).toDouble(),
          ),
        )
        .toList();

    if (geometry.length >= 2 && cacheKey != null) {
      _cache[cacheKey] = geometry;
    }
    return geometry.length >= 2 ? geometry : anchors;
  }
}
