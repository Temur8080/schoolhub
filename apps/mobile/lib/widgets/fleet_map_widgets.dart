import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../constants/map_region.dart';
import '../services/location_service.dart';
import '../theme/app_colors.dart';

const Color kMapBlue = Color(0xFF007AFF);
const Color kMapBlueDark = Color(0xFF0A84FF);

enum FleetMapType {
  standard,
  detailed,
  satellite;

  IconData get icon => switch (this) {
    FleetMapType.standard => Icons.map_outlined,
    FleetMapType.detailed => Icons.layers_outlined,
    FleetMapType.satellite => Icons.satellite_alt_outlined,
  };

  FleetMapType get next => switch (this) {
    FleetMapType.detailed => FleetMapType.standard,
    FleetMapType.standard => FleetMapType.satellite,
    FleetMapType.satellite => FleetMapType.detailed,
  };

  String get label => switch (this) {
    FleetMapType.standard => 'Xarita',
    FleetMapType.detailed => 'Batafsil',
    FleetMapType.satellite => 'Sun\'iy yo\'ldosh',
  };
}

abstract final class FleetMapStyle {
  static const userAgent = 'uz.avtomaktab.mobile';

  static const routeCasing = Color(0xFFE8E8ED);
  static const routeMuted = Color(0xFFC7C7CC);
  static const mapTint = Color(0xFFF2F2F7);
  static const satelliteTint = Color(0xFF1C2533);

  static const darkMapBg = Color(0xFF242F3E);

  static bool isNight(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark;

  static Color mapBlue(BuildContext context) =>
      isNight(context) ? kMapBlueDark : kMapBlue;

  static List<BoxShadow> get mapShadow => [
    BoxShadow(
      color: Colors.black.withValues(alpha: 0.12),
      blurRadius: 24,
      offset: const Offset(0, 10),
    ),
  ];

  static Color background(BuildContext context, FleetMapType type) {
    if (type == FleetMapType.satellite) return satelliteTint;
    return isNight(context) ? darkMapBg : mapTint;
  }

  static Widget _nightTileBuilder(
    BuildContext context,
    Widget tileWidget,
    TileImage tile,
  ) {
    return ColorFiltered(
      colorFilter: const ColorFilter.matrix(<double>[

        1.15, 0.05, 0.08, 0, 12,
        0.04, 1.18, 0.10, 0, 16,
        0.06, 0.08, 1.32, 0, 28,
        0, 0, 0, 1, 0,
      ]),
      child: tileWidget,
    );
  }

  static List<TileLayer> tileLayers(BuildContext context, FleetMapType type) {
    final retina = RetinaMode.isHighDensity(context);
    final night = isNight(context);

    TileLayer layer({
      required String key,
      required String url,
      bool useRetina = true,
      bool enhanceNight = false,
    }) {
      return TileLayer(
        key: ValueKey(key),
        urlTemplate: url,
        userAgentPackageName: userAgent,
        retinaMode: useRetina ? retina : null,
        tileBuilder: enhanceNight ? _nightTileBuilder : null,
      );
    }

    return switch (type) {
      FleetMapType.standard =>
        night
            ? [
                layer(
                  key: 'night-base',
                  url:
                      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
                  useRetina: false,
                  enhanceNight: true,
                ),
                layer(
                  key: 'night-labels',
                  url:
                      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
                  useRetina: false,
                  enhanceNight: true,
                ),
              ]
            : [
                layer(
                  key: 'standard-light',
                  url:
                      'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
                ),
              ],
      FleetMapType.detailed =>
        night
            ? [
                layer(
                  key: 'night-base-detailed',
                  url:
                      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
                  useRetina: false,
                  enhanceNight: true,
                ),
                layer(
                  key: 'night-labels-detailed',
                  url:
                      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
                  useRetina: false,
                  enhanceNight: true,
                ),
              ]
            : [
                layer(
                  key: 'detailed-voyager',
                  url:
                      'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
                ),
              ],
      FleetMapType.satellite => [
        layer(
          key: 'satellite-base',
          url:
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          useRetina: false,
        ),
        layer(
          key: 'satellite-labels',
          url:
              'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          useRetina: false,
        ),
      ],
    };
  }

  static Color routeCasingFor(BuildContext context) {
    return isNight(context)
        ? Colors.white.withValues(alpha: 0.2)
        : routeCasing;
  }

  static Color routeMutedFor(BuildContext context) {
    return isNight(context)
        ? Colors.white.withValues(alpha: 0.35)
        : routeMuted;
  }

  static MapOptions mapOptions({
    required LatLng center,
    double zoom = MapRegion.defaultZoom,
    VoidCallback? onMapReady,
    void Function(double zoom)? onZoomChanged,
  }) {
    return MapOptions(
      initialCenter: center,
      initialZoom: zoom,
      minZoom: 9,
      maxZoom: 19,
      onMapReady: onMapReady,
      onPositionChanged: onZoomChanged == null
          ? null
          : (camera, _) => onZoomChanged(camera.zoom),
      interactionOptions: const InteractionOptions(
        flags: InteractiveFlag.all & ~InteractiveFlag.rotate,
        pinchZoomThreshold: 0.5,
        scrollWheelVelocity: 0.005,
      ),
    );
  }
}

class MapGlassPanel extends StatelessWidget {
  final Widget child;
  final BorderRadius borderRadius;
  final EdgeInsetsGeometry? padding;

