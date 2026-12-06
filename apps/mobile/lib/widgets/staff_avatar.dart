import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../theme/app_colors.dart';

class StaffAvatar extends StatelessWidget {
  final String? photoBase64;
  final String name;
  final double size;
  final double radius;
  final VoidCallback? onTap;
  final bool showEditBadge;

  const StaffAvatar({
    super.key,
    this.photoBase64,
    required this.name,
    this.size = 56,
    this.radius = 16,
    this.onTap,
    this.showEditBadge = false,
  });

  static final Map<String, MemoryImage> _imageCache = {};

  String get _initial {
    final trimmed = name.trim();
    if (trimmed.isEmpty) return 'H';
    return trimmed[0].toUpperCase();
  }

  MemoryImage? _cachedImage() {
    final raw = photoBase64;
    if (raw == null || raw.isEmpty) return null;
    final key = '${raw.length}:${raw.hashCode}';
    final hit = _imageCache[key];
    if (hit != null) return hit;
    try {
      final bytes = base64Decode(raw);
      final img = MemoryImage(Uint8List.fromList(bytes));
      if (_imageCache.length > 40) {
        _imageCache.remove(_imageCache.keys.first);
      }
      _imageCache[key] = img;
      return img;
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final image = _cachedImage();
    final avatar = Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: AppColors.accentSoft,
        borderRadius: BorderRadius.circular(radius),
        image: image != null
            ? DecorationImage(image: image, fit: BoxFit.cover)
            : null,
      ),
      alignment: Alignment.center,
      child: image == null
          ? Text(
              _initial,
              style: TextStyle(
                fontSize: size * 0.42,
                fontWeight: FontWeight.w800,
                color: AppColors.accent,
              ),
            )
          : null,
    );

    if (onTap == null && !showEditBadge) return avatar;

    return GestureDetector(
      onTap: onTap,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          avatar,
          if (showEditBadge)
            Positioned(
              right: -2,
              bottom: -2,
              child: Container(
                width: size * 0.34,
                height: size * 0.34,
                decoration: BoxDecoration(
                  color: AppColors.accent,
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white, width: 2),
                ),
                child: Icon(
                  Icons.camera_alt_rounded,
                  size: size * 0.18,
                  color: Colors.white,
                ),
              ),
            ),
        ],
      ),
    );
  }
}
