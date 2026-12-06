import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../l10n/l10n.dart';
import 'staff_identity_card.dart';

class HeroWeekDay {
  final int dayOfWeek;
  final bool isWorkDay;
  final bool isToday;
  final String? timeRange;
  final String? location;

  const HeroWeekDay({
    required this.dayOfWeek,
    required this.isWorkDay,
    this.isToday = false,
    this.timeRange,
    this.location,
  });
}

class HeroWeekStrip extends StatefulWidget {
  final List<HeroWeekDay> days;
  final VoidCallback? onOpenAttendance;

  const HeroWeekStrip({super.key, required this.days, this.onOpenAttendance});

  static List<HeroWeekDay> fromSchedules(List<dynamic> weekSchedules) {
    const order = [1, 2, 3, 4, 5, 6, 0];
    final todayDow = DateTime.now().weekday == 7 ? 0 : DateTime.now().weekday;

    final byDay = <int, List<Map<String, dynamic>>>{};
    for (final raw in weekSchedules) {
      final m = Map<String, dynamic>.from(raw as Map);
      if (m['isActive'] == false) continue;
      final dow = (m['dayOfWeek'] as num?)?.toInt();
      if (dow == null) continue;
      byDay.putIfAbsent(dow, () => []).add(m);
    }

    return [
      for (final dow in order)
        HeroWeekDay(
          dayOfWeek: dow,
          isWorkDay: byDay.containsKey(dow),
          isToday: dow == todayDow,
          timeRange: _timeRange(byDay[dow]),
          location: _location(byDay[dow]),
        ),
    ];
  }

  static String? _timeRange(List<Map<String, dynamic>>? list) {
    if (list == null || list.isEmpty) return null;
    final starts = list
        .map((e) => '${e['startTime'] ?? ''}')
        .where((s) => s.isNotEmpty);
    final ends = list
        .map((e) => '${e['endTime'] ?? ''}')
        .where((s) => s.isNotEmpty);
    if (starts.isEmpty || ends.isEmpty) return null;
    final start = starts.reduce((a, b) => a.compareTo(b) <= 0 ? a : b);
    final end = ends.reduce((a, b) => a.compareTo(b) >= 0 ? a : b);
    return '$start – $end';
  }

  static String? _location(List<Map<String, dynamic>>? list) {
    if (list == null || list.isEmpty) return null;
    final name = list.first['locationName']?.toString().trim();
    if (name == null || name.isEmpty) return null;
    return name;
  }

  @override
  State<HeroWeekStrip> createState() => _HeroWeekStripState();
}

class _HeroWeekStripState extends State<HeroWeekStrip> {
  late int _selected;

  static const _mint = Color(0xFFD1FAE5);
  static const _mintText = Color(0xFF0B1220);
  static const _todayOrange = Color(0xFFF97316);

  @override
  void initState() {
    super.initState();
    HeroWeekDay? today;
    for (final d in widget.days) {
      if (d.isToday) {
        today = d;
        break;
      }
    }
    _selected =
        today?.dayOfWeek ??
        widget.days
            .firstWhere((d) => d.isWorkDay, orElse: () => widget.days.first)
            .dayOfWeek;
  }

  @override
  void didUpdateWidget(covariant HeroWeekStrip oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.days != widget.days) {
      final still = widget.days.any((d) => d.dayOfWeek == _selected);
      if (!still) {
        HeroWeekDay? today;
        for (final d in widget.days) {
          if (d.isToday) {
            today = d;
            break;
          }
        }
        _selected = today?.dayOfWeek ?? widget.days.first.dayOfWeek;
      }
    }
  }

  HeroWeekDay get _focus => widget.days.firstWhere(
    (d) => d.dayOfWeek == _selected,
    orElse: () => widget.days.first,
  );

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final focus = _focus;

    String focusTitle() {
      final name = l10n.dayFull(focus.dayOfWeek);
      if (focus.isToday) {
        return focus.isWorkDay ? l10n.todayWorkDay : l10n.todayDayOff;
      }
      return focus.isWorkDay
          ? '$name · ${l10n.workDayNamed}'
          : '$name · ${l10n.dayOffNamed}';
    }

    final subtitle =
        focus.isWorkDay &&
            (focus.timeRange != null ||
                (focus.location != null && focus.location!.isNotEmpty))
        ? [
            if (focus.timeRange != null) focus.timeRange!,
            if (focus.location != null && focus.location!.isNotEmpty)
              focus.location!,
          ].join(' · ')
        : null;

    return HeroGlassPanel(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                Icons.calendar_view_week_rounded,
                size: 15,
                color: Colors.white.withValues(alpha: 0.92),
              ),
              const SizedBox(width: 6),
              Text(
                l10n.weeklyWorkDays,
                style: TextStyle(
                  color: Colors.white.withValues(alpha: 0.92),
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              for (final d in widget.days)
                _DayChip(
                  label: l10n.dayShort(d.dayOfWeek),
                  isWorkDay: d.isWorkDay,
                  isToday: d.isToday,
                  isSelected: _selected == d.dayOfWeek,
                  mint: _mint,
                  mintText: _mintText,
                  todayOrange: _todayOrange,
                  onTap: () {
                    HapticFeedback.selectionClick();
                    setState(() => _selected = d.dayOfWeek);
                  },
                ),
            ],
          ),
          const SizedBox(height: 12),
          Material(
            color: Colors.white.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(12),
            child: InkWell(
              onTap: widget.onOpenAttendance,
              borderRadius: BorderRadius.circular(12),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                child: Row(
                  children: [
                    Icon(
                      focus.isWorkDay
                          ? Icons.schedule_rounded
                          : Icons.beach_access_rounded,
                      size: 18,
                      color: Colors.white,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            focusTitle(),
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                              height: 1.25,
                            ),
                          ),
                          if (subtitle != null) ...[
                            const SizedBox(height: 2),
                            Text(
                              subtitle,
                              style: TextStyle(
                                color: Colors.white.withValues(alpha: 0.78),
                                fontSize: 12,
                                fontWeight: FontWeight.w500,
                                height: 1.25,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    if (widget.onOpenAttendance != null)
                      Icon(
                        Icons.chevron_right_rounded,
                        size: 20,
                        color: Colors.white.withValues(alpha: 0.9),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _DayChip extends StatelessWidget {
  final String label;
  final bool isWorkDay;
  final bool isToday;
  final bool isSelected;
  final Color mint;
  final Color mintText;
  final Color todayOrange;
  final VoidCallback onTap;

  const _DayChip({
    required this.label,
    required this.isWorkDay,
    required this.isToday,
    required this.isSelected,
    required this.mint,
    required this.mintText,
    required this.todayOrange,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final Color bg;
    final Color fg;
    Border? border;

    if (isSelected) {
      bg = Colors.white;
      fg = const Color(0xFF1E40AF);
      if (isToday) {
        border = Border.all(color: todayOrange, width: 2);
      }
    } else if (isWorkDay) {
      bg = mint;
      fg = mintText;
      if (isToday) {
        border = Border.all(color: todayOrange, width: 2);
      }
    } else {
      bg = Colors.white.withValues(alpha: 0.12);
      fg = Colors.white.withValues(alpha: 0.55);
      if (isToday) {
        border = Border.all(color: todayOrange.withValues(alpha: 0.85), width: 1.5);
      }
    }

    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: SizedBox(
        width: 38,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOut,
          width: 36,
          height: 36,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: bg,
            border: border,
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: label.length > 2 ? 10 : 11.5,
              fontWeight: FontWeight.w700,
              color: fg,
              height: 1,
            ),
          ),
        ),
      ),
    );
  }
}