  const MapGlassPanel({
    super.key,
    required this.child,
    this.borderRadius = const BorderRadius.all(Radius.circular(16)),
    this.padding,
  });

  @override
  Widget build(BuildContext context) {
    final night = FleetMapStyle.isNight(context);
    return ClipRRect(
      borderRadius: borderRadius,
      child: BackdropFilter(
        filter: ui.ImageFilter.blur(sigmaX: 22, sigmaY: 22),
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: night
                ? const Color(0xE6282C34)
                : Colors.white.withValues(alpha: 0.86),
            borderRadius: borderRadius,
            border: Border.all(
              color: night
                  ? Colors.white.withValues(alpha: 0.12)
                  : Colors.black.withValues(alpha: 0.06),
            ),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: night ? 0.35 : 0.12),
                blurRadius: 18,
                offset: const Offset(0, 6),
              ),
            ],
          ),
          child: padding == null
              ? child
              : Padding(padding: padding!, child: child),
        ),
      ),
    );
  }
}

class FleetBottomTabBar extends StatelessWidget {
  static const height = 64.0;

  final List<({String label, IconData icon})> items;
  final int selected;
  final ValueChanged<int> onChanged;
  final List<int>? badges;

  const FleetBottomTabBar({
    super.key,
    required this.items,
    required this.selected,
    required this.onChanged,
    this.badges,
  });

