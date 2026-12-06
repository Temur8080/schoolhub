import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart' hide Path;

/// Mashina holati: belgining rangi va “nur” shunga qarab o‘zgaradi.
enum FleetCarState { moving, idle, offline }

FleetCarState fleetCarState({required bool hasGps, double? speedKmh}) {
  if (!hasGps) return FleetCarState.offline;
  return (speedKmh ?? 0) >= 3 ? FleetCarState.moving : FleetCarState.idle;
}

/// Ikki nuqta orasidagi yo‘nalish (0° = shimol, soat strelkasi bo‘yicha).
double bearingBetween(LatLng a, LatLng b) {
  final lat1 = a.latitude * math.pi / 180;
  final lat2 = b.latitude * math.pi / 180;
  final dLng = (b.longitude - a.longitude) * math.pi / 180;
  final y = math.sin(dLng) * math.cos(lat2);
  final x =
      math.cos(lat1) * math.sin(lat2) -
      math.sin(lat1) * math.cos(lat2) * math.cos(dLng);
  return (math.atan2(y, x) * 180 / math.pi + 360) % 360;
}

/// Mashina belgisi markazi joylashuv nuqtasiga to‘g‘ri keladi.
/// O‘lcham: tepada va pastda yorliq balandligicha joy — markaz aniq o‘rtada.
class FleetCarMarker extends StatefulWidget {
  static const double width = 150;
  static const double height = 100;

  final double? heading;
  final String plate;
  final double? speedKmh;
  final FleetCarState state;
  final double scale;

  const FleetCarMarker({
    super.key,
    required this.heading,
    required this.plate,
    required this.state,
    this.speedKmh,
    this.scale = 1,
  });

  @override
  State<FleetCarMarker> createState() => _FleetCarMarkerState();
}

class _FleetCarMarkerState extends State<FleetCarMarker> {
  /// “Ochilgan” burchak (gradus) — 350° → 10° o‘tishda to‘liq aylanmasin.
  double _angle = 0;

  @override
  void initState() {
    super.initState();
    _angle = widget.heading ?? 0;
  }

  @override
  void didUpdateWidget(covariant FleetCarMarker oldWidget) {
    super.didUpdateWidget(oldWidget);
    final next = widget.heading;
    if (next == null) return;
    final delta = (((next - _angle) % 360) + 540) % 360 - 180;
    _angle += delta;
  }

