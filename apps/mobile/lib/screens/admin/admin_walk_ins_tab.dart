import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../l10n/l10n.dart';
import '../../services/active_branch_service.dart';
import '../../services/admin_org.dart';
import '../../services/role_access.dart';
import '../../theme/app_colors.dart';
import '../../utils/app_datetime.dart';
import '../../utils/format_text.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/typed_input_formatters.dart';
import 'admin_widgets.dart';

/// «Tashqi amaliy» (walk-in) — web «Dars jadvali → Tashqi» bilan bir xil:
/// ro‘yxat (oy bo‘yicha), checkout (Naqd / Click, soat yoki krug), tahrirlash,
/// yakunlash, bekor qilish va o‘chirish.
class AdminWalkInsTab extends StatefulWidget {
  const AdminWalkInsTab({super.key, required this.user});

  final Map<String, dynamic>? user;

  @override
  State<AdminWalkInsTab> createState() => AdminWalkInsTabState();
}

class AdminWalkInsTabState extends State<AdminWalkInsTab> {
  late DateTime _month;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _items = [];
  int _req = 0;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _month = DateTime(now.year, now.month);
    reload();
  }

  bool get _canDelete {
    final role = widget.user?['role']?.toString() ?? '';
    return RoleAccess.isPlatformAdmin(widget.user) || role == 'DIRECTOR' || role == 'MODERATOR';
  }

  Future<void> reload() async {
    final req = ++_req;
    setState(() {
      _loading = true;
      _error = null;
    });
    final orgId = await AdminOrg.orgId();
    if (orgId == null || !mounted) return;
    final from = DateTime(_month.year, _month.month);
    final to = DateTime(_month.year, _month.month + 1).subtract(const Duration(seconds: 1));
    final q = StringBuffer()
      ..write('from=${Uri.encodeComponent(from.toUtc().toIso8601String())}')
      ..write('&to=${Uri.encodeComponent(to.toUtc().toIso8601String())}')
      ..write(AdminOrg.branchQuery(leadingAmp: true));
    final res = await AdminOrg.getJson('/organizations/$orgId/walk-ins?$q');
    if (!mounted || req != _req) return;
    setState(() {
      _loading = false;
      if (!res.ok) {
        _error = res.error;
        _items = [];
        return;
      }
      _items = AdminOrg.asList(res.data)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    });
  }

  void _shiftMonth(int delta) {
    _month = DateTime(_month.year, _month.month + delta);
    reload();
  }

  String _monthLabel() {
    final names = context.l10n.historyMonthNames.split(',');
    final name = names.length == 12 ? names[_month.month - 1].trim() : AppDateTime.two(_month.month);
    return '$name ${_month.year}';
  }

  String _money(dynamic v) {
    final n = v is num ? v : num.tryParse('${v ?? 0}') ?? 0;
    return groupThousands(n.round().toString()).ifEmpty('0');
  }

  (String, Color) _status(String? s) {
    final l10n = context.l10n;
    switch (s) {
      case 'PENDING_PAYMENT':
        return (l10n.walkInStatusPending, AppColors.warning);
      case 'PAID':
        return (l10n.walkInStatusPaid, AppColors.success);
      case 'IN_PROGRESS':
        return (l10n.walkInStatusInProgress, AppColors.accent);
      case 'COMPLETED':
        return (l10n.walkInStatusCompleted, AppColors.success);
      case 'CANCELLED':
        return (l10n.walkInStatusCancelled, AppColors.danger);
      default:
        return (s ?? '—', AppColors.textMuted);
    }
  }

  void _snack(String text, {bool error = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(text), backgroundColor: error ? AppColors.danger : null),
    );
  }

  Future<bool> _confirm(String text) async {
    final l10n = context.l10n;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        content: Text(text),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l10n.walkInConfirmYes)),
        ],
      ),
    );
    return ok == true;
  }

  Future<void> _action(Map<String, dynamic> w, String action) async {
    final l10n = context.l10n;
    final orgId = await AdminOrg.orgId();
    if (orgId == null || !mounted) return;
    final id = w['id'];
    ({bool ok, dynamic data, String? error})? res;
    switch (action) {
      case 'edit':
        await openForm(existing: w);
        return;
      case 'link':
        await _showPayLink(w['payUrl']?.toString() ?? '');
        return;
      case 'complete':
        res = await AdminOrg.patchJson('/organizations/$orgId/walk-ins/$id/complete', {});
      case 'cancel':
        if (!await _confirm(l10n.walkInCancelConfirm)) return;
        res = await AdminOrg.patchJson('/organizations/$orgId/walk-ins/$id/cancel', {});
      case 'delete':
        if (!await _confirm(l10n.walkInDeleteConfirm)) return;
        res = await AdminOrg.deleteJson('/organizations/$orgId/walk-ins/$id');
    }
    if (!mounted || res == null) return;
    if (!res.ok) {
      _snack(res.error ?? l10n.adminGenericError, error: true);
      return;
    }
    await reload();
  }

  Future<void> _showPayLink(String url) async {
    if (url.isEmpty || !mounted) return;
    final l10n = context.l10n;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.walkInClickTitle),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(l10n.walkInClickHint),
            const SizedBox(height: 8),
            SelectableText(url, style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: url));
              if (ctx.mounted) Navigator.pop(ctx);
              if (mounted) _snack(l10n.adminPaymentLinkCopied);
            },
            child: Text(l10n.adminPaymentCopyLink),
          ),
          FilledButton(
            onPressed: () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
            child: Text(l10n.walkInOpenLink),
          ),
        ],
      ),
    );
  }

  /// Qo‘shish (checkout) yoki tahrirlash formasi.
  Future<void> openForm({Map<String, dynamic>? existing}) async {
    final orgId = await AdminOrg.orgId();
    if (orgId == null || !mounted) return;
    final bq = AdminOrg.branchQuery();
    final results = await Future.wait([
      AdminOrg.getJson('/organizations/$orgId/walk-ins/pricing'),
      AdminOrg.getJson('/app/instructors'),
      AdminOrg.getJson('/app/vehicles'),
      AdminOrg.getJson('/organizations/$orgId/telematics/practice-areas$bq'),
    ]);
    if (!mounted) return;
    List<Map<String, dynamic>> list(dynamic d) => AdminOrg.asList(d)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    final pricing = results[0].data is Map ? Map<String, dynamic>.from(results[0].data as Map) : <String, dynamic>{};
    final saved = await showModalBottomSheet<Map<String, dynamic>>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => _WalkInForm(
        orgId: orgId,
        existing: existing,
        pricing: pricing,
        instructors: list(results[1].data),
        vehicles: list(results[2].data).where((v) => v['status'] == null || v['status'] == 'ACTIVE').toList(),
        areas: list(results[3].data).where((a) => a['isActive'] != false).toList(),
        canManual: _canDelete,
      ),
    );
    if (saved == null || !mounted) return;
    await reload();
    final payUrl = saved['payUrl']?.toString() ?? '';
    if (existing == null && saved['paymentMethod'] == 'CLICK' && payUrl.isNotEmpty) {
      await _showPayLink(payUrl);
    } else if (mounted) {
      _snack(context.l10n.walkInSaved(saved['receiptNumber']?.toString() ?? ''));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final active = _items.where((w) => w['status'] != 'CANCELLED');
    final total = active.fold<num>(0, (sum, w) => sum + (w['amount'] is num ? w['amount'] as num : num.tryParse('${w['amount']}') ?? 0));
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(8, 8, 8, 0),
          child: Row(
            children: [
              IconButton(onPressed: () => _shiftMonth(-1), icon: const Icon(Icons.chevron_left_rounded)),
              Expanded(
                child: Column(
                  children: [
                    Text(_monthLabel(), style: const TextStyle(fontWeight: FontWeight.w800)),
                    Text(
                      l10n.walkInMonthSummary('${active.length}', _money(total)),
                      style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                    ),
                  ],
                ),
              ),
              IconButton(onPressed: () => _shiftMonth(1), icon: const Icon(Icons.chevron_right_rounded)),
            ],
          ),
        ),
        if (_error != null) AdminErrorBanner(message: _error!),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _items.isEmpty
                  ? AdminEmpty(message: l10n.walkInEmpty, onRetry: reload)
                  : RefreshIndicator(
                      onRefresh: reload,
                      child: ListView.separated(
                        padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
                        itemCount: _items.length,
                        separatorBuilder: (_, _) => const SizedBox(height: 8),
                        itemBuilder: (_, i) => _card(_items[i], i),
                      ),
                    ),
        ),
      ],
    );
  }

  Widget _card(Map<String, dynamic> w, int i) {
    final l10n = context.l10n;
    final schedule = w['schedule'] as Map?;
    final start = AppDateTime.tryParseLocal((schedule?['startAt'] ?? w['paidAt'])?.toString());
    final end = AppDateTime.tryParseLocal(schedule?['endAt']?.toString());
    final (statusText, statusColor) = _status(w['status']?.toString());
    final status = w['status']?.toString();
    final isLap = w['billingMode'] == 'LAP';
    final vehicle = w['vehicle'] as Map?;
    final phone = w['customerPhone']?.toString() ?? '';
    return PremiumCard(
      padding: const EdgeInsets.all(12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ListNo(i + 1),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        w['customerName']?.toString() ?? '—',
                        style: TextStyle(fontWeight: FontWeight.w800, color: AppColors.text),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: statusColor.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        statusText,
                        style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: statusColor),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 3),
                Text(
                  [
                    '№ ${w['receiptNumber'] ?? '—'}',
                    if (start != null)
                      '${AppDateTime.date(start)} ${AppDateTime.time(start)}${end != null ? '–${AppDateTime.time(end)}' : ''}',
                    if (phone.isNotEmpty) displayUzPhone(phone),
                  ].join(' · '),
                  style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                ),
                Text(
                  [
                    '${w['category'] ?? ''} · ${isLap ? l10n.walkInLaps('${w['laps'] ?? 0}') : l10n.walkInMinutes('${w['durationMinutes'] ?? 0}')}',
                    formatPersonDisplay(w['instructor']),
                    vehicle != null ? formatPlate(vehicle['plateNumber']) : l10n.walkInNoVehicle,
                  ].where((e) => e.toString().isNotEmpty).join(' · '),
                  style: TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                ),
                const SizedBox(height: 4),
                Text(
                  '${_money(w['amount'])} so‘m · ${switch (w['paymentMethod']) {
                    'CLICK' => 'Click',
                    'PAYNET' => 'Paynet',
                    _ => l10n.walkInCash,
                  }}',
                  style: TextStyle(fontWeight: FontWeight.w700, color: AppColors.text),
                ),
              ],
            ),
          ),
          PopupMenuButton<String>(
            onSelected: (a) => _action(w, a),
            itemBuilder: (_) => [
              if (status != 'CANCELLED')
                PopupMenuItem(value: 'edit', child: Text(l10n.walkInEdit)),
              if (status == 'PENDING_PAYMENT' && (w['payUrl']?.toString() ?? '').isNotEmpty)
                PopupMenuItem(value: 'link', child: Text(l10n.walkInClickTitle)),
              if (status != 'CANCELLED' && status != 'COMPLETED')
                PopupMenuItem(value: 'complete', child: Text(l10n.walkInComplete)),
              if (status != 'CANCELLED')
                PopupMenuItem(value: 'cancel', child: Text(l10n.walkInCancel)),
              if (_canDelete)
                PopupMenuItem(
                  value: 'delete',
                  child: Text(l10n.deleteAction, style: TextStyle(color: AppColors.danger)),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _WalkInForm extends StatefulWidget {
  const _WalkInForm({
    required this.orgId,
    required this.existing,
    required this.pricing,
    required this.instructors,
    required this.vehicles,
    required this.areas,
    required this.canManual,
  });

  final String orgId;
  final Map<String, dynamic>? existing;
  final Map<String, dynamic> pricing;
  final List<Map<String, dynamic>> instructors;
  final List<Map<String, dynamic>> vehicles;
  final List<Map<String, dynamic>> areas;

  /// Direktor/Moderator — davomiylik va summani qo‘lda kiritadi (web bilan bir xil).
  final bool canManual;

  @override
  State<_WalkInForm> createState() => _WalkInFormState();
}

class _WalkInFormState extends State<_WalkInForm> {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _manualAmount = TextEditingController();
  late String _category;
  String _mode = 'HOURLY';
  int _minutes = 60;
  int _laps = 1;
  late DateTime _start;
  String? _instructorId;
  String? _vehicleId;
  String? _areaId;
  String _payment = 'CASH';
  bool _saving = false;
  String? _error;
  Map<String, dynamic>? _avail;
  bool _availLoading = false;
  int _availReq = 0;

  bool get _editing => widget.existing != null;

  List<String> get _categories {
    final raw = widget.pricing['categories'];
    final list = raw is List ? raw.map((e) => e.toString()).toList() : <String>[];
    return list.isEmpty ? ['B'] : list;
  }

  num? _rate(String key) {
    final m = widget.pricing[key];
    if (m is! Map) return null;
    final v = m[_category];
    return v is num ? v : num.tryParse('${v ?? ''}');
  }

  /// Qo‘lda summa (faqat Direktor/Moderator), bo‘lmasa null.
  int? get _manual {
    if (!widget.canManual) return null;
    final digits = _manualAmount.text.replaceAll(RegExp(r'\D'), '');
    final n = int.tryParse(digits);
    return n != null && n > 0 ? n : null;
  }

  num? get _amount => _manual ?? _autoAmount;

  num? get _autoAmount {
    if (_mode == 'LAP') {
      final r = _rate('lapPrices');
      return r == null ? null : r * _laps;
    }
    final r = _rate('hourlyPrices');
    return r == null ? null : (r * _minutes / 60).round();
  }

  DateTime get _end => _start.add(Duration(minutes: _minutes));

  @override
  void initState() {
    super.initState();
    final e = widget.existing;
    // Yangi yozuvda — narxi belgilangan birinchi toifa (bo‘lmasa birinchisi)
    final hourly = widget.pricing['hourlyPrices'];
    final priced = _categories.where((c) => hourly is Map && hourly[c] != null);
    _category = _categories.contains(e?['category'])
        ? e!['category'].toString()
        : (priced.isNotEmpty ? priced.first : _categories.first);
    if (e != null) {
      _name.text = e['customerName']?.toString() ?? '';
      _phone.text = formatUzPhone(e['customerPhone']?.toString() ?? '');
      _mode = e['billingMode']?.toString() == 'LAP' ? 'LAP' : 'HOURLY';
      _minutes = (e['durationMinutes'] as num?)?.toInt() ?? 60;
      _laps = (e['laps'] as num?)?.toInt() ?? 1;
      _instructorId = (e['instructor'] as Map?)?['id']?.toString();
      _vehicleId = (e['vehicle'] as Map?)?['id']?.toString();
      _areaId = (e['schedule'] as Map?)?['practiceAreaId']?.toString();
      final method = e['paymentMethod']?.toString();
      _payment = (method == 'CLICK' || method == 'PAYNET') ? method! : 'CASH';
      _start = AppDateTime.tryParseLocal((e['schedule'] as Map?)?['startAt']?.toString()) ?? DateTime.now();
    } else {
      _phone.text = formatUzPhone('');
      final now = DateTime.now();
      _start = DateTime(now.year, now.month, now.day, now.hour, now.minute);
      if (widget.areas.length == 1) _areaId = widget.areas.first['id']?.toString();
    }
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadAvail());
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _manualAmount.dispose();
    super.dispose();
  }

  Future<void> _loadAvail() async {
    final req = ++_availReq;
    setState(() => _availLoading = true);
    final q = StringBuffer()
      ..write('startAt=${Uri.encodeComponent(_start.toUtc().toIso8601String())}')
      ..write('&endAt=${Uri.encodeComponent(_end.toUtc().toIso8601String())}');
    if (_editing) q.write('&excludeWalkInId=${widget.existing!['id']}');
    final res = await AdminOrg.getJson('/organizations/${widget.orgId}/bookings/availability?$q');
    if (!mounted || req != _availReq) return;
    setState(() {
      _availLoading = false;
      _avail = res.ok && res.data is Map ? Map<String, dynamic>.from(res.data as Map) : null;
      if (_instructorId != null && !_instructorOk(_instructorId)) _instructorId = null;
      if (_vehicleId != null && !_vehicleOk(_vehicleId)) _vehicleId = null;
    });
  }

  bool _instructorOk(String? id) {
    final m = _avail?['instructors'];
    final a = m is Map ? m[id] as Map? : null;
    return a == null || a['freeForWalkIn'] == true;
  }

  bool _vehicleOk(String? id) {
    final m = _avail?['vehicles'];
    final v = m is Map ? m[id] as Map? : null;
    return v == null || v['freeForWalkIn'] == true;
  }

  /// Direktor/Moderator: istalgan davomiylik (15–480 daqiqa).
  Future<void> _pickCustomDuration() async {
    final l10n = context.l10n;
    final ctrl = TextEditingController(text: '$_minutes');
    final value = await showDialog<int>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.walkInCustomDuration),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          keyboardType: TextInputType.number,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          decoration: InputDecoration(
            suffixText: l10n.walkInMinutes('').trim(),
            helperText: '15–480',
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(l10n.cancel)),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, int.tryParse(ctrl.text)),
            child: Text(l10n.save),
          ),
        ],
      ),
    );
    ctrl.dispose();
    if (value == null || !mounted) return;
    setState(() => _minutes = value.clamp(15, 480));
    await _loadAvail();
  }

  Future<void> _pickDate() async {
    final d = await showDatePicker(
      context: context,
      initialDate: _start,
      firstDate: DateTime.now().subtract(const Duration(days: 30)),
      lastDate: DateTime.now().add(const Duration(days: 90)),
    );
    if (d == null) return;
    setState(() => _start = DateTime(d.year, d.month, d.day, _start.hour, _start.minute));
    await _loadAvail();
  }

  Future<void> _pickTime() async {
    final t = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(_start));
    if (t == null) return;
    setState(() => _start = DateTime(_start.year, _start.month, _start.day, t.hour, t.minute));
    await _loadAvail();
  }

  Future<void> _save() async {
    final l10n = context.l10n;
    String? err;
    if (_name.text.trim().length < 2) {
      err = l10n.walkInNeedName;
    } else if (_instructorId == null) {
      err = l10n.walkInNeedInstructor;
    } else if (!_editing && _amount == null) {
      err = l10n.walkInNoPrice(_category);
    }
    if (err != null) {
      setState(() => _error = err);
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    final phone = phonePayload(_phone.text);
    final duration = _minutes;
    final res = _editing
        ? await AdminOrg.patchJson('/organizations/${widget.orgId}/walk-ins/${widget.existing!['id']}', {
            'customerName': _name.text.trim(),
            'customerPhone': phone.isEmpty ? null : phone,
            'instructorId': _instructorId,
            'vehicleId': _vehicleId,
            'practiceAreaId': _areaId,
            'durationMinutes': duration,
            'startAt': _start.toUtc().toIso8601String(),
          })
        : await AdminOrg.postJson('/organizations/${widget.orgId}/walk-ins/checkout', {
            'customerName': _name.text.trim(),
            if (phone.isNotEmpty) 'customerPhone': phone,
            'category': _category,
            'billingMode': _mode,
            'durationMinutes': duration,
            if (_mode == 'LAP') 'laps': _laps,
            'instructorId': _instructorId,
            'vehicleId': _vehicleId,
            'practiceAreaId': _areaId,
            'startAt': _start.toUtc().toIso8601String(),
            if ((ActiveBranchService.instance.activeBranchId ?? '').isNotEmpty)
              'branchId': ActiveBranchService.instance.activeBranchId,
            'paymentMethod': _payment,
            if (_manual != null) 'amount': _manual,
          });
    if (!mounted) return;
    if (!res.ok) {
      setState(() {
        _saving = false;
        _error = res.error ?? l10n.adminGenericError;
      });
      await _loadAvail();
      return;
    }
    Navigator.pop(context, res.data is Map ? Map<String, dynamic>.from(res.data as Map) : <String, dynamic>{});
  }

  Widget _segment<T>(List<(T, String)> options, T value, ValueChanged<T>? onChanged) {
    return SegmentedButton<T>(
      segments: [for (final o in options) ButtonSegment(value: o.$1, label: Text(o.$2))],
      selected: {value},
      showSelectedIcon: false,
      onSelectionChanged: onChanged == null ? null : (s) => onChanged(s.first),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    final amount = _amount;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 16, 20, 20 + bottom),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              _editing ? l10n.walkInEdit : l10n.walkInNew,
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.text),
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              AdminErrorBanner(message: _error!),
            ],
            const SizedBox(height: 12),
            TextField(
              controller: _name,
              textCapitalization: TextCapitalization.words,
              autocorrect: false,
              decoration: InputDecoration(labelText: '${l10n.walkInCustomer} *'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              inputFormatters: [UzPhoneFormatter()],
              decoration: InputDecoration(labelText: '${l10n.adminPhone} (${l10n.optional})'),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _pickDate,
                    icon: const Icon(Icons.calendar_today_outlined, size: 16),
                    label: Text(AppDateTime.date(_start)),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _pickTime,
                    icon: const Icon(Icons.schedule_rounded, size: 16),
                    label: Text('${AppDateTime.time(_start)}–${AppDateTime.time(_end)}'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (!_editing) ...[
              DropdownButtonFormField<String>(
                initialValue: _category,
                decoration: InputDecoration(labelText: l10n.adminCategoryLabel),
                items: [for (final c in _categories) DropdownMenuItem(value: c, child: Text(c))],
                onChanged: (v) => setState(() => _category = v ?? _category),
              ),
              const SizedBox(height: 10),
              _segment<String>(
                [('HOURLY', l10n.walkInHourly), ('LAP', l10n.walkInLap)],
                _mode,
                (v) {
                  setState(() => _mode = v);
                  _loadAvail();
                },
              ),
              const SizedBox(height: 10),
            ],
            Wrap(
                spacing: 8,
                children: [
                  for (final m in const [30, 60, 90, 120, 180])
                    ChoiceChip(
                      label: Text(l10n.walkInMinutes('$m')),
                      selected: _minutes == m,
                      onSelected: (_) {
                        setState(() => _minutes = m);
                        _loadAvail();
                      },
                    ),
                  if (widget.canManual)
                    ChoiceChip(
                      avatar: const Icon(Icons.edit_outlined, size: 16),
                      label: Text(
                        const [30, 60, 90, 120, 180].contains(_minutes)
                            ? l10n.walkInCustomDuration
                            : l10n.walkInMinutes('$_minutes'),
                      ),
                      selected: !const [30, 60, 90, 120, 180].contains(_minutes),
                      onSelected: (_) => _pickCustomDuration(),
                    ),
                ],
              ),
            if (_mode == 'LAP')
              Row(
                children: [
                  Text(l10n.walkInLapsLabel, style: const TextStyle(fontWeight: FontWeight.w700)),
                  const Spacer(),
                  IconButton(
                    onPressed: _laps > 1 ? () => setState(() => _laps -= 1) : null,
                    icon: const Icon(Icons.remove_circle_outline),
                  ),
                  Text('$_laps', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  IconButton(
                    onPressed: _laps < 50 ? () => setState(() => _laps += 1) : null,
                    icon: const Icon(Icons.add_circle_outline),
                  ),
                ],
              ),
            const SizedBox(height: 8),
            Text(
              _availLoading ? l10n.practicalCheckingAvail : l10n.practicalTimeFirstHint,
              style: TextStyle(fontSize: 12, color: AppColors.textMuted),
            ),
            if (_availLoading) const LinearProgressIndicator(minHeight: 2),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              key: ValueKey('wi-instr-$_instructorId-${_avail.hashCode}'),
              initialValue: _instructorId,
              hint: Text(l10n.practicalSelect),
              decoration: InputDecoration(labelText: '${l10n.mechanicAssignInstructor} *'),
              items: [
                for (final i in widget.instructors)
                  () {
                    final ok = _instructorOk(i['id']?.toString());
                    return DropdownMenuItem(
                      value: i['id']?.toString(),
                      enabled: ok,
                      child: Text(
                        ok ? formatPersonDisplay(i) : '${formatPersonDisplay(i)} · ${l10n.practicalBusy}',
                        style: ok ? null : TextStyle(color: AppColors.textLight),
                      ),
                    );
                  }(),
              ],
              onChanged: (v) => setState(() => _instructorId = v),
            ),
            const SizedBox(height: 10),
            DropdownButtonFormField<String?>(
              key: ValueKey('wi-veh-$_vehicleId-${_avail.hashCode}'),
              initialValue: _vehicleId,
              decoration: InputDecoration(labelText: l10n.mechanicVehicle),
              items: [
                DropdownMenuItem<String?>(value: null, child: Text(l10n.walkInNoVehicle)),
                for (final v in widget.vehicles)
                  () {
                    final ok = _vehicleOk(v['id']?.toString());
                    final label = [formatPlate(v['plateNumber']), v['brand'], v['model']]
                        .where((e) => (e ?? '').toString().isNotEmpty)
                        .join(' ');
                    return DropdownMenuItem<String?>(
                      value: v['id']?.toString(),
                      enabled: ok,
                      child: Text(
                        ok ? label : '$label · ${l10n.practicalBusy}',
                        style: ok ? null : TextStyle(color: AppColors.textLight),
                      ),
                    );
                  }(),
              ],
              onChanged: (v) => setState(() => _vehicleId = v),
            ),
            if (widget.areas.isNotEmpty) ...[
              const SizedBox(height: 10),
              DropdownButtonFormField<String?>(
                initialValue: _areaId,
                decoration: InputDecoration(labelText: '${l10n.mechanicPracticalArea} (${l10n.optional})'),
                items: [
                  DropdownMenuItem<String?>(value: null, child: Text(l10n.walkInNoArea)),
                  for (final a in widget.areas)
                    DropdownMenuItem<String?>(value: a['id']?.toString(), child: Text(a['name']?.toString() ?? '—')),
                ],
                onChanged: (v) => setState(() => _areaId = v),
              ),
            ],
            if (!_editing) ...[
              const SizedBox(height: 12),
              _segment<String>(
                [('CASH', l10n.walkInCash), ('CLICK', 'Click'), ('PAYNET', 'Paynet')],
                _payment,
                (v) => setState(() => _payment = v),
              ),
            ],
            if (!_editing && widget.canManual) ...[
              const SizedBox(height: 12),
              TextField(
                controller: _manualAmount,
                keyboardType: TextInputType.number,
                inputFormatters: [ThousandsSeparatorFormatter()],
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  labelText: l10n.walkInManualAmount,
                  hintText: _autoAmount != null
                      ? groupThousands(_autoAmount!.round().toString())
                      : null,
                  helperText: l10n.walkInManualAmountHint,
                ),
              ),
            ],
            const SizedBox(height: 14),
            if (!_editing)
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.accent.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  children: [
                    Text(l10n.walkInAmount, style: TextStyle(color: AppColors.textMuted)),
                    const Spacer(),
                    Text(
                      amount == null
                          ? l10n.walkInNoPrice(_category)
                          : '${groupThousands(amount.round().toString()).ifEmpty('0')} so‘m',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        color: amount == null ? AppColors.danger : AppColors.text,
                      ),
                    ),
                  ],
                ),
              ),
            const SizedBox(height: 14),
            FilledButton(
              onPressed: _saving || _availLoading ? null : _save,
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
              child: _saving
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                    )
                  : Text(_editing ? l10n.save : l10n.walkInCheckout),
            ),
            TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.cancel)),
          ],
        ),
      ),
    );
  }
}