  @override
  Widget build(BuildContext context) {
    final night = FleetMapStyle.isNight(context);
    return MapGlassPanel(
      borderRadius: BorderRadius.circular(22),
      child: SizedBox(
        height: height,
        child: Row(
          children: [
            for (var i = 0; i < items.length; i++)
              Expanded(
                child: Semantics(
                  button: true,
                  selected: selected == i,
                  label: items[i].label,
                  child: InkWell(
                    onTap: () {
                      HapticFeedback.selectionClick();
                      onChanged(i);
                    },
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Stack(
                          clipBehavior: Clip.none,
                          children: [
                            Icon(
                              items[i].icon,
                              size: 22,
                              color: selected == i
                                  ? FleetMapStyle.mapBlue(context)
                                  : (night
                                      ? Colors.white54
                                      : AppColors.textMuted),
                            ),
                            if (badges != null &&
                                i < badges!.length &&
                                badges![i] > 0)
                              Positioned(
                                right: -8,
                                top: -4,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 5,
                                    vertical: 1,
                                  ),
                                  decoration: BoxDecoration(
                                    color: AppColors.danger,
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: Text(
                                    badges![i] > 9 ? '9+' : '${badges![i]}',
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 9,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 3),
                        Text(
                          items[i].label,
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight:
                                selected == i ? FontWeight.w700 : FontWeight.w500,
                            color: selected == i
                                ? FleetMapStyle.mapBlue(context)
                                : (night
                                    ? Colors.white54
                                    : AppColors.textMuted),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class FleetMapFrame extends StatefulWidget {
  final MapController controller;
  final List<Widget> children;
  final LatLng initialCenter;
  final double initialZoom;
  final bool fullscreen;
  final VoidCallback? onFitPressed;
  final VoidCallback? onMapReady;
  final ValueChanged<double>? onZoomChanged;
  final bool showMyLocation;
  final EdgeInsets padding;
  final FleetMapType? initialMapType;

  final double controlsBottomInset;
  final bool appleControls;

  const FleetMapFrame({
    super.key,
    required this.controller,
    required this.children,
    required this.initialCenter,
    this.initialZoom = MapRegion.defaultZoom,
    this.fullscreen = false,
    this.onFitPressed,
    this.onMapReady,
    this.onZoomChanged,
    this.showMyLocation = true,
    this.padding = EdgeInsets.zero,
    this.initialMapType,
    this.controlsBottomInset = 0,
    this.appleControls = true,
  });

  @override
  State<FleetMapFrame> createState() => _FleetMapFrameState();
}

class _FleetMapFrameState extends State<FleetMapFrame> {
  late FleetMapType _mapType;
  bool _mapReady = false;
  LatLng? _userLocation;
  bool _locating = false;

  @override
  void initState() {
    super.initState();
    _mapType = widget.initialMapType ?? FleetMapType.detailed;
    if (widget.showMyLocation) {
      WidgetsBinding.instance.addPostFrameCallback(
        (_) => _refreshMyLocation(moveCamera: false),
      );
    }
  }

  void _onMapReady() {
    _mapReady = true;
    widget.onMapReady?.call();
  }

  void _safeFit() {
    if (!_mapReady) return;
    widget.onFitPressed?.call();
  }

  void _zoomBy(double delta) {
    if (!_mapReady) return;
    HapticFeedback.selectionClick();
    final camera = widget.controller.camera;
    final nextZoom = (camera.zoom + delta).clamp(9.0, 19.0);
    widget.controller.move(camera.center, nextZoom);
  }

  Future<void> _refreshMyLocation({bool moveCamera = true}) async {
    if (_locating) return;
    setState(() => _locating = true);
    try {
      final pos = await LocationService.tryGetCurrentPosition();
      if (!mounted || pos == null) return;
      final point = LatLng(pos.latitude, pos.longitude);
      setState(() => _userLocation = point);
      if (moveCamera && _mapReady) {
        widget.controller.move(point, 16);
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(e.toString().replaceFirst('Exception: ', '')),
          behavior: SnackBarBehavior.floating,
        ),
      );
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  void _cycleMapType() {
    HapticFeedback.selectionClick();
    setState(() => _mapType = _mapType.next);
  }

  List<Widget> get _userLocationLayers {
    if (_userLocation == null) return [];
    final blue = FleetMapStyle.mapBlue(context);
    return [
      CircleLayer(
        circles: [
          CircleMarker(
            point: _userLocation!,
            radius: 22,
            useRadiusInMeter: false,
            color: blue.withValues(alpha: 0.16),
            borderColor: blue.withValues(alpha: 0.0),
            borderStrokeWidth: 0,
          ),
        ],
      ),
      MarkerLayer(
        markers: [
          Marker(
            point: _userLocation!,
            width: 56,
            height: 56,
            alignment: Alignment.center,
            child: const FleetUserLocationPin(),
          ),
        ],
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final radius = widget.fullscreen ? 0.0 : 20.0;
    final double bottomPad = widget.controlsBottomInset > 0
        ? widget.controlsBottomInset
        : (widget.fullscreen
            ? MediaQuery.of(context).padding.bottom + 16
            : 16.0);

    final map = Stack(
      children: [
        ColoredBox(
          color: FleetMapStyle.background(context, _mapType),
          child: FlutterMap(
            mapController: widget.controller,
            options: FleetMapStyle.mapOptions(
              center: widget.initialCenter,
              zoom: widget.initialZoom,
              onMapReady: _onMapReady,
              onZoomChanged: widget.onZoomChanged,
            ),
            children: [
              ...FleetMapStyle.tileLayers(context, _mapType),
              ...widget.children,
              ..._userLocationLayers,
            ],
          ),
        ),
        if (widget.appleControls)
          Positioned(
            right: 14,
            bottom: bottomPad,
            child: _AppleMapControls(
              mapType: _mapType,
              onMapType: _cycleMapType,
              onMyLocation: widget.showMyLocation
                  ? () => _refreshMyLocation()
                  : null,
              locating: _locating,
              onFit: _safeFit,
            ),
          )
        else
          Positioned(
            top: widget.fullscreen
                ? MediaQuery.of(context).padding.top + 8
                : 12,
            right: 12,
            child: _MapControlColumn(
              mapType: _mapType,
              onMapType: _cycleMapType,
              onZoomIn: () => _zoomBy(1),
              onZoomOut: () => _zoomBy(-1),
              onMyLocation: widget.showMyLocation
                  ? () => _refreshMyLocation()
                  : null,
              locating: _locating,
              onFit: _safeFit,
              dark: FleetMapStyle.isNight(context),
            ),
          ),
      ],
    );

    if (widget.fullscreen) {
      return Padding(padding: widget.padding, child: map);
    }

    return Padding(
      padding: widget.padding,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(radius),
          boxShadow: FleetMapStyle.mapShadow,
          border: Border.all(color: AppColors.border.withValues(alpha: 0.65)),
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(radius),
          child: map,
        ),
      ),
    );
  }
}

class _AppleMapControls extends StatelessWidget {
  final FleetMapType mapType;
  final VoidCallback onMapType;
  final VoidCallback? onMyLocation;
  final VoidCallback? onFit;
  final bool locating;

  const _AppleMapControls({
    required this.mapType,
    required this.onMapType,
    this.onMyLocation,
    this.onFit,
    this.locating = false,
  });

  @override
  Widget build(BuildContext context) {
    final night = FleetMapStyle.isNight(context);
    final iconColor = night ? Colors.white : Colors.black87;
    return MapGlassPanel(
      borderRadius: BorderRadius.circular(14),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          _MapControlButton(
            icon: Icons.directions_car_filled_rounded,
            tooltip: 'Xarita: ${mapType.label}',
            color: iconColor,
            onTap: onMapType,
            iconKey: ValueKey(mapType),
          ),
          if (onFit != null) ...[
            Container(
              height: 1,
              width: 28,
              color: night
                  ? Colors.white.withValues(alpha: 0.12)
                  : Colors.black.withValues(alpha: 0.08),
            ),
            _MapControlButton(
              icon: Icons.fit_screen_rounded,
              tooltip: 'Hammasini ko‘rsatish',
              color: iconColor,
              onTap: onFit!,
            ),
          ],
          if (onMyLocation != null) ...[
            Container(
              height: 1,
              width: 28,
              color: night
                  ? Colors.white.withValues(alpha: 0.12)
                  : Colors.black.withValues(alpha: 0.08),
            ),
            _MapControlButton(
              icon: locating
                  ? Icons.hourglass_top_rounded
                  : Icons.navigation_rounded,
              tooltip: 'Mening joyim',
              color: FleetMapStyle.mapBlue(context),
              onTap: onMyLocation!,
            ),
          ],
        ],
      ),
    );
  }
}

class _MapControlColumn extends StatelessWidget {
  final FleetMapType mapType;
  final VoidCallback onMapType;
  final VoidCallback onZoomIn;
  final VoidCallback onZoomOut;
  final VoidCallback? onMyLocation;
  final VoidCallback? onFit;
  final bool locating;
  final bool dark;

  const _MapControlColumn({
    required this.mapType,
    required this.onMapType,
    required this.onZoomIn,
    required this.onZoomOut,
    this.onMyLocation,
    this.onFit,
    this.locating = false,
    this.dark = false,
  });

  @override
  Widget build(BuildContext context) {
    final isDarkTheme = Theme.of(context).brightness == Brightness.dark;
    final useDark = dark || isDarkTheme;
    final bg = useDark
        ? AppColors.surface.withValues(alpha: 0.88)
        : AppColors.surface.withValues(alpha: 0.94);
    final border = useDark
        ? AppColors.border.withValues(alpha: 0.6)
        : AppColors.border.withValues(alpha: 0.8);
    final iconColor = useDark ? AppColors.textMuted : AppColors.textMuted;
    final divider = useDark
        ? AppColors.border.withValues(alpha: 0.5)
        : AppColors.border;

    return DecoratedBox(
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: border),
        boxShadow: [
          BoxShadow(
            color: AppColors.primaryDark.withValues(
              alpha: useDark ? 0.28 : 0.12,
            ),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          _MapControlButton(
            icon: mapType.icon,
            tooltip: 'Xarita turi: ${mapType.label}',
            color: useDark ? AppColors.text : AppColors.accent,
            onTap: onMapType,
            iconKey: ValueKey(mapType),
          ),
          Divider(height: 1, thickness: 1, color: divider),
          _MapControlButton(
            icon: Icons.add_rounded,
            tooltip: 'Yaqinlashtirish',
            color: iconColor,
            onTap: onZoomIn,
          ),
          Divider(height: 1, thickness: 1, color: divider),
          _MapControlButton(
            icon: Icons.remove_rounded,
            tooltip: 'Uzoqlashtirish',
            color: iconColor,
            onTap: onZoomOut,
          ),
          if (onMyLocation != null) ...[
            Divider(height: 1, thickness: 1, color: divider),
            _MapControlButton(
              icon: locating
                  ? Icons.hourglass_top_rounded
                  : Icons.my_location_rounded,
              tooltip: 'Mening joyim',
              color: AppColors.accent,
              onTap: onMyLocation!,
            ),
          ],
          if (onFit != null) ...[
            Divider(height: 1, thickness: 1, color: divider),
            _MapControlButton(
              icon: Icons.fit_screen_rounded,
              tooltip: 'Marshrutni ko\'rsatish',
              color: iconColor,
              onTap: onFit!,
            ),
          ],
        ],
      ),
    );
  }
}

class _MapControlButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;
  final Color? color;
  final Key? iconKey;
  final String? tooltip;

  const _MapControlButton({
    required this.icon,
    required this.onTap,
    this.color,
    this.iconKey,
    this.tooltip,
  });

  @override
  Widget build(BuildContext context) {
    final button = Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: SizedBox(
          width: 40,
          height: 40,
          child: AnimatedSwitcher(
            duration: const Duration(milliseconds: 180),
            child: Icon(
              icon,
              key: iconKey,
              size: 20,
              color: color ?? AppColors.textMuted,
            ),
          ),
        ),
      ),
    );
    if (tooltip == null) return button;
    return Tooltip(message: tooltip!, preferBelow: false, child: button);
  }
}

class FleetUserLocationPin extends StatelessWidget {
  const FleetUserLocationPin({super.key});

  @override
  Widget build(BuildContext context) {
    final blue = FleetMapStyle.mapBlue(context);
    return SizedBox(
      width: 56,
      height: 56,
      child: Stack(
        alignment: Alignment.center,
        children: [
          Align(
            alignment: const Alignment(0, -0.55),
            child: CustomPaint(
              size: const Size(28, 24),
              painter: _HeadingConePainter(color: blue.withValues(alpha: 0.35)),
            ),
          ),
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: blue.withValues(alpha: 0.18),
            ),
          ),
          Container(
            width: 18,
            height: 18,
            decoration: BoxDecoration(
              color: blue,
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white, width: 3),
              boxShadow: [
                BoxShadow(
                  color: blue.withValues(alpha: 0.4),
                  blurRadius: 10,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _HeadingConePainter extends CustomPainter {
  final Color color;
  _HeadingConePainter({required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    final path = ui.Path()
      ..moveTo(size.width / 2, 0)
      ..lineTo(size.width, size.height)
      ..lineTo(0, size.height)
      ..close();
    canvas.drawPath(path, Paint()..color = color);
  }

  @override
  bool shouldRepaint(covariant _HeadingConePainter oldDelegate) =>
      oldDelegate.color != color;
}

class FleetRouteEndpointPin extends StatelessWidget {
  final String label;
  final bool filled;

  const FleetRouteEndpointPin({
    super.key,
    required this.label,
    required this.filled,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 32,
      height: 32,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: filled ? AppColors.accent : AppColors.surface,
        shape: BoxShape.circle,
        border: Border.all(color: AppColors.accent, width: filled ? 0 : 2.5),
        boxShadow: [
          BoxShadow(
            color: AppColors.accent.withValues(alpha: 0.28),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Text(
        label,
        style: TextStyle(
          color: filled ? Colors.white : AppColors.accent,
          fontWeight: FontWeight.w800,
          fontSize: 12,
        ),
      ),
    );
  }
}

class FleetVehiclePin extends StatelessWidget {
  final bool hasGps;
  final bool onRoute;
  final double scale;

  const FleetVehiclePin({
    super.key,
    required this.hasGps,
    required this.onRoute,
    this.scale = 1,
  });

  Color get _statusColor {
    if (!hasGps) {
      return AppColors.textLight;
    }
    return onRoute ? AppColors.success : AppColors.danger;
  }

  @override
  Widget build(BuildContext context) {
    return Transform.scale(
      scale: scale,
      child: Stack(
        alignment: Alignment.center,
        children: [
          if (hasGps)
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: _statusColor.withValues(alpha: 0.16),
              ),
            ),
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: AppColors.surface,
              shape: BoxShape.circle,
              border: Border.all(color: _statusColor, width: 2.5),
              boxShadow: [
                BoxShadow(
                  color: _statusColor.withValues(alpha: 0.22),
                  blurRadius: 10,
                  offset: const Offset(0, 4),
                ),
              ],
            ),
            child: Icon(Icons.navigation_rounded, color: _statusColor, size: 18),
          ),
        ],
      ),
    );
  }
}

class FleetStaffPin extends StatelessWidget {
  final String name;
  final String role;
  final bool approximate;
  final String? photoUrl;
  final double scale;

  const FleetStaffPin({
    super.key,
    required this.name,
    required this.role,
    this.approximate = false,
    this.photoUrl,
    this.scale = 1,
  });

  @override
  Widget build(BuildContext context) {
    final short = name.trim();
    final label = short.length > 8 ? '${short.substring(0, 7)}…' : short;
    return Opacity(
      opacity: approximate ? 0.7 : 1,
      child: Transform.scale(
        scale: scale,
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              _MapFacePin(
                photoUrl: photoUrl,
                color: AppColors.accent,
                fallback: Icon(
                  Icons.person_rounded,
                  color: AppColors.accent,
                  size: 18,
                ),
              ),
              if (label.isNotEmpty) ...[
                const SizedBox(height: 2),
                SizedBox(
                  width: 56,
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      color: AppColors.accent,
                      fontSize: 8,
                      fontWeight: FontWeight.w800,
                      height: 1.1,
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

class FleetStudentPin extends StatelessWidget {
  final String name;
  final String? photoUrl;
  final double scale;

  const FleetStudentPin({
    super.key,
    required this.name,
    this.photoUrl,
    this.scale = 1,
  });

  @override
  Widget build(BuildContext context) {
    final short = name.trim();
    final label = short.length > 8 ? '${short.substring(0, 7)}…' : short;
    return Transform.scale(
      scale: scale,
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _MapFacePin(
              photoUrl: photoUrl,
              color: AppColors.sky,
              fallback: Icon(
                Icons.school_rounded,
                color: AppColors.sky,
                size: 16,
              ),
            ),
            if (label.isNotEmpty) ...[
              const SizedBox(height: 2),
              SizedBox(
                width: 56,
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: AppColors.sky,
                    fontSize: 8,
                    fontWeight: FontWeight.w800,
                    height: 1.1,
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _MapFacePin extends StatelessWidget {
  final String? photoUrl;
  final Color color;
  final Widget fallback;

  const _MapFacePin({
    required this.photoUrl,
    required this.color,
    required this.fallback,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 34,
      height: 34,
      decoration: BoxDecoration(
        color: AppColors.surface,
        shape: BoxShape.circle,
        border: Border.all(color: color, width: 2.5),
        boxShadow: [
          BoxShadow(
            color: color.withValues(alpha: 0.22),
            blurRadius: 8,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: photoUrl == null || photoUrl!.isEmpty
          ? fallback
          : Image.network(
              photoUrl!,
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => fallback,
            ),
    );
  }
}

class FleetFuelPin extends StatelessWidget {
  final String name;

  const FleetFuelPin({super.key, required this.name});

  @override
  Widget build(BuildContext context) {
    return FittedBox(
      fit: BoxFit.scaleDown,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: AppColors.surface,
              shape: BoxShape.circle,
              border: Border.all(color: AppColors.warning, width: 2.5),
              boxShadow: [
                BoxShadow(
                  color: AppColors.warning.withValues(alpha: 0.35),
                  blurRadius: 10,
                  offset: const Offset(0, 4),
                ),
              ],
            ),
            child: Icon(
              Icons.local_gas_station_rounded,
              color: AppColors.warning,
              size: 18,
            ),
          ),
        if (name.isNotEmpty) ...[
          const SizedBox(height: 3),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
            decoration: BoxDecoration(
              color: AppColors.warning,
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              name,
              style: TextStyle(
                color: AppColors.onColor(AppColors.warning),
                fontSize: 9,
                fontWeight: FontWeight.w700,
              ),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ],
      ),
    );
  }
}

List<Polyline> fleetRoutePolylines({
  required List<LatLng> road,
  Map<String, dynamic>? progress,
  Color? lineColor,
  Color? casingColor,
  Color? mutedColor,
}) {
  final routeColor = lineColor ?? kMapBlue;
  final casing = casingColor ?? AppColors.border;
  final muted = mutedColor ?? AppColors.textLight.withValues(alpha: 0.55);
  final polylines = <Polyline>[
    Polyline(
      points: road,
      color: casing,
      strokeWidth: 5,
      borderStrokeWidth: 0,
    ),
    Polyline(points: road, color: muted, strokeWidth: 3, borderStrokeWidth: 0),
    Polyline(
      points: road,
      color: routeColor.withValues(alpha: 0.3),
      strokeWidth: 4,
      borderStrokeWidth: 0,
    ),
    Polyline(
      points: road,
      color: routeColor,
      strokeWidth: 2.2,
      borderStrokeWidth: 0,
    ),
  ];

  final pct = progress?['progressPct'] as num? ?? 0;
  if (progress != null && pct > 0) {
    final end = (road.length * (pct / 100)).ceil().clamp(2, road.length);
    polylines.add(
      Polyline(
        points: road.sublist(0, end),
        color: AppColors.success,
        strokeWidth: 2.6,
        borderStrokeWidth: 0,
      ),
    );
  }

  return polylines;
}
