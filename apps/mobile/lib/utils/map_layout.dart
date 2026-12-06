import 'dart:math' as math;

import 'package:latlong2/latlong.dart';

/// Belgilar o‘lchami: ko‘cha darajasida (zoom ≥ 13) to‘liq, uzoqlashganda
/// 0.8 gacha kichrayadi. Ilgari teskari edi (yaqinlashganda 0.48 gacha).
double mapPinScale(double zoom) {
  if (zoom >= 13) return 1;
  if (zoom <= 10) return 0.8;
  return 0.8 + (zoom - 10) * (0.2 / 3);
}

double _metersPerPixel(double lat, double zoom) {
  return (40075016.686 * math.cos(lat * math.pi / 180)) / math.pow(2, zoom + 8);
}

String _cellKey(LatLng point, double zoom) {
  final mpp = _metersPerPixel(point.latitude, zoom);
  final cellM = math.max(28, mpp * 36);
  final latCell = (point.latitude * 111320 / cellM).round();
  final lngCell =
      (point.longitude * 111320 * math.cos(point.latitude * math.pi / 180) / cellM)
          .round();
  return '$latCell:$lngCell';
}

class SpiderfiedPoint<T> {
  const SpiderfiedPoint({
    required this.item,
    required this.point,
    this.clusterCount,
  });

  final T item;
  final LatLng point;
  final int? clusterCount;

  bool get isCluster => clusterCount != null && clusterCount! > 1;
}

List<SpiderfiedPoint<T>> spiderfyPoints<T>(
  List<T> items,
  LatLng Function(T item) pointOf,
  double zoom,
) {
  if (items.isEmpty) return const [];
  if (items.length == 1) {
    return [SpiderfiedPoint(item: items.first, point: pointOf(items.first))];
  }
  final groups = <String, List<T>>{};
  for (final item in items) {
    final key = _cellKey(pointOf(item), zoom);
    groups.putIfAbsent(key, () => []).add(item);
  }
  final out = <SpiderfiedPoint<T>>[];
  for (final group in groups.values) {
    if (group.length == 1) {
      out.add(SpiderfiedPoint(item: group.first, point: pointOf(group.first)));
      continue;
    }
    if (zoom < 13) {
      var lat = 0.0;
      var lng = 0.0;
      for (final item in group) {
        final p = pointOf(item);
        lat += p.latitude;
        lng += p.longitude;
      }
      out.add(
        SpiderfiedPoint(
          item: group.first,
          point: LatLng(lat / group.length, lng / group.length),
          clusterCount: group.length,
        ),
      );
      continue;
    }
    var lat0 = 0.0;
    var lng0 = 0.0;
    for (final item in group) {
      final p = pointOf(item);
      lat0 += p.latitude;
      lng0 += p.longitude;
    }
    lat0 /= group.length;
    lng0 /= group.length;
    final mpp = _metersPerPixel(lat0, zoom);
    final radiusM = math.min(42, 16 + group.length * 3) * mpp;
    final cos = math.cos(lat0 * math.pi / 180);
    for (var i = 0; i < group.length; i++) {
      final angle = (i * 2 * math.pi) / group.length - math.pi / 2;
      out.add(
        SpiderfiedPoint(
          item: group[i],
          point: LatLng(
            lat0 + (math.sin(angle) * radiusM) / 111320,
            lng0 + (math.cos(angle) * radiusM) / (111320 * (cos == 0 ? 1 : cos)),
          ),
        ),
      );
    }
  }
  return out;
}
