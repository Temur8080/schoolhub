import 'dart:convert';
import 'package:flutter/material.dart';
import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../widgets/premium_scaffold.dart';
import '../widgets/premium_card.dart';
import '../widgets/empty_state.dart';

class LessonBookingScreen extends StatefulWidget {
  const LessonBookingScreen({super.key});

  @override
  State<LessonBookingScreen> createState() => _LessonBookingScreenState();
}

class _LessonBookingScreenState extends State<LessonBookingScreen> {
  Map<String, dynamic>? _user;
  List<dynamic> _slots = [];
  List<dynamic> _bookings = [];
  List<dynamic> _instructors = [];
  List<dynamic> _vehicles = [];
  String? _instructorId;
  String? _vehicleId;
  DateTime _selectedDate = DateTime.now().add(const Duration(days: 1));
  bool _loadingPage = true;
  bool _loadingSlots = false;
  bool _submitting = false;
  int _slotRequest = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      _user = await ApiClient.getUser();
      final studentId = _user?['studentId'];
      final orgId = _user?['organizationId'];
      final responses = await Future.wait([
        if (studentId != null) ApiClient.get('/students/$studentId/bookings'),
        if (orgId != null) ApiClient.get('/app/instructors'),
        if (orgId != null) ApiClient.get('/app/vehicles'),
      ]);
      var index = 0;
      List<dynamic> bookings = [];
      List<dynamic> instructors = [];
      List<dynamic> vehicles = [];
      if (studentId != null) {
        final response = responses[index++];
        if (response.statusCode == 200) {
          bookings = jsonDecode(response.body) as List<dynamic>;
        }
      }
      if (orgId != null) {
        final instructorResponse = responses[index++];
        final vehicleResponse = responses[index];
        if (instructorResponse.statusCode == 200) {
          instructors = jsonDecode(instructorResponse.body) as List<dynamic>;
        }
        if (vehicleResponse.statusCode == 200) {
          vehicles = jsonDecode(vehicleResponse.body) as List<dynamic>;
        }
      }
      if (!mounted) return;
      setState(() {
        _bookings = bookings;
        _instructors = instructors;
        _vehicles = vehicles;
        _instructorId ??= instructors.isNotEmpty
            ? instructors.first['id'] as String?
            : null;
        _vehicleId = _availableVehicles.isNotEmpty
            ? _availableVehicles.first['id'] as String?
            : null;
        _loadingPage = false;
      });
      if (orgId != null) await _loadSlots(orgId);
    } catch (_) {
      if (mounted) setState(() => _loadingPage = false);
    }
  }

  List<dynamic> get _availableVehicles => _vehicles.where((vehicle) {
    final assigned = vehicle['assignedInstructorId'];
    return assigned == null || assigned == _instructorId;
  }).toList();

  Future<void> _loadSlots(String orgId) async {
    if (_instructorId == null) return;
    final request = ++_slotRequest;
    setState(() {
      _loadingSlots = true;
      _slots = [];
    });
    final date = _selectedDate.toIso8601String().split('T')[0];
    final vehicleQ = _vehicleId != null ? '&vehicleId=$_vehicleId' : '';
    final res = await ApiClient.get(
      '/organizations/$orgId/bookings/slots?instructorId=$_instructorId&date=$date$vehicleQ',
    );
    if (!mounted || request != _slotRequest) return;
    if (res.statusCode == 200) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      setState(() {
        _slots = data['slots'] as List<dynamic>? ?? [];
        _loadingSlots = false;
      });
    } else {
      setState(() => _loadingSlots = false);
    }
  }

  Future<void> _showVehicleOccupancy(Map<String, dynamic> vehicle) async {
    final orgId = _user?['organizationId'];
    if (orgId == null) return;
    final date = _selectedDate.toIso8601String().split('T')[0];
    final plate = '${vehicle['plateNumber'] ?? ''}';
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => FutureBuilder<Map<String, dynamic>?>(
        future: () async {
          final res = await ApiClient.get(
            '/organizations/$orgId/bookings/vehicle-day?vehicleId=${vehicle['id']}&date=$date',
          );
          if (res.statusCode != 200) return null;
          return jsonDecode(res.body) as Map<String, dynamic>;
        }(),
        builder: (ctx, snap) {
          final l10n = ctx.l10n;
          final capacity = (vehicle['studentCapacity'] as num?)?.toInt() ?? 3;
          if (snap.connectionState != ConnectionState.done) {
            return const Padding(
              padding: EdgeInsets.all(40),
              child: Center(child: CircularProgressIndicator()),
            );
          }
          final data = snap.data;
          final sessions = (data?['sessions'] as List<dynamic>? ?? [])
              .cast<Map<String, dynamic>>();
          return SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(
                        color: AppColors.border,
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    plate.isEmpty ? l10n.bookingVehicleDefault : plate,
                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                  ),
                  Text(
                    l10n.bookingCapacityDay(
                      capacity,
                      l10n.formatBookingDate(_selectedDate),
                    ),
                    style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                  ),
                  const SizedBox(height: 16),
                  if (sessions.isEmpty)
                    Text(
                      l10n.bookingNoBookingsDay(capacity),
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    )
                  else
                    ...sessions.map((s) {
                      final start = DateTime.tryParse('${s['startAt']}');
                      final end = DateTime.tryParse('${s['endAt']}');
                      final free = (s['freeSeats'] as num?)?.toInt() ?? 0;
                      final cap = (s['capacity'] as num?)?.toInt() ?? capacity;
                      final label = '${s['studentsLabel'] ?? ''}';
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: AppColors.bg,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: AppColors.border),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                start != null && end != null
                                    ? '${_time(start)}–${_time(end)}'
                                    : l10n.bookingTime,
                                style: const TextStyle(fontWeight: FontWeight.w800),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                label.isEmpty ? l10n.bookingNoStudents : label,
                                style: const TextStyle(height: 1.35),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                free > 0
                                    ? l10n.bookingFreeSeats(free, cap)
                                    : l10n.bookingFullCap(cap),
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  color: free > 0 ? AppColors.success : AppColors.danger,
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    }),
                  const SizedBox(height: 8),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: () {
                        Navigator.pop(ctx);
                        setState(() => _vehicleId = vehicle['id'] as String?);
                        final oid = _user?['organizationId'];
                        if (oid != null) _loadSlots(oid);
                      },
                      child: Text(l10n.bookingSelectThisVehicle),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Future<void> _bookSlot(Map<String, dynamic> slot) async {
    final l10n = context.l10n;
    final orgId = _user?['organizationId'];
    final studentId = _user?['studentId'];
    final branchId = _user?['branchId'];
    if (orgId == null || studentId == null || _instructorId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.bookingIncompleteData)),
      );
      return;
    }
    if (_vehicleId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.bookingSelectVehicleSnack)),
      );
      return;
    }

    setState(() => _submitting = true);
    final messenger = ScaffoldMessenger.of(context);
    final res = await ApiClient.post('/organizations/$orgId/bookings', {
      'studentId': studentId,
      'instructorId': _instructorId,
      'branchId': branchId,
      if (_vehicleId != null) 'vehicleId': _vehicleId,
      'startAt': slot['startAt'],
      'endAt': slot['endAt'],
    });
    if (!mounted) return;
    setState(() => _submitting = false);

    if (res.statusCode == 200 || res.statusCode == 201) {
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.bookingSuccess)),
      );
      await _load();
    } else {
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.bookingError(res.body))),
      );
    }
  }

  String _two(int value) => value.toString().padLeft(2, '0');

  String _time(DateTime value) {
    final local = value.toLocal();
    return '${_two(local.hour)}:${_two(local.minute)}';
  }

  Future<void> _confirmBooking(Map<String, dynamic> slot) async {
    final l10n = context.l10n;
    final instructor = _instructors.cast<Map<String, dynamic>?>().firstWhere(
      (item) => item?['id'] == _instructorId,
      orElse: () => null,
    );
    final start = DateTime.parse(slot['startAt'] as String);
    final end = DateTime.parse(slot['endAt'] as String);
    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: AppColors.border,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Text(
                l10n.bookingConfirmTitle,
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 16),
              Text(
                '${instructor?['firstName'] ?? ''} ${instructor?['lastName'] ?? ''}',
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                '${l10n.formatBookingDate(start)}  •  ${_time(start)}–${_time(end)}',
                style: TextStyle(color: AppColors.textMuted),
              ),
              if (_vehicleId != null) ...[
                const SizedBox(height: 8),
                Builder(
                  builder: (context) {
                    final vehicle = _availableVehicles.cast<Map<String, dynamic>?>().firstWhere(
                      (item) => item?['id'] == _vehicleId,
                      orElse: () => null,
                    );
                    final plate = vehicle?['plateNumber'] ?? '';
                    final students = (slot['students'] as List<dynamic>? ?? [])
                        .cast<Map<String, dynamic>>();
                    final names = students
                        .map((st) => '${st['firstName'] ?? ''} ${st['lastName'] ?? ''}'.trim())
                        .where((n) => n.isNotEmpty)
                        .join(', ');
                    final free = (slot['freeSeats'] as num?)?.toInt();
                    return Text(
                      [
                        if ('$plate'.isNotEmpty) l10n.bookingVehicleLabel(plate),
                        if (names.isNotEmpty) l10n.bookingOccupied(names),
                        if (free != null) l10n.bookingFreeSeat(free),
                      ].join('\n'),
                      style: TextStyle(color: AppColors.textMuted, height: 1.4),
                    );
                  },
                ),
              ],
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: () => Navigator.pop(context, true),
                  icon: const Icon(Icons.check_circle_outline_rounded),
                  label: Text(l10n.bookingConfirm),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (confirmed == true && mounted) await _bookSlot(slot);
  }

  Future<void> _rateBooking(Map<String, dynamic> booking) async {
    final l10n = context.l10n;
    var rating = 0;
    final controller = TextEditingController();
    final submitted = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (context) => StatefulBuilder(
        builder: (context, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(
            24,
            20,
            24,
            24 + MediaQuery.viewInsetsOf(context).bottom,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                l10n.bookingRateTitle,
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 8),
              Text(
                l10n.bookingRateHint,
                textAlign: TextAlign.center,
                style: TextStyle(color: AppColors.textMuted),
              ),
              const SizedBox(height: 16),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(
                  5,
                  (index) => IconButton(
                    onPressed: () => setModalState(() => rating = index + 1),
                    iconSize: 38,
                    icon: Icon(
                      index < rating
                          ? Icons.star_rounded
                          : Icons.star_outline_rounded,
                      color: index < rating
                          ? AppColors.warning
                          : AppColors.textLight,
                    ),
                  ),
                ),
              ),
              TextField(
                controller: controller,
                maxLength: 500,
                maxLines: 3,
                decoration: InputDecoration(
                  labelText: l10n.lessonCommentHint,
                  hintText: l10n.bookingCommentHint,
                ),
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: rating == 0
                      ? null
                      : () => Navigator.pop(context, true),
                  child: Text(l10n.bookingSubmitRating),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (submitted != true || !mounted) {
      controller.dispose();
      return;
    }
    final messenger = ScaffoldMessenger.of(context);
    final response = await ApiClient.post('/bookings/${booking['id']}/review', {
      'rating': rating,
      if (controller.text.trim().isNotEmpty) 'comment': controller.text.trim(),
    });
    controller.dispose();
    if (!mounted) return;
    if (response.statusCode == 200 || response.statusCode == 201) {
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.bookingRatingAccepted)),
      );
      await _load();
    } else {
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.bookingRatingFailed(response.body))),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final content = _loadingPage
        ? const Center(child: CircularProgressIndicator())
        : ListView(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
            children: [
              if (_instructors.isNotEmpty)
                PremiumCard(
                  child: DropdownButtonFormField<String>(
                    initialValue: _instructorId,
                    decoration: InputDecoration(
                      labelText: l10n.bookingInstructor,
                      border: InputBorder.none,
                    ),
                    items: _instructors
                        .map(
                          (i) => DropdownMenuItem(
                            value: i['id'] as String,
                            child: Text('${i['firstName']} ${i['lastName']}'),
                          ),
                        )
                        .toList(),
                    onChanged: (v) {
                      setState(() {
                        _instructorId = v;
                        _vehicleId = _availableVehicles.isNotEmpty
                            ? _availableVehicles.first['id'] as String?
                            : null;
                      });
                      final orgId = _user?['organizationId'];
                      if (orgId != null) _loadSlots(orgId);
                    },
                  ),
                ),
              if (_instructorId != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8, left: 8),
                  child: Builder(
                    builder: (context) {
                      final instructor = _instructors.firstWhere(
                        (item) => item['id'] == _instructorId,
                      );
                      final rating =
                          (instructor['rating'] as num?)?.toDouble() ?? 0;
                      final count = instructor['reviewCount'] ?? 0;
                      return Row(
                        children: [
                          Icon(
                            rating > 0
                                ? Icons.star_rounded
                                : Icons.star_outline_rounded,
                            size: 18,
                            color: AppColors.warning,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            rating > 0
                                ? l10n.bookingRatingCount(
                                    rating.toStringAsFixed(1),
                                    (count as num).toInt(),
                                  )
                                : l10n.bookingNotRated,
                            style: TextStyle(
                              color: AppColors.textMuted,
                              fontSize: 13,
                            ),
                          ),
                        ],
                      );
                    },
                  ),
                ),
              const SizedBox(height: 12),
              SectionTitle(title: l10n.bookingSelectVehicle),
              const SizedBox(height: 8),
              if (_availableVehicles.isEmpty)
                PremiumCard(
                  child: EmptyState(
                    icon: Icons.directions_car_outlined,
                    title: l10n.bookingNoVehicle,
                    subtitle: l10n.bookingNoVehicleHint,
                  ),
                )
              else
                ..._availableVehicles.map((raw) {
                  final vehicle = raw as Map<String, dynamic>;
                  final id = vehicle['id'] as String?;
                  final selected = id == _vehicleId;
                  final capacity = (vehicle['studentCapacity'] as num?)?.toInt() ?? 3;
                  final plate = '${vehicle['plateNumber'] ?? l10n.bookingNoPlate}';
                  final model = [
                    if (vehicle['brand'] != null) '${vehicle['brand']}',
                    if (vehicle['model'] != null) '${vehicle['model']}',
                  ].join(' ');
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Material(
                      color: selected ? AppColors.primarySoft : AppColors.surface,
                      borderRadius: BorderRadius.circular(16),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(16),
                        onTap: () => _showVehicleOccupancy(vehicle),
                        onLongPress: () {
                          setState(() => _vehicleId = id);
                          final orgId = _user?['organizationId'];
                          if (orgId != null) _loadSlots(orgId);
                        },
                        child: Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(
                              color: selected ? AppColors.primary : AppColors.border,
                              width: selected ? 2 : 1,
                            ),
                          ),
                          child: Row(
                            children: [
                              Icon(
                                Icons.directions_car_filled_rounded,
                                color: selected ? AppColors.primary : AppColors.textMuted,
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(plate, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                                    if (model.isNotEmpty)
                                      Text(model, style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
                                    Text(
                                      l10n.bookingCapacityHint(capacity),
                                      style: TextStyle(fontSize: 11, color: AppColors.textMuted),
                                    ),
                                  ],
                                ),
                              ),
                              IconButton(
                                tooltip: l10n.bookingWhoBooked,
                                onPressed: () => _showVehicleOccupancy(vehicle),
                                icon: Icon(Icons.groups_outlined, color: AppColors.primary),
                              ),
                              if (selected)
                                Icon(Icons.check_circle_rounded, color: AppColors.primary),
                            ],
                          ),
                        ),
                      ),
                    ),
                  );
                }),
              if (_availableVehicles.isNotEmpty) const SizedBox(height: 12),
              PremiumCard(
                padding: EdgeInsets.zero,
                child: CalendarDatePicker(
                  initialDate: _selectedDate,
                  firstDate: DateTime.now(),
                  lastDate: DateTime.now().add(const Duration(days: 30)),
                  onDateChanged: (picked) {
                    setState(() => _selectedDate = picked);
                    final orgId = _user?['organizationId'];
                    if (orgId != null) _loadSlots(orgId);
                  },
                ),
              ),
              const SizedBox(height: 20),
              SectionTitle(title: l10n.bookingFreeSlots),
              const SizedBox(height: 8),
              if (_vehicleId == null)
                PremiumCard(
                  child: EmptyState(
                    icon: Icons.touch_app_outlined,
                    title: l10n.bookingSelectVehicleFirst,
                    subtitle: l10n.bookingSelectVehicleFirstHint,
                  ),
                )
              else if (_loadingSlots)
                const Padding(
                  padding: EdgeInsets.all(24),
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (_slots.where((s) => s['available'] == true).isEmpty)
                PremiumCard(
                  child: EmptyState(
                    icon: Icons.event_busy_outlined,
                    title: l10n.bookingNoFreeSlots,
                  ),
                )
              else
                ..._slots.where((s) => s['available'] == true).map((s) {
                  final start = DateTime.parse(s['startAt'] as String);
                  final end = DateTime.parse(s['endAt'] as String);
                  final occupancy = (s['occupancy'] as num?)?.toInt() ?? 0;
                  final capacity = (s['capacity'] as num?)?.toInt() ?? 1;
                  final free = (s['freeSeats'] as num?)?.toInt() ?? (capacity - occupancy);
                  final students = (s['students'] as List<dynamic>? ?? [])
                      .cast<Map<String, dynamic>>();
                  final names = students
                      .map((st) => '${st['firstName'] ?? ''} ${st['lastName'] ?? ''}'.trim())
                      .where((n) => n.isNotEmpty)
                      .join(', ');
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: PremiumCard(
                      child: Row(
                        children: [
                          Container(
                            width: 48,
                            height: 48,
                            decoration: BoxDecoration(
                              color: AppColors.successSoft,
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Icon(
                              Icons.schedule_rounded,
                              color: AppColors.success,
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${_time(start)} — ${_time(end)}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                    fontSize: 15,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  free > 0
                                      ? (names.isEmpty
                                          ? l10n.bookingFreeSeats(free, capacity)
                                          : '$names · ${l10n.bookingFreeSeat(free)}')
                                      : l10n.bookingFull,
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: AppColors.textMuted,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          ElevatedButton(
                            onPressed: _submitting
                                ? null
                                : () => _confirmBooking(
                                    s as Map<String, dynamic>,
                                  ),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppColors.accent,
                              foregroundColor: AppColors.onColor(
                                AppColors.accent,
                              ),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 16,
                                vertical: 10,
                              ),
                            ),
                            child: Text(l10n.bookingBook),
                          ),
                        ],
                      ),
                    ),
                  );
                }),
              const SizedBox(height: 24),
              SectionTitle(title: l10n.bookingMyBookings),
              const SizedBox(height: 8),
              if (_bookings.isEmpty)
                PremiumCard(
                  child: EmptyState(
                    icon: Icons.event_note_outlined,
                    title: l10n.bookingNoBookings,
                  ),
                )
              else
                ..._bookings.map((b) {
                  final booking = b as Map<String, dynamic>;
                  final start = DateTime.tryParse('${booking['startAt']}');
                  final end = DateTime.tryParse('${booking['endAt']}');
                  final status = '${booking['status'] ?? ''}';
                  final review = booking['review'];
                  final canReview =
                      end != null &&
                      end.isBefore(DateTime.now()) &&
                      status != 'CANCELLED' &&
                      review == null;
                  final statusColor = switch (status) {
                    'COMPLETED' => AppColors.success,
                    'CANCELLED' => AppColors.danger,
                    _ => AppColors.primary,
                  };
                  final statusBg = switch (status) {
                    'COMPLETED' => AppColors.successSoft,
                    'CANCELLED' => AppColors.dangerSoft,
                    _ => AppColors.primarySoft,
                  };
                  final statusLabel = l10n.bookingStatusLabel(status);
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: PremiumCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${booking['instructor']?['firstName'] ?? ''} '
                                  '${booking['instructor']?['lastName'] ?? ''}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                              StatusChip(
                                label: statusLabel,
                                color: statusColor,
                                bg: statusBg,
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(
                            start == null
                                ? l10n.bookingNoDate
                                : '${l10n.formatBookingDate(start)} • ${_time(start)}'
                                      '${end == null ? '' : '–${_time(end)}'}',
                            style: TextStyle(
                              color: AppColors.textMuted,
                              fontSize: 13,
                            ),
                          ),
                          if (booking['vehicle']?['plateNumber'] != null)
                            Padding(
                              padding: const EdgeInsets.only(top: 4),
                              child: Text(
                                l10n.bookingVehicle(
                                  '${booking['vehicle']['plateNumber']}',
                                ),
                                style: TextStyle(
                                  color: AppColors.textMuted,
                                  fontSize: 13,
                                ),
                              ),
                            ),
                          if (booking['schedule']?['qrCode'] != null &&
                              status != 'COMPLETED' &&
                              status != 'CANCELLED')
                            Padding(
                              padding: const EdgeInsets.only(top: 6),
                              child: Text(
                                'QR: ${booking['schedule']['qrCode']}',
                                style: TextStyle(
                                  fontSize: 12,
                                  color: AppColors.textMuted,
                                  fontFamily: 'monospace',
                                ),
                              ),
                            ),
                          if (review != null)
                            Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: Row(
                                children: [
                                  ...List.generate(
                                    5,
                                    (index) => Icon(
                                      index < (review['rating'] as num).toInt()
                                          ? Icons.star_rounded
                                          : Icons.star_outline_rounded,
                                      size: 18,
                                      color: AppColors.warning,
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  Text(
                                    l10n.bookingYourRating,
                                    style: TextStyle(
                                      color: AppColors.textMuted,
                                      fontSize: 12,
                                    ),
                                  ),
                                ],
                              ),
                            )
                          else if (canReview)
                            Padding(
                              padding: const EdgeInsets.only(top: 10),
                              child: OutlinedButton.icon(
                                onPressed: () => _rateBooking(booking),
                                icon: const Icon(Icons.star_outline_rounded),
                                label: Text(l10n.bookingRateInstructor),
                              ),
                            ),
                        ],
                      ),
                    ),
                  );
                }),
            ],
          );

    return PremiumScaffold(
      title: l10n.bookingTitle,
      subtitle: l10n.bookingSubtitle,
      body: content,
    );
  }
}
