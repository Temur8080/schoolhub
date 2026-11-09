import 'dart:async';

import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../services/active_branch_service.dart';
import '../../services/admin_org.dart';
import '../../services/app_refresh_bus.dart';
import '../../theme/app_colors.dart';
import '../../widgets/list_no.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/typed_input_formatters.dart';
import 'admin_widgets.dart';

class AdminExpensesScreen extends StatefulWidget {
  const AdminExpensesScreen({super.key});

  @override
  State<AdminExpensesScreen> createState() => _AdminExpensesScreenState();
}

class _AdminExpensesScreenState extends State<AdminExpensesScreen> {
  List<Map<String, dynamic>> _items = [];
  Map<String, dynamic>? _summary;
  Map<String, dynamic>? _metanBalance;
  bool _loading = true;
  String? _error;
  String _category = '';
  String _source = '';
  String _query = '';
  late DateTime _month;
  DateTime? _day;
  Timer? _searchDebounce;

  static const _categories = <String, String>{
    'RENT': 'Ijara',
    'UTILITIES': 'Kommunal',
    'OFFICE': 'Ofis',
    'MARKETING': 'Reklama',
    'TAX': 'Soliq',
    'FUEL': 'Yoqilg‘i',
    'MAINTENANCE': 'Ta’mir',
    'SALARY': 'Ish haqi',
    'OTHER': 'Boshqa',
  };

  static const _sources = <String, String>{
    'MANUAL': 'Qo‘lda',
    'VEHICLE_SERVICE': 'Avtoservis',
    'PAYROLL': 'Ish haqi',
  };

