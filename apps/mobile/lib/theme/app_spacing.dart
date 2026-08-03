import 'package:flutter/material.dart';


abstract final class AppSpacing {
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 20;
  static const double xxl = 28;
  static const double xxxl = 40;

  static const double page = 20;
  static const double pageBottom = 32;

  static const double radiusSm = 10;
  static const double radius = 14;
  static const double radiusLg = 18;
  static const double radiusXl = 24;

  static const EdgeInsets pageInsets = EdgeInsets.fromLTRB(
    page,
    sm,
    page,
    pageBottom,
  );
}
