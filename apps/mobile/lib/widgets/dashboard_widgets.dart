import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/app_colors.dart';
import 'premium_card.dart';
import 'staff_identity_card.dart';

class DashboardHero extends StatelessWidget {
  final String greeting;
  final String name;
  final String roleLabel;
  final String dateLabel;
  final IconData? periodIcon;
  final Widget? weekStrip;

  const DashboardHero({
    super.key,
    required this.greeting,
    required this.name,
    required this.roleLabel,
    required this.dateLabel,
    this.periodIcon,
    this.weekStrip,
  });

  static ({String greeting, IconData icon, List<Color> colors}) periodTheme() {
    final h = DateTime.now().hour;
    const colors = StaffIdentityCard.heroColors;
    if (h >= 5 && h < 12) {
      return (
        greeting: 'Xayrli tong',
        icon: Icons.wb_twilight_outlined,
        colors: colors,
      );
    }
    if (h >= 12 && h < 17) {
      return (
        greeting: 'Xayrli kun',
        icon: Icons.wb_sunny_outlined,
        colors: colors,
      );
    }
    if (h >= 17 && h < 21) {
      return (
        greeting: 'Xayrli kech',
        icon: Icons.nights_stay_outlined,
        colors: colors,
      );
    }
    return (
      greeting: 'Xayrli tun',
      icon: Icons.dark_mode_outlined,
      colors: colors,
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = periodTheme();
    final icon = periodIcon ?? theme.icon;
    final now = DateTime.now();
    final time =
        '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}';

    return StaffIdentityCard(
      variant: StaffIdentityVariant.hero,
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(icon, size: 16, color: Colors.white.withValues(alpha: 0.85)),
                        const SizedBox(width: 6),
                        Text(
                          greeting.isNotEmpty ? greeting : theme.greeting,
                          style: TextStyle(
                            color: Colors.white.withValues(alpha: 0.85),
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      name,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 24,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -0.45,
                        height: 1.12,
                      ),
                    ),
                    if (roleLabel.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      HeroGlassBadge(label: roleLabel),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 10),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                    color: Colors.white.withValues(alpha: 0.14),
                  ),
                ),
                child: Column(
                  children: [
                    Text(
                      time,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -0.3,
                      ),
                    ),
                    Text(
                      dateLabel,
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.78),
                        fontSize: 10.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (weekStrip != null) ...[
            const SizedBox(height: 14),
            weekStrip!,
          ],
        ],
      ),
    );
  }
}

class DashboardKpi {
  final String label;
  final String value;
  final IconData icon;
  final Color color;
  final String? hint;

  const DashboardKpi({
    required this.label,
    required this.value,
    required this.icon,
    required this.color,
    this.hint,
  });
}

class DashboardKpiGrid extends StatelessWidget {
  final List<DashboardKpi> items;

  const DashboardKpiGrid({super.key, required this.items});

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final wide = constraints.maxWidth >= 360;
        final cross = wide ? 2 : 2;
        return GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: items.length,
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: cross,
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: wide ? 1.55 : 1.45,
          ),
          itemBuilder: (context, i) {
            final k = items[i];
            return PremiumCard(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 34,
                        height: 34,
                        decoration: BoxDecoration(
                          color: k.color.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Icon(k.icon, size: 18, color: k.color),
                      ),
                      const Spacer(),
                      if (k.hint != null)
                        Text(
                          k.hint!,
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w600,
                            color: AppColors.textLight,
                          ),
                        ),
                    ],
                  ),
                  const Spacer(),
                  Text(
                    k.value,
                    style: TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                      letterSpacing: -0.4,
                      height: 1.1,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    k.label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: AppColors.textMuted,
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }
}

class ChartPoint {
  final String label;
  final double value;
  final Color? color;

  const ChartPoint(this.label, this.value, {this.color});
}

class DashboardLineChart extends StatelessWidget {
  final String title;
  final String? subtitle;
  final List<ChartPoint> points;
  final Color color;
  final String? footerLabel;
  final String? footerValue;

