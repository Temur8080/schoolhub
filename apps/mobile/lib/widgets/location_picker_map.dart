import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../constants/map_region.dart';
import '../services/location_service.dart';
import '../theme/app_colors.dart';
import 'fleet_map_widgets.dart';

class LocationPickerMap extends StatefulWidget {
  final double lat;
  final double lng;
  final double radiusMeters;
  final ValueChanged<LatLng> onChanged;
  final double height;

  const LocationPickerMap({
    super.key,
    required this.lat,
    required this.lng,
    required this.radiusMeters,
    required this.onChanged,
    this.height = 320,
  });

  @override
  State<LocationPickerMap> createState() => _LocationPickerMapState();
}

class _LocationPickerMapState extends State<LocationPickerMap> {
  late final MapController _controller;
  late LatLng _point;
  bool _locating = false;

  @override
  void initState() {
    super.initState();
    _controller = MapController();
    _point = _validPoint(widget.lat, widget.lng);
  }

  @override
  void didUpdateWidget(covariant LocationPickerMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.lat != widget.lat ||
        oldWidget.lng != widget.lng ||
        oldWidget.radiusMeters != widget.radiusMeters) {
      final next = _validPoint(widget.lat, widget.lng);
      if (next.latitude != _point.latitude ||
          next.longitude != _point.longitude) {
        _point = next;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) return;
          _controller.move(_point, _controller.camera.zoom);
        });
      }
    }
  }

  LatLng _validPoint(double lat, double lng) {
    if (lat == 0 && lng == 0) return MapRegion.center;
    return LatLng(lat, lng);
  }

  void _setPoint(LatLng point, {bool notify = true}) {
    setState(() => _point = point);
    if (notify) widget.onChanged(point);
  }

  Future<void> _useMyLocation() async {
    if (_locating) return;
    setState(() => _locating = true);
    try {
      final pos = await LocationService.getVerifiedPosition();
      final point = LatLng(pos.latitude, pos.longitude);
      _setPoint(point);
      _controller.move(point, 16);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.toString())),
      );
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: widget.height,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.border.withValues(alpha: 0.8)),
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: Stack(
            children: [
              FlutterMap(
                mapController: _controller,
                options: MapOptions(
                  initialCenter: _point,
                  initialZoom: 15,
                  onTap: (_, latLng) => _setPoint(latLng),
                ),
                children: [
                  ...FleetMapStyle.tileLayers(context, FleetMapType.standard),
                  CircleLayer(
                    circles: [
                      CircleMarker(
                        point: _point,
                        radius: widget.radiusMeters,
                        useRadiusInMeter: true,
                        color: const Color(0xFF2563EB).withValues(alpha: 0.15),
                        borderColor: const Color(0xFF2563EB),
                        borderStrokeWidth: 2,
                      ),
                    ],
                  ),
                  MarkerLayer(
                    markers: [
                      Marker(
                        point: _point,
                        width: 40,
                        height: 40,
                        child: const Icon(
                          Icons.location_on_rounded,
                          color: Color(0xFF2563EB),
                          size: 40,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
              Positioned(
                right: 12,
                bottom: 12,
                child: Material(
                  color: AppColors.surface,
                  elevation: 3,
                  shadowColor: Colors.black26,
                  borderRadius: BorderRadius.circular(12),
                  child: InkWell(
                    onTap: _locating ? null : _useMyLocation,
                    borderRadius: BorderRadius.circular(12),
                    child: SizedBox(
                      width: 42,
                      height: 42,
                      child: Center(
                        child: _locating
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : Icon(
                                Icons.my_location_rounded,
                                size: 22,
                                color: FleetMapStyle.mapBlue(context),
                              ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
