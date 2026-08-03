import 'dart:convert';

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

  String get _initial {
    final trimmed = name.trim();
    if (trimmed.isEmpty) return 'H';
    return trimmed[0].toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final hasPhoto = photoBase64 != null && photoBase64!.isNotEmpty;
    final avatar = Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: AppColors.accentSoft,
        borderRadius: BorderRadius.circular(radius),
        image: hasPhoto
            ? DecorationImage(
                image: MemoryImage(base64Decode(photoBase64!)),
                fit: BoxFit.cover,
              )
            : null,
      ),
      alignment: Alignment.center,
      child: hasPhoto
          ? null
          : Text(
              _initial,
              style: TextStyle(
                fontSize: size * 0.42,
                fontWeight: FontWeight.w800,
                color: AppColors.accent,
              ),
            ),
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