  static const _methods = <String, String>{
    'CASH': 'Naqd',
    'CARD': 'Karta',
    'TRANSFER': 'O‘tkazma',
    'OTHER': 'Boshqa',
  };

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _month = DateTime(now.year, now.month);
    AppRefreshBus.instance.addListener(_onLiveRefresh);
    _load();
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    AppRefreshBus.instance.removeListener(_onLiveRefresh);
    super.dispose();
  }

  void _onLiveRefresh() {
    if (!mounted || _loading) return;
    unawaited(_load(silent: true));
  }

  String _fmtDate(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  (String, String) _dateRange() {
    final day = _day;
    if (day != null) {
      final ymd = _fmtDate(day);
      return (ymd, ymd);
    }
    final from = DateTime(_month.year, _month.month, 1);
    final to = DateTime(_month.year, _month.month + 1, 0);
    return (_fmtDate(from), _fmtDate(to));
  }

  String _periodLabel() {
    final day = _day;
    if (day != null) return _fmtDate(day);
    return '${_month.year.toString().padLeft(4, '0')}-${_month.month.toString().padLeft(2, '0')}';
  }

  Future<void> _pickDay() async {
    final now = DateTime.now();
    final last = DateTime(_month.year, _month.month + 1, 0).day;
    final fallbackDay =
        (now.year == _month.year && now.month == _month.month ? now.day : 1).clamp(1, last);
    final initial = _day ?? DateTime(_month.year, _month.month, fallbackDay);
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(2020),
      lastDate: DateTime.now().add(const Duration(days: 366)),
      helpText: context.l10n.adminFilterByDay,
    );
    if (picked == null || !mounted) return;
    setState(() {
      _day = DateTime(picked.year, picked.month, picked.day);
      _month = DateTime(picked.year, picked.month);
    });
    unawaited(_load());
  }

  void _clearDay() {
    if (_day == null) return;
    setState(() => _day = null);
    unawaited(_load());
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    final orgId = await AdminOrg.orgId();
    if (!mounted) return;
    if (orgId == null) {
      setState(() {
        _loading = false;
        _error = context.l10n.fleetOrgNotFound;
      });
      return;
    }
    final (from, to) = _dateRange();
    final branch = AdminOrg.branchQuery(leadingAmp: true);
    final q = _query.trim();
    final filter = StringBuffer('from=$from&to=$to&limit=100$branch');
    if (_category.isNotEmpty) filter.write('&category=${Uri.encodeComponent(_category)}');
    if (_source.isNotEmpty) filter.write('&source=${Uri.encodeComponent(_source)}');
    if (q.isNotEmpty) filter.write('&q=${Uri.encodeComponent(q)}');
    final balanceQ = AdminOrg.branchQuery(leadingAmp: false);
    final results = await Future.wait([
      AdminOrg.getJson('/organizations/$orgId/expenses?$filter'),
      AdminOrg.getJson('/organizations/$orgId/expenses/summary?from=$from&to=$to$branch'),
      AdminOrg.getJson(
        '/organizations/$orgId/fuel-prepaid/balance${balanceQ.isEmpty ? '' : '?$balanceQ'}',
      ),
    ]);
    if (!mounted) return;
    setState(() {
      if (!results[0].ok) {
        _error = results[0].error;
      }
      final listPayload = results[0].data;
      if (listPayload is Map && listPayload['data'] is List) {
        _items = (listPayload['data'] as List)
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
      } else {
        _items = AdminOrg.asList(listPayload)
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
      }
      _summary = results[1].ok && results[1].data is Map
          ? Map<String, dynamic>.from(results[1].data as Map)
          : null;
      _metanBalance = results[2].ok && results[2].data is Map
          ? Map<String, dynamic>.from(results[2].data as Map)
          : null;
      _loading = false;
    });
  }

  void _onSearch(String value) {
    _query = value;
    _searchDebounce?.cancel();
    _searchDebounce = Timer(const Duration(milliseconds: 350), () {
      if (mounted) unawaited(_load());
    });
  }

  Future<void> _openForm({Map<String, dynamic>? existing}) async {
    final l10n = context.l10n;
    final titleCtrl = TextEditingController(text: existing?['title']?.toString() ?? '');
    final amountCtrl = TextEditingController(
      text: existing == null ? '' : _rawAmount(existing['amount']),
    );
    final noteCtrl = TextEditingController(text: existing?['description']?.toString() ?? '');
    final quantityCtrl = TextEditingController(
      text: existing?['quantityM3'] == null ? '' : _rawAmount(existing!['quantityM3']),
    );
    var category = existing?['category']?.toString() ?? 'OTHER';
    if (category == 'SALARY') category = 'OTHER';
    var method = existing?['paymentMethod']?.toString() ?? 'CASH';
    if (!_methods.containsKey(method)) method = 'CASH';
    var spentAt = DateTime.tryParse(existing?['spentAt']?.toString() ?? '') ?? DateTime.now();
    final editing = existing != null;

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: Text(editing ? l10n.edit : l10n.adminExpensesAdd),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  // ignore: deprecated_member_use
                  value: category,
                  decoration: InputDecoration(labelText: l10n.adminExpensesCategory),
                  items: _categories.entries
                      .where((e) => e.key != 'SALARY')
                      .map((e) => DropdownMenuItem(value: e.key, child: Text(e.value)))
                      .toList(),
                  onChanged: (v) => setLocal(() => category = v ?? 'OTHER'),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  // ignore: deprecated_member_use
                  value: method,
                  decoration: InputDecoration(labelText: l10n.adminExpensesMethod),
                  items: _methods.entries
                      .map((e) => DropdownMenuItem(value: e.key, child: Text(e.value)))
                      .toList(),
                  onChanged: (v) => setLocal(() => method = v ?? 'CASH'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: titleCtrl,
                  decoration: InputDecoration(labelText: l10n.adminExpensesTitleField),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: amountCtrl,
                  keyboardType: TextInputType.number,
                  inputFormatters: [ThousandsSeparatorFormatter()],
                  decoration: InputDecoration(labelText: l10n.adminAmountSom),
                ),
                if (category == 'FUEL') ...[
                  const SizedBox(height: 8),
                  TextField(
                    controller: quantityCtrl,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(
                      labelText: 'Metan hajmi (m³)',
                      helperText: 'Oldindan to‘lov — keyin mashinalarga taqsimlanadi',
                    ),
                  ),
                ],
                const SizedBox(height: 8),
                TextField(
                  controller: noteCtrl,
                  decoration: InputDecoration(labelText: l10n.adminExpensesNote),
                ),
                const SizedBox(height: 8),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(l10n.adminExpensesDate),
                  subtitle: Text(_fmtDate(spentAt)),
                  trailing: const Icon(Icons.calendar_today_outlined),
                  onTap: () async {
                    final picked = await showDatePicker(
                      context: ctx,
                      initialDate: spentAt,
                      firstDate: DateTime(2020),
                      lastDate: DateTime.now().add(const Duration(days: 1)),
                    );
                    if (picked != null) setLocal(() => spentAt = picked);
                  },
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.cancel)),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l10n.save)),
          ],
        ),
      ),
    );
    if (ok != true) {
      titleCtrl.dispose();
      amountCtrl.dispose();
      noteCtrl.dispose();
      quantityCtrl.dispose();
      return;
    }
    final orgId = await AdminOrg.orgId();
    final title = titleCtrl.text.trim();
    final amount = parseGroupedAmount(amountCtrl.text) ?? 0;
    final note = noteCtrl.text.trim();
    final quantityM3 = double.tryParse(quantityCtrl.text.trim().replaceAll(',', '.'));
    titleCtrl.dispose();
    amountCtrl.dispose();
    noteCtrl.dispose();
    quantityCtrl.dispose();
    if (!mounted) return;
    if (orgId == null || title.isEmpty || amount <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.adminGenericError)));
      return;
    }
    final body = <String, dynamic>{
      'category': category,
      'title': title,
      'amount': amount,
      'paymentMethod': method,
      'spentAt': _fmtDate(spentAt),
      if (note.isNotEmpty) 'description': note,
    };
    if (category == 'FUEL') {
      body['quantityM3'] = quantityM3;
    } else if (editing && existing?['quantityM3'] != null) {
      body['quantityM3'] = null;
    }
    final branchId = ActiveBranchService.instance.activeBranchId;
    if (!editing && branchId != null && branchId.isNotEmpty) {
      body['branchId'] = branchId;
    }
    final sourceId = existing?['sourceId']?.toString();
    final res = editing && sourceId != null
        ? await AdminOrg.patchJson('/organizations/$orgId/expenses/$sourceId', body)
        : await AdminOrg.postJson('/organizations/$orgId/expenses', body);
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(editing ? l10n.adminExpensesUpdated : l10n.adminExpensesSaved)),
    );
    await _load();
  }

  Future<void> _deleteItem(Map<String, dynamic> item) async {
    final l10n = context.l10n;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.deleteAction),
        content: Text(l10n.adminExpensesDeleteAsk),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(l10n.deleteAction)),
        ],
      ),
    );
    if (ok != true) return;
    final orgId = await AdminOrg.orgId();
    final sourceId = item['sourceId']?.toString();
    if (orgId == null || sourceId == null) return;
    final res = await AdminOrg.deleteJson('/organizations/$orgId/expenses/$sourceId');
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? l10n.adminGenericError)),
      );
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.adminExpensesDeleted)));
    await _load();
  }

  String _rawAmount(dynamic v) {
    final n = (v is num) ? v.toDouble() : double.tryParse('$v') ?? 0;
    if (n == n.roundToDouble()) return n.toStringAsFixed(0);
    return n.toString();
  }

  String _fmtM3(dynamic v) {
    final n = (v is num) ? v.toDouble() : double.tryParse('$v') ?? 0;
    if (n == n.roundToDouble()) return n.toStringAsFixed(0);
    return n.toStringAsFixed(1);
  }

  String _money(dynamic v) {
    final n = (v is num) ? v.toDouble() : double.tryParse('$v') ?? 0;
    return n.toStringAsFixed(0).replaceAllMapped(
          RegExp(r'(\d)(?=(\d{3})+(?!\d))'),
          (m) => '${m[1]} ',
        );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final totalAmount = _summary?['totalAmount'];
    final previous = _summary?['previousAmount'];
    final delta = _summary?['deltaPercent'];
    final byCategory = (_summary?['byCategory'] as List?)?.whereType<Map>().toList() ?? const [];

    return AdminPageScaffold(
      title: l10n.adminExpensesTitle,
      subtitle: l10n.adminExpensesSubtitle,
      actions: [
        IconButton(
          tooltip: l10n.adminExpensesAdd,
          onPressed: () => _openForm(),
          icon: const Icon(Icons.add_rounded),
        ),
      ],
      body: Column(
        children: [
          if (_error != null) AdminErrorBanner(message: _error!),
          if (_metanBalance != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: PremiumCard(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                child: Row(
                  children: [
                    Icon(Icons.local_gas_station_rounded, color: AppColors.primary),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Metan qoldiq: ${_fmtM3(_metanBalance!['remainingM3'])} m³',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          Text(
                            'Ishlatilgan ${_fmtM3(_metanBalance!['usedM3'])} / ${_fmtM3(_metanBalance!['purchasedM3'])} m³',
                            style: TextStyle(color: AppColors.textMuted, fontSize: 12),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: PremiumCard(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
              child: Row(
                children: [
                  IconButton(
                    onPressed: () {
                      setState(() {
                        _day = null;
                        _month = DateTime(_month.year, _month.month - 1);
                      });
                      unawaited(_load());
                    },
                    icon: const Icon(Icons.chevron_left_rounded),
                  ),
                  Expanded(
                    child: InkWell(
                      onTap: _pickDay,
                      borderRadius: BorderRadius.circular(10),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 4),
                        child: Column(
                          children: [
                            Text(
                              totalAmount == null
                                  ? _periodLabel()
                                  : l10n.adminExpensesTotal(_money(totalAmount)),
                              textAlign: TextAlign.center,
                              style: const TextStyle(fontWeight: FontWeight.w700),
                            ),
                            Text(
                              previous == null
                                  ? '${_periodLabel()} · ${l10n.adminFilterByDay}'
                                  : '${_periodLabel()} · ${l10n.adminExpensesPrevPeriod(_money(previous))}'
                                      '${delta == null ? '' : ' (${delta is num && delta > 0 ? '+' : ''}$delta%)'}',
                              textAlign: TextAlign.center,
                              style: TextStyle(color: AppColors.textMuted, fontSize: 12),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  if (_day != null)
                    IconButton(
                      tooltip: l10n.adminWholeMonth,
                      onPressed: _clearDay,
                      icon: const Icon(Icons.close_rounded),
                    )
                  else
                    IconButton(
                      tooltip: l10n.adminFilterByDay,
                      onPressed: _pickDay,
                      icon: const Icon(Icons.calendar_today_outlined),
                    ),
                  IconButton(
                    onPressed: () {
                      setState(() {
                        _day = null;
                        _month = DateTime(_month.year, _month.month + 1);
                      });
                      unawaited(_load());
                    },
                    icon: const Icon(Icons.chevron_right_rounded),
                  ),
                ],
              ),
            ),
          ),
          if (byCategory.isNotEmpty)
            SizedBox(
              height: 46,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                children: [
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: FilterChip(
                      label: Text(l10n.adminExpensesAll),
                      selected: _category.isEmpty,
                      onSelected: (_) {
                        setState(() => _category = '');
                        unawaited(_load());
                      },
                    ),
                  ),
                  ...byCategory.map((c) {
                    final key = c['category']?.toString() ?? '';
                    return Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: FilterChip(
                        label: Text('${_categories[key] ?? key} · ${c['count'] ?? 0}'),
                        selected: _category == key,
                        onSelected: (_) {
                          setState(() => _category = _category == key ? '' : key);
                          unawaited(_load());
                        },
                      ),
                    );
                  }),
                ],
              ),
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: TextField(
              decoration: InputDecoration(
                prefixIcon: const Icon(Icons.search_rounded),
                hintText: l10n.adminExpensesSearch,
                isDense: true,
                border: const OutlineInputBorder(),
              ),
              onChanged: _onSearch,
            ),
          ),
          SizedBox(
            height: 46,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
              children: [
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: FilterChip(
                    label: Text(l10n.adminExpensesAll),
                    selected: _source.isEmpty,
                    onSelected: (_) {
                      setState(() => _source = '');
                      unawaited(_load());
                    },
                  ),
                ),
                ..._sources.entries.map(
                  (e) => Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: FilterChip(
                      label: Text(e.value),
                      selected: _source == e.key,
                      onSelected: (_) {
                        setState(() => _source = _source == e.key ? '' : e.key);
                        unawaited(_load());
                      },
                    ),
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _items.isEmpty
                    ? AdminEmpty(message: l10n.adminExpensesEmpty, onRetry: _load)
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _items.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 8),
                          itemBuilder: (_, i) {
                            final item = _items[i];
                            final source = item['source']?.toString() ?? '';
                            final category = item['category']?.toString() ?? '';
                            final title = item['title']?.toString() ?? '';
                            final ref = item['refLabel']?.toString();
                            final method = item['paymentMethod']?.toString();
                            final spent = item['spentAt']?.toString() ?? '';
                            final canEdit = item['canEdit'] == true;
                            final day = spent.length >= 10 ? spent.substring(0, 10) : spent;
                            return PremiumCard(
                              padding: const EdgeInsets.all(14),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      ListNo(i + 1),
                                      Expanded(
                                        child: Text(
                                          title,
                                          style: const TextStyle(fontWeight: FontWeight.w700),
                                        ),
                                      ),
                                      Text(
                                        '${_money(item['amount'])} so‘m',
                                        style: TextStyle(
                                          fontWeight: FontWeight.w700,
                                          color: AppColors.accent,
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    [
                                      _sources[source] ?? source,
                                      _categories[category] ?? category,
                                      if (method != null && method.isNotEmpty)
                                        _methods[method] ?? method,
                                      if (day.isNotEmpty) day,
                                      if (ref != null && ref.isNotEmpty) ref,
                                    ].join(' · '),
                                    style: TextStyle(color: AppColors.textMuted, fontSize: 12),
                                  ),
                                  if (canEdit)
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.end,
                                      children: [
                                        TextButton(
                                          onPressed: () => _openForm(existing: item),
                                          child: Text(l10n.edit),
                                        ),
                                        TextButton(
                                          onPressed: () => _deleteItem(item),
                                          child: Text(l10n.deleteAction),
                                        ),
                                      ],
                                    ),
                                ],
                              ),
                            );
                          },
                        ),
                      ),
          ),
        ],
      ),
    );
  }
}