  const DashboardLineChart({
    super.key,
    required this.title,
    required this.points,
    this.subtitle,
    this.color = const Color(0xFF2563EB),
    this.footerLabel,
    this.footerValue,
  });

  @override
  Widget build(BuildContext context) {
    final maxV = points.fold<double>(0, (m, p) => math.max(m, p.value));
    final total = points.fold<double>(0, (s, p) => s + p.value);

    return PremiumCard(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        color: AppColors.text,
                      ),
                    ),
                    if (subtitle != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        subtitle!,
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (points.isNotEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(
                    total.toInt().toString(),
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w800,
                      color: color,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 14),
          SizedBox(
            height: 168,
            width: double.infinity,
            child: CustomPaint(
              painter: _LineChartPainter(
                points: points,
                color: color,
                maxValue: maxV <= 0 ? 1 : maxV,
              ),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              for (final p in points)
                Expanded(
                  child: Text(
                    p.label,
                    textAlign: TextAlign.center,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w600,
                      color: AppColors.textMuted,
                    ),
                  ),
                ),
            ],
          ),
          if (footerLabel != null || footerValue != null) ...[
            const SizedBox(height: 12),
            Row(
              children: [
                if (footerLabel != null)
                  Expanded(
                    child: Text(
                      footerLabel!,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ),
                if (footerValue != null)
                  Text(
                    footerValue!,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w800,
                      color: AppColors.text,
                    ),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _LineChartPainter extends CustomPainter {
  final List<ChartPoint> points;
  final Color color;
  final double maxValue;

  _LineChartPainter({
    required this.points,
    required this.color,
    required this.maxValue,
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (points.isEmpty) return;

    final padT = 12.0;
    final padB = 8.0;
    final padX = 8.0;
    final chartH = size.height - padT - padB;
    final chartW = size.width - padX * 2;
    final step = points.length <= 1 ? 0.0 : chartW / (points.length - 1);

    Offset pt(int i) {
      final v = points[i].value;
      final x = padX + i * step;
      final y = padT + chartH - (v / maxValue).clamp(0.0, 1.0) * chartH;
      return Offset(x, y);
    }

    final grid = Paint()
      ..color = AppColors.border.withValues(alpha: 0.7)
      ..strokeWidth = 1;
    for (var i = 0; i < 4; i++) {
      final y = padT + chartH * (i / 3);
      canvas.drawLine(Offset(padX, y), Offset(size.width - padX, y), grid);
    }

    final coords = [for (var i = 0; i < points.length; i++) pt(i)];

    final areaPath = Path()..moveTo(coords.first.dx, padT + chartH);
    areaPath.lineTo(coords.first.dx, coords.first.dy);
    for (var i = 1; i < coords.length; i++) {
      final prev = coords[i - 1];
      final cur = coords[i];
      final cx = (prev.dx + cur.dx) / 2;
      areaPath.cubicTo(cx, prev.dy, cx, cur.dy, cur.dx, cur.dy);
    }
    areaPath.lineTo(coords.last.dx, padT + chartH);
    areaPath.close();

    final areaPaint = Paint()
      ..shader = LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [color.withValues(alpha: 0.28), color.withValues(alpha: 0.02)],
      ).createShader(Rect.fromLTWH(0, padT, size.width, chartH));
    canvas.drawPath(areaPath, areaPaint);

    final linePath = Path()..moveTo(coords.first.dx, coords.first.dy);
    for (var i = 1; i < coords.length; i++) {
      final prev = coords[i - 1];
      final cur = coords[i];
      final cx = (prev.dx + cur.dx) / 2;
      linePath.cubicTo(cx, prev.dy, cx, cur.dy, cur.dx, cur.dy);
    }
    canvas.drawPath(
      linePath,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.8
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round
        ..color = color,
    );

    for (var i = 0; i < coords.length; i++) {
      final c = coords[i];
      canvas.drawCircle(c, 4.5, Paint()..color = Colors.white);
      canvas.drawCircle(
        c,
        4.5,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.2
          ..color = color,
      );

      final tp = TextPainter(
        text: TextSpan(
          text: points[i].value.toInt().toString(),
          style: TextStyle(
            fontSize: 9.5,
            fontWeight: FontWeight.w700,
            color: AppColors.textLight,
          ),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      tp.paint(canvas, Offset(c.dx - tp.width / 2, c.dy - tp.height - 6));
    }
  }

  @override
  bool shouldRepaint(covariant _LineChartPainter oldDelegate) =>
      oldDelegate.points != points ||
      oldDelegate.color != color ||
      oldDelegate.maxValue != maxValue;
}

class DashboardSparkline extends StatelessWidget {
  final List<double> values;
  final Color color;
  final double height;

  const DashboardSparkline({
    super.key,
    required this.values,
    this.color = const Color(0xFF2563EB),
    this.height = 36,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height,
      width: 72,
      child: CustomPaint(
        painter: _SparkPainter(values: values, color: color),
      ),
    );
  }
}

class _SparkPainter extends CustomPainter {
  final List<double> values;
  final Color color;

  _SparkPainter({required this.values, required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    if (values.isEmpty) return;
    final maxV = values.fold<double>(0, math.max);
    final minV = values.fold<double>(values.first, math.min);
    final range = math.max(maxV - minV, 1);
    final step = values.length <= 1 ? 0.0 : size.width / (values.length - 1);

    Offset pt(int i) {
      final y =
          size.height - ((values[i] - minV) / range) * (size.height - 4) - 2;
      return Offset(i * step, y);
    }

    final coords = [for (var i = 0; i < values.length; i++) pt(i)];
    final line = Path()..moveTo(coords.first.dx, coords.first.dy);
    for (var i = 1; i < coords.length; i++) {
      line.lineTo(coords[i].dx, coords[i].dy);
    }
    final area = Path.from(line)
      ..lineTo(coords.last.dx, size.height)
      ..lineTo(coords.first.dx, size.height)
      ..close();

    canvas.drawPath(
      area,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [color.withValues(alpha: 0.3), color.withValues(alpha: 0)],
        ).createShader(Offset.zero & size),
    );
    canvas.drawPath(
      line,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..strokeCap = StrokeCap.round
        ..color = color,
    );
  }

  @override
  bool shouldRepaint(covariant _SparkPainter oldDelegate) =>
      oldDelegate.values != values || oldDelegate.color != color;
}

class DashboardStatusCard extends StatelessWidget {
  final String label;
  final String value;
  final String? hint;
  final Color color;
  final List<double> sparkValues;

  const DashboardStatusCard({
    super.key,
    required this.label,
    required this.value,
    required this.color,
    required this.sparkValues,
    this.hint,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            color.withValues(alpha: 0.18),
            color.withValues(alpha: 0.06),
          ],
        ),
        border: Border.all(color: color.withValues(alpha: 0.12)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              color: color.withValues(alpha: 0.85),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w800,
              color: color,
              letterSpacing: -0.3,
            ),
          ),
          const SizedBox(height: 8),
          DashboardSparkline(values: sparkValues, color: color, height: 28),
          if (hint != null) ...[
            const SizedBox(height: 4),
            Text(
              hint!,
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: FontWeight.w600,
                color: AppColors.textMuted,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class DashboardBarChart extends StatelessWidget {
  final String title;
  final String? subtitle;
  final List<ChartPoint> points;
  final Color color;

  const DashboardBarChart({
    super.key,
    required this.title,
    required this.points,
    this.subtitle,
    this.color = const Color(0xFF2563EB),
  });

  @override
  Widget build(BuildContext context) {
    final maxV = points.fold<double>(0, (m, p) => math.max(m, p.value));
    final safeMax = maxV <= 0 ? 1.0 : maxV;

    return PremiumCard(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w800,
              color: AppColors.text,
            ),
          ),
          if (subtitle != null) ...[
            const SizedBox(height: 2),
            Text(
              subtitle!,
              style: TextStyle(fontSize: 12, color: AppColors.textMuted),
            ),
          ],
          const SizedBox(height: 16),
          SizedBox(
            height: 148,
            child: LayoutBuilder(
              builder: (context, constraints) {
                const labelH = 22.0;
                const valueH = 18.0;
                final barMax = constraints.maxHeight - labelH - valueH - 8;
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    for (final p in points)
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 3),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.end,
                            children: [
                              SizedBox(
                                height: valueH,
                                child: Text(
                                  p.value.toInt().toString(),
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w700,
                                    color: AppColors.textLight,
                                  ),
                                ),
                              ),
                              Container(
                                height:
                                    (barMax *
                                            (p.value / safeMax).clamp(0.06, 1))
                                        .clamp(6.0, barMax),
                                width: double.infinity,
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(8),
                                  gradient: LinearGradient(
                                    begin: Alignment.bottomCenter,
                                    end: Alignment.topCenter,
                                    colors: [
                                      p.color ?? color,
                                      (p.color ?? color).withValues(
                                        alpha: 0.55,
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                              SizedBox(
                                height: labelH,
                                child: Center(
                                  child: Text(
                                    p.label,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w600,
                                      color: AppColors.textMuted,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class DonutSlice {
  final String label;
  final double value;
  final Color color;

  const DonutSlice({
    required this.label,
    required this.value,
    required this.color,
  });
}

class DashboardDonutChart extends StatelessWidget {
  final String title;
  final String centerValue;
  final String centerLabel;
  final List<DonutSlice> slices;

  const DashboardDonutChart({
    super.key,
    required this.title,
    required this.centerValue,
    required this.centerLabel,
    required this.slices,
  });

  @override
  Widget build(BuildContext context) {
    final total = slices.fold<double>(0, (s, e) => s + e.value);

    return PremiumCard(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w800,
              color: AppColors.text,
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              SizedBox(
                width: 118,
                height: 118,
                child: CustomPaint(
                  painter: _DonutPainter(slices: slices, total: total),
                  child: Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          centerValue,
                          style: TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w800,
                            color: AppColors.text,
                          ),
                        ),
                        Text(
                          centerLabel,
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w600,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  children: [
                    for (final s in slices)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Row(
                          children: [
                            Container(
                              width: 10,
                              height: 10,
                              decoration: BoxDecoration(
                                color: s.color,
                                borderRadius: BorderRadius.circular(3),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                s.label,
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: AppColors.textMuted,
                                ),
                              ),
                            ),
                            Text(
                              s.value.toInt().toString(),
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w800,
                                color: AppColors.text,
                              ),
                            ),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _DonutPainter extends CustomPainter {
  final List<DonutSlice> slices;
  final double total;

  _DonutPainter({required this.slices, required this.total});

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = math.min(size.width, size.height) / 2;
    final stroke = radius * 0.28;
    final rect = Rect.fromCircle(center: center, radius: radius - stroke / 2);
    final bg = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..color = AppColors.border.withValues(alpha: 0.55)
      ..strokeCap = StrokeCap.round;

    canvas.drawArc(rect, 0, math.pi * 2, false, bg);

    if (total <= 0) return;

    var start = -math.pi / 2;
    for (final s in slices) {
      if (s.value <= 0) continue;
      final sweep = (s.value / total) * math.pi * 2;
      final paint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..color = s.color
        ..strokeCap = StrokeCap.butt;
      canvas.drawArc(rect, start, sweep, false, paint);
      start += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant _DonutPainter oldDelegate) =>
      oldDelegate.slices != slices || oldDelegate.total != total;
}

class DashboardQuickAction {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback? onTap;

  const DashboardQuickAction({
    required this.icon,
    required this.label,
    required this.color,
    this.onTap,
  });
}

class DashboardQuickActions extends StatelessWidget {
  final List<DashboardQuickAction> actions;

  const DashboardQuickActions({super.key, required this.actions});

  @override
  Widget build(BuildContext context) {
    if (actions.isEmpty) return const SizedBox.shrink();
    return SizedBox(
      height: 92,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: actions.length,
        separatorBuilder: (_, _) => const SizedBox(width: 10),
        itemBuilder: (context, i) {
          final a = actions[i];
          return Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: a.onTap == null
                  ? null
                  : () {
                      HapticFeedback.selectionClick();
                      a.onTap!();
                    },
              borderRadius: BorderRadius.circular(18),
              child: Ink(
                width: 88,
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(
                    color: AppColors.border.withValues(alpha: 0.55),
                  ),
                  boxShadow: AppColors.cardShadow,
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: a.color.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(a.icon, color: a.color, size: 20),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      a.label,
                      textAlign: TextAlign.center,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: AppColors.text,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class DashboardStudentTile extends StatelessWidget {
  final String name;
  final String subtitle;
  final String? status;
  final Color? statusColor;
  final VoidCallback? onTap;

  const DashboardStudentTile({
    super.key,
    required this.name,
    required this.subtitle,
    this.status,
    this.statusColor,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final initial = name.isNotEmpty ? name[0].toUpperCase() : '?';
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppColors.accentSoft,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Text(
                  initial,
                  style: TextStyle(
                    fontWeight: FontWeight.w800,
                    color: AppColors.accent,
                    fontSize: 16,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 14,
                        color: AppColors.text,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              if (status != null)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: (statusColor ?? AppColors.accent).withValues(
                      alpha: 0.12,
                    ),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    status!,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: statusColor ?? AppColors.accent,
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

class DashboardSectionHeader extends StatelessWidget {
  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;

  const DashboardSectionHeader({
    super.key,
    required this.title,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10, top: 4),
      child: Row(
        children: [
          Expanded(
            child: Text(
              title,
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w800,
                color: AppColors.text,
                letterSpacing: -0.2,
              ),
            ),
          ),
          if (actionLabel != null && onAction != null)
            TextButton(
              onPressed: onAction,
              style: TextButton.styleFrom(
                foregroundColor: AppColors.accent,
                padding: const EdgeInsets.symmetric(horizontal: 8),
                minimumSize: Size.zero,
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: Text(
                actionLabel!,
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
        ],
      ),
    );
  }
}

String formatSomCompact(num value) {
  if (value >= 1000000000) {
    return '${(value / 1000000000).toStringAsFixed(1)} mlrd';
  }
  if (value >= 1000000) {
    return '${(value / 1000000).toStringAsFixed(1)} mln';
  }
  if (value >= 1000) {
    return '${(value / 1000).toStringAsFixed(value >= 10000 ? 0 : 1)} ming';
  }
  return value.toInt().toString();
}

String uzMonthShort(String yyyyMm) {
  const months = [
    'Yan',
    'Fev',
    'Mar',
    'Apr',
    'May',
    'Iyun',
    'Iyul',
    'Avg',
    'Sen',
    'Okt',
    'Noy',
    'Dek',
  ];
  final parts = yyyyMm.split('-');
  if (parts.length < 2) return yyyyMm;
  final m = int.tryParse(parts[1]) ?? 1;
  return months[(m - 1).clamp(0, 11)];
}

String uzStatusLabel(String? status) {
  switch (status) {
    case 'ACTIVE':
    case 'ENROLLED':
      return 'Faol';
    case 'GRADUATED':
      return 'Bitirgan';
    case 'DROPPED':
      return 'Chiqgan';
    case 'LEAD':
      return 'Lead';
    default:
      return status ?? '';
  }
}

Color uzStatusColor(String? status) {
  switch (status) {
    case 'ACTIVE':
    case 'ENROLLED':
      return AppColors.success;
    case 'GRADUATED':
      return AppColors.sky;
    case 'DROPPED':
      return AppColors.danger;
    case 'LEAD':
      return AppColors.warning;
    default:
      return AppColors.textMuted;
  }
}