  @override
  Widget build(BuildContext context) {
    final moving = widget.state == FleetCarState.moving;
    final offline = widget.state == FleetCarState.offline;
    final body = offline ? const Color(0xFF94A3B8) : const Color(0xFF16A34A);
    final shade = offline ? const Color(0xFF64748B) : const Color(0xFF15803D);
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final speed = moving && widget.speedKmh != null
        ? '${widget.speedKmh!.round()} km/soat'
        : null;

    return Transform.scale(
      scale: widget.scale,
      child: SizedBox(
        width: FleetCarMarker.width,
        height: FleetCarMarker.height,
        child: Column(
          children: [
            const SizedBox(height: 24),
            SizedBox(
              width: 52,
              height: 52,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  // Yerdagi yumshoq soya.
                  Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: RadialGradient(
                        colors: [
                          Colors.black.withValues(alpha: 0.22),
                          Colors.black.withValues(alpha: 0),
                        ],
                      ),
                    ),
                  ),
                  AnimatedRotation(
                    turns: _angle / 360,
                    duration: reduceMotion
                        ? Duration.zero
                        : const Duration(milliseconds: 900),
                    curve: Curves.easeOutCubic,
                    child: SizedBox(
                      width: 52,
                      height: 52,
                      child: CustomPaint(
                        painter: _CarTopPainter(
                          body: body,
                          shade: shade,
                          beam: moving,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Container(
              constraints: const BoxConstraints(maxWidth: FleetCarMarker.width),
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.96),
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: Colors.black.withValues(alpha: 0.12)),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.16),
                    blurRadius: 3,
                    offset: const Offset(0, 1),
                  ),
                ],
              ),
              child: Text.rich(
                TextSpan(
                  text: widget.plate,
                  children: [
                    if (speed != null)
                      TextSpan(
                        text: '  $speed',
                        style: const TextStyle(color: Color(0xFF15803D)),
                      ),
                  ],
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 11,
                  height: 1.3,
                  fontWeight: FontWeight.w700,
                  color: offline
                      ? const Color(0xFF475569)
                      : const Color(0xFF0F172A),
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Tepadan ko‘rinadigan avtomobil (old tomoni yuqorida = shimol).
class _CarTopPainter extends CustomPainter {
  final Color body;
  final Color shade;
  final bool beam;

  const _CarTopPainter({
    required this.body,
    required this.shade,
    required this.beam,
  });

  @override
  void paint(Canvas canvas, Size size) {
    // Mashina 22×38 — 52×52 maydon markazida.
    const w = 22.0, h = 38.0;
    final ox = (size.width - w) / 2;
    final oy = (size.height - h) / 2;
    final sx = w / 28, sy = h / 48; // SVG (28×48) koordinatalaridan.
    Offset p(double x, double y) => Offset(ox + x * sx, oy + y * sy);
    Rect r(double x, double y, double rw, double rh) =>
        Rect.fromLTWH(ox + x * sx, oy + y * sy, rw * sx, rh * sy);

    if (beam) {
      final beamPath = Path()
        ..moveTo(size.width / 2, oy + 2)
        ..lineTo(size.width / 2 - 15, oy - 12)
        ..lineTo(size.width / 2 + 15, oy - 12)
        ..close();
      canvas.drawPath(
        beamPath,
        Paint()
          ..shader = LinearGradient(
            begin: Alignment.bottomCenter,
            end: Alignment.topCenter,
            colors: [
              const Color(0xFF16A34A).withValues(alpha: 0.38),
              const Color(0xFF16A34A).withValues(alpha: 0),
            ],
          ).createShader(Rect.fromLTWH(0, oy - 12, size.width, 14)),
      );
    }

    final bodyRect = RRect.fromRectAndRadius(
      r(2.5, 2, 23, 44),
      Radius.circular(9 * sx),
    );
    canvas.drawShadow(Path()..addRRect(bodyRect), Colors.black, 2.5, true);
    canvas.drawRRect(bodyRect, Paint()..color = body);
    canvas.drawRRect(
      bodyRect,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..color = Colors.white,
    );

    final light = Paint()..color = const Color(0xFFFEF9C3);
    canvas.drawRRect(
      RRect.fromRectAndRadius(r(6, 3.6, 4.2, 2.2), const Radius.circular(1)),
      light,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(r(17.8, 3.6, 4.2, 2.2), const Radius.circular(1)),
      light,
    );

    final glass = Paint()
      ..color = const Color(0xFF0F172A).withValues(alpha: 0.8);
    canvas.drawPath(
      Path()
        ..moveTo(p(6.6, 14.5).dx, p(6.6, 14.5).dy)
        ..quadraticBezierTo(
          p(14, 10.5).dx,
          p(14, 10.5).dy,
          p(21.4, 14.5).dx,
          p(21.4, 14.5).dy,
        )
        ..lineTo(p(19.8, 20.5).dx, p(19.8, 20.5).dy)
        ..lineTo(p(8.2, 20.5).dx, p(8.2, 20.5).dy)
        ..close(),
      glass,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(r(8, 21.5, 12, 11), Radius.circular(2.6 * sx)),
      Paint()..color = shade,
    );
    canvas.drawPath(
      Path()
        ..moveTo(p(8.4, 35).dx, p(8.4, 35).dy)
        ..lineTo(p(19.6, 35).dx, p(19.6, 35).dy)
        ..lineTo(p(20.8, 39.6).dx, p(20.8, 39.6).dy)
        ..quadraticBezierTo(
          p(14, 42).dx,
          p(14, 42).dy,
          p(7.2, 39.6).dx,
          p(7.2, 39.6).dy,
        )
        ..close(),
      Paint()..color = const Color(0xFF0F172A).withValues(alpha: 0.7),
    );
  }

  @override
  bool shouldRepaint(covariant _CarTopPainter old) =>
      old.body != body || old.shade != shade || old.beam != beam;
}

/// Odam belgisi: oq hoshiyali avatar + pastga qaragan uch. Pin uchi aynan
/// marker markazida — joylashuv nuqtasi; ism esa uchning ostida.
class FleetPersonPin extends StatelessWidget {
  static const double width = 80;
  static const double height = 96;

  final String name;
  final Color color;
  final IconData fallbackIcon;
  final String? photoUrl;
  final double scale;
  final double opacity;

  const FleetPersonPin({
    super.key,
    required this.name,
    required this.color,
    required this.fallbackIcon,
    this.photoUrl,
    this.scale = 1,
    this.opacity = 1,
  });

  @override
  Widget build(BuildContext context) {
    final first = name.trim().split(RegExp(r'\s+')).first;
    return Opacity(
      opacity: opacity,
      child: Transform.scale(
        scale: scale,
        child: SizedBox(
          width: width,
          height: height,
          child: Column(
            children: [
              // Avatar (40) + uch (8) = 48 = balandlikning yarmi.
              Container(
                width: 40,
                height: 40,
                padding: const EdgeInsets.all(3),
                decoration: BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                  boxShadow: [
                    BoxShadow(color: color, spreadRadius: 2),
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.25),
                      blurRadius: 8,
                      offset: const Offset(0, 3),
                    ),
                  ],
                ),
                child: ClipOval(
                  child: ColoredBox(
                    color: Color.alphaBlend(
                      color.withValues(alpha: 0.14),
                      Colors.white,
                    ),
                    child: photoUrl == null || photoUrl!.isEmpty
                        ? Icon(fallbackIcon, color: color, size: 20)
                        : Image.network(
                            photoUrl!,
                            fit: BoxFit.cover,
                            width: 34,
                            height: 34,
                            errorBuilder: (_, _, _) =>
                                Icon(fallbackIcon, color: color, size: 20),
                          ),
                  ),
                ),
              ),
              CustomPaint(
                size: const Size(14, 8),
                painter: _PinTipPainter(color),
              ),
              if (first.isNotEmpty) ...[
                const SizedBox(height: 1),
                Container(
                  constraints: const BoxConstraints(maxWidth: width),
                  padding: const EdgeInsets.symmetric(horizontal: 5),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.96),
                    borderRadius: BorderRadius.circular(5),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.16),
                        blurRadius: 3,
                        offset: const Offset(0, 1),
                      ),
                    ],
                  ),
                  child: Text(
                    first,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11,
                      height: 1.35,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF0F172A),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _PinTipPainter extends CustomPainter {
  final Color color;

  const _PinTipPainter(this.color);

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawPath(
      Path()
        ..moveTo(0, 0)
        ..lineTo(size.width, 0)
        ..lineTo(size.width / 2, size.height)
        ..close(),
      Paint()..color = color,
    );
  }

  @override
  bool shouldRepaint(covariant _PinTipPainter old) => old.color != color;
}

/// Bitta mashina: nishon nuqta va belgi quruvchisi.
class GlidingCar {
  final String id;
  final LatLng target;
  final Widget child;
  final VoidCallback? onTap;
  final String? semanticsLabel;

  const GlidingCar({
    required this.id,
    required this.target,
    required this.child,
    this.onTap,
    this.semanticsLabel,
  });
}

/// Mashinalarni yangi nuqtaga sakratmasdan surib boradigan marker qatlami.
///
/// Animatsiya faqat shu qatlam ichida (Ticker) — xarita va ekranning qolgan
/// qismi har kadrda qayta qurilmaydi.
class GlidingCarLayer extends StatefulWidget {
  final List<GlidingCar> cars;

  const GlidingCarLayer({super.key, required this.cars});

  @override
  State<GlidingCarLayer> createState() => _GlidingCarLayerState();
}

class _Glide {
  LatLng from;
  LatLng to;
  Duration start;
  Duration duration;
  Duration lastUpdate;

  _Glide(this.from, this.to, this.start, this.duration, this.lastUpdate);
}

class _GlidingCarLayerState extends State<GlidingCarLayer>
    with SingleTickerProviderStateMixin {
  static const _distance = Distance();
  late final Ticker _ticker;
  final Map<String, _Glide> _glides = {};
  Duration _now = Duration.zero;
  final Stopwatch _clock = Stopwatch()..start();

  @override
  void initState() {
    super.initState();
    _ticker = createTicker((_) {
      _now = _clock.elapsed;
      final animating = _glides.values.any((g) => _now - g.start < g.duration);
      setState(() {});
      if (!animating) _ticker.stop();
    });
    _sync(initial: true);
  }

  @override
  void didUpdateWidget(covariant GlidingCarLayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    _sync();
  }

  LatLng _current(_Glide g) {
    final elapsed = (_now - g.start).inMicroseconds;
    final total = g.duration.inMicroseconds;
    if (total <= 0 || elapsed >= total) return g.to;
    final k = elapsed / total;
    return LatLng(
      g.from.latitude + (g.to.latitude - g.from.latitude) * k,
      g.from.longitude + (g.to.longitude - g.from.longitude) * k,
    );
  }

  void _sync({bool initial = false}) {
    _now = _clock.elapsed;
    final reduceMotion =
        !initial && (MediaQuery.maybeDisableAnimationsOf(context) ?? false);
    final ids = <String>{};
    var needsTick = false;
    for (final car in widget.cars) {
      ids.add(car.id);
      final g = _glides[car.id];
      if (g == null) {
        _glides[car.id] = _Glide(
          car.target,
          car.target,
          _now,
          Duration.zero,
          _now,
        );
        continue;
      }
      if (g.to == car.target) continue;
      final from = _current(g);
      final meters = _distance.as(LengthUnit.Meter, from, car.target);
      final gap = _now - g.lastUpdate;
      g.lastUpdate = _now;
      if (reduceMotion || meters < 0.5 || meters > 600) {
        g
          ..from = car.target
          ..to = car.target
          ..duration = Duration.zero;
        continue;
      }
      // Davomiylik ≈ yangilanishlar orasidagi vaqt: uzluksiz harakat.
      final ms = (gap.inMilliseconds * 0.9).clamp(400, 1600).round();
      g
        ..from = from
        ..to = car.target
        ..start = _now
        ..duration = Duration(milliseconds: ms);
      needsTick = true;
    }
    _glides.removeWhere((id, _) => !ids.contains(id));
    if (needsTick && !_ticker.isActive) _ticker.start();
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MarkerLayer(
      markers: [
        for (final car in widget.cars)
          Marker(
            point: _glides[car.id] == null
                ? car.target
                : _current(_glides[car.id]!),
            width: FleetCarMarker.width,
            height: FleetCarMarker.height,
            alignment: Alignment.center,
            child: KeyedSubtree(
              key: ValueKey(car.id),
              child: Semantics(
                button: car.onTap != null,
                label: car.semanticsLabel,
                excludeSemantics: car.semanticsLabel != null,
                child: GestureDetector(
                  behavior: HitTestBehavior.translucent,
                  onTap: car.onTap,
                  child: car.child,
                ),
              ),
            ),
          ),
      ],
    );
  }
}
