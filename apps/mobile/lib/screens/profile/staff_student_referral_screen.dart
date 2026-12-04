import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../../l10n/l10n.dart';
import '../../services/api_client.dart';
import '../../theme/app_colors.dart';
import '../../widgets/premium_card.dart';
import '../../widgets/premium_scaffold.dart';
import '../../widgets/typed_input_formatters.dart';


class StaffStudentReferralScreen extends StatefulWidget {
  const StaffStudentReferralScreen({super.key});

  @override
  State<StaffStudentReferralScreen> createState() =>
      _StaffStudentReferralScreenState();
}

class _StaffStudentReferralScreenState
    extends State<StaffStudentReferralScreen> {
  bool _loading = true;
  bool _saving = false;
  String? _error;
  List<Map<String, dynamic>> _items = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ApiClient.get('/app/staff/student-referrals');
      if (!mounted) return;
      if (res.statusCode == 200) {
        final raw = jsonDecode(res.body);
        final list = <Map<String, dynamic>>[];
        if (raw is List) {
          for (final e in raw) {
            if (e is Map) list.add(Map<String, dynamic>.from(e));
          }
        }
        setState(() {
          _items = list;
          _loading = false;
        });
      } else {
        setState(() {
          _loading = false;
          _error = context.l10n.studentsLoadFailed;
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = context.l10n.studentsLoadFailed;
      });
    }
  }

  Future<void> _openCreate() async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => const _ReferralFormSheet(),
    );
    if (created == true) await _load();
  }

  Future<void> _uploadDoc(Map<String, dynamic> student, String type) async {
    final picker = ImagePicker();
    final file = await picker.pickImage(
      source: ImageSource.gallery,
      imageQuality: 85,
    );
    if (file == null) return;
    final bytes = await file.readAsBytes();
    if (!mounted) return;
    setState(() => _saving = true);
    final res = await ApiClient.uploadFile(
      '/app/staff/student-referrals/${student['id']}/documents',
      bytes: bytes,
      fileName: file.name,
      fields: {'type': type},
    );
    if (!mounted) return;
    setState(() => _saving = false);
    if (res.statusCode == 200 || res.statusCode == 201) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.referralDocUploaded)),
      );
      await _load();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.referralDocFailed)),
      );
    }
  }

  String _statusLabel(AppLocalizations l10n, String? status) {
    switch (status) {
      case 'LEAD':
        return l10n.studentStatusLead;
      case 'ENROLLED':
        return l10n.studentStatusEnrolled;
      case 'ACTIVE':
        return l10n.studentStatusActive;
      case 'GRADUATED':
        return l10n.studentStatusGraduated;
      case 'SUSPENDED':
        return l10n.studentStatusSuspended;
      default:
        return status ?? '—';
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.referralTitle,
      subtitle: l10n.referralSubtitle,
      actions: [
        IconButton(
          tooltip: l10n.referralAdd,
          onPressed: _saving ? null : _openCreate,
          icon: Icon(Icons.person_add_alt_1_rounded, color: AppColors.accent),
        ),
      ],
      body: _loading
          ? Center(child: CircularProgressIndicator(color: AppColors.accent))
          : _error != null
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(_error!, style: TextStyle(color: AppColors.danger)),
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: _load,
                        child: Text(l10n.retry),
                      ),
                    ],
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  color: AppColors.accent,
                  child: _items.isEmpty
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: const EdgeInsets.fromLTRB(20, 48, 20, 24),
                          children: [
                            Icon(
                              Icons.school_outlined,
                              size: 48,
                              color: AppColors.textLight,
                            ),
                            const SizedBox(height: 12),
                            Text(
                              l10n.referralEmpty,
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontWeight: FontWeight.w600,
                                color: AppColors.textMuted,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              l10n.referralEmptyHint,
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 13,
                                color: AppColors.textLight,
                                height: 1.4,
                              ),
                            ),
                            const SizedBox(height: 20),
                            FilledButton.icon(
                              onPressed: _openCreate,
                              icon: const Icon(Icons.person_add_alt_1_rounded),
                              label: Text(l10n.referralAdd),
                            ),
                          ],
                        )
                      : ListView.separated(
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                          itemCount: _items.length,
                          separatorBuilder: (_, _) =>
                              const SizedBox(height: 10),
                          itemBuilder: (context, i) {
                            final s = _items[i];
                            final docs =
                                (s['documents'] as List?) ?? const [];
                            final hasPassport = docs.any(
                              (d) =>
                                  d is Map && d['type'] == 'PASSPORT',
                            );
                            final has086 = docs.any(
                              (d) =>
                                  d is Map && d['type'] == 'MEDICAL_086',
                            );
                            return PremiumCard(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          '${s['firstName'] ?? ''} ${s['lastName'] ?? ''}'
                                              .trim(),
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w800,
                                            fontSize: 15,
                                          ),
                                        ),
                                      ),
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 8,
                                          vertical: 4,
                                        ),
                                        decoration: BoxDecoration(
                                          color: AppColors.accentSoft,
                                          borderRadius:
                                              BorderRadius.circular(8),
                                        ),
                                        child: Text(
                                          _statusLabel(
                                            l10n,
                                            s['status']?.toString(),
                                          ),
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w700,
                                            color: AppColors.accent,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    s['phone']?.toString() ?? '',
                                    style: TextStyle(
                                      color: AppColors.textMuted,
                                      fontSize: 13,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  Row(
                                    children: [
                                      _docChip(
                                        l10n.referralPassport,
                                        hasPassport,
                                        () => _uploadDoc(s, 'PASSPORT'),
                                      ),
                                      const SizedBox(width: 8),
                                      _docChip(
                                        l10n.referralMedical,
                                        has086,
                                        () => _uploadDoc(s, 'MEDICAL_086'),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
                ),
    );
  }

  Widget _docChip(String label, bool done, VoidCallback onTap) {
    return InkWell(
      onTap: _saving ? null : onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(
          color: done ? AppColors.successSoft : AppColors.bg,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: done ? AppColors.success.withValues(alpha: 0.35) : AppColors.border,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              done ? Icons.check_circle_rounded : Icons.upload_rounded,
              size: 16,
              color: done ? AppColors.success : AppColors.textMuted,
            ),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: done ? AppColors.success : AppColors.text,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ReferralFormSheet extends StatefulWidget {
  const _ReferralFormSheet();

  @override
  State<_ReferralFormSheet> createState() => _ReferralFormSheetState();
}

class _ReferralFormSheetState extends State<_ReferralFormSheet> {
  final _first = TextEditingController();
  final _last = TextEditingController();
  final _phone = TextEditingController(text: uzPhonePrefix);
  final _pinfl = TextEditingController();
  List<String> _categories = const ['B'];
  String _category = 'B';
  bool _categoriesLoading = true;
  String? _transmission;
  String? _fuel;
  String? _driverGender;
  bool _saving = false;
  String? _error;
  Uint8List? _passportBytes;
  String? _passportName;
  Uint8List? _medBytes;
  String? _medName;

  @override
  void initState() {
    super.initState();
    _loadCategories();
  }

  Future<void> _loadCategories() async {
    try {
      final res = await ApiClient.get('/app/license-categories');
      if (!mounted) return;
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final list = <String>[];
        if (body is Map) {
          final cats = body['categories'];
          if (cats is List) {
            for (final e in cats) {
              final s = e?.toString().trim() ?? '';
              if (s.isNotEmpty) list.add(s);
            }
          }
          if (list.isEmpty) {
            final defaults = body['defaults'];
            if (defaults is List) {
              for (final e in defaults) {
                final s = e?.toString().trim() ?? '';
                if (s.isNotEmpty) list.add(s);
              }
            }
          }
        }
        if (list.isNotEmpty) {
          setState(() {
            _categories = list;
            _category = list.contains(_category) ? _category : list.first;
            _categoriesLoading = false;
          });
          return;
        }
      }
    } catch (_) {}
    if (!mounted) return;
    setState(() => _categoriesLoading = false);
  }

  @override
  void dispose() {
    _first.dispose();
    _last.dispose();
    _phone.dispose();
    _pinfl.dispose();
    super.dispose();
  }

  Future<void> _pick(String which) async {
    final file = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      imageQuality: 85,
    );
    if (file == null) return;
    final bytes = await file.readAsBytes();
    if (!mounted) return;
    setState(() {
      if (which == 'passport') {
        _passportBytes = bytes;
        _passportName = file.name;
      } else {
        _medBytes = bytes;
        _medName = file.name;
      }
    });
  }

  Future<void> _submit() async {
    final l10n = context.l10n;
    final first = _first.text.trim();
    final last = _last.text.trim();
    final phone = phonePayload(_phone.text);
    if (first.isEmpty || last.isEmpty) {
      setState(() => _error = l10n.referralFormRequired);
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    final res = await ApiClient.post('/app/staff/student-referrals', {
      'firstName': first,
      'lastName': last,
      if (phone.isNotEmpty) 'phone': phone,
      if (_pinfl.text.trim().isNotEmpty) 'pinfl': _pinfl.text.trim(),
      'category': _category,
      if (_transmission != null) 'preferredTransmission': _transmission,
      if (_fuel != null) 'preferredFuelType': _fuel,
      if (_driverGender != null) 'preferredDriverGender': _driverGender,
    });
    if (!mounted) return;
    if (res.statusCode != 200 && res.statusCode != 201) {
      String msg = l10n.referralCreateFailed;
      try {
        final body = jsonDecode(res.body);
        if (body is Map && body['message'] != null) {
          final m = body['message'];
          msg = m is List ? m.join(', ') : m.toString();
        }
      } catch (_) {}
      setState(() {
        _saving = false;
        _error = msg;
      });
      return;
    }
    final created = jsonDecode(res.body) as Map<String, dynamic>;
    final id = created['id']?.toString();
    if (id != null) {
      if (_passportBytes != null) {
        await ApiClient.uploadFile(
          '/app/staff/student-referrals/$id/documents',
          bytes: _passportBytes!,
          fileName: _passportName ?? 'passport.jpg',
          fields: {'type': 'PASSPORT'},
        );
      }
      if (_medBytes != null) {
        await ApiClient.uploadFile(
          '/app/staff/student-referrals/$id/documents',
          bytes: _medBytes!,
          fileName: _medName ?? 'medical.jpg',
          fields: {'type': 'MEDICAL_086'},
        );
      }
    }
    if (!mounted) return;
    final bonus = created['bonus'];
    final bonusText = bonus is Map
        ? l10n.referralBonusAdded(
            (bonus['amount'] as num?)?.toInt() ?? 0,
          )
        : l10n.referralCreated;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(bonusText)),
    );
    Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottom),
      child: Container(
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(22)),
        ),
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: AppColors.border,
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
              ),
              const SizedBox(height: 14),
              Text(
                l10n.referralAdd,
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _first,
                decoration: InputDecoration(labelText: l10n.firstName),
                textCapitalization: TextCapitalization.words,
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _last,
                decoration: InputDecoration(labelText: l10n.lastName),
                textCapitalization: TextCapitalization.words,
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _phone,
                decoration: InputDecoration(labelText: '${l10n.phone} (${l10n.optional})'),
                keyboardType: TextInputType.phone,
                inputFormatters: [UzPhoneFormatter()],
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _pinfl,
                decoration: InputDecoration(labelText: l10n.referralPinfl),
                keyboardType: TextInputType.number,
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                key: ValueKey('cat-${_categories.join(',')}-$_category'),
                initialValue: _categories.contains(_category)
                    ? _category
                    : (_categories.isNotEmpty ? _categories.first : null),
                decoration: InputDecoration(
                  labelText: l10n.category,
                  suffixIcon: _categoriesLoading
                      ? const Padding(
                          padding: EdgeInsets.all(12),
                          child: SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                        )
                      : null,
                ),
                items: [
                  for (final c in _categories)
                    DropdownMenuItem(value: c, child: Text(c)),
                ],
                onChanged: _categoriesLoading
                    ? null
                    : (v) {
                        if (v != null) setState(() => _category = v);
                      },
              ),
              const SizedBox(height: 14),
              _PrefChipRow(
                label: 'Mashina',
                value: _transmission,
                options: const [
                  ('AUTOMATIC', 'Avtomat'),
                  ('MANUAL', 'Mexanik'),
                ],
                onChanged: (v) => setState(() => _transmission = v),
              ),
              const SizedBox(height: 8),
              _PrefChipRow(
                label: 'Yoqilg‘i',
                value: _fuel,
                options: const [
                  ('PETROL', 'Metan'),
                  ('ELECTRIC', 'Elektr'),
                ],
                onChanged: (v) => setState(() => _fuel = v),
              ),
              const SizedBox(height: 8),
              _PrefChipRow(
                label: 'Haydovchi',
                value: _driverGender,
                options: const [
                  ('FEMALE', 'Ayol'),
                  ('MALE', 'Erkak'),
                ],
                onChanged: (v) => setState(() => _driverGender = v),
              ),
              const SizedBox(height: 14),
              Text(
                l10n.referralDocsHint,
                style: TextStyle(fontSize: 12, color: AppColors.textMuted),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _saving ? null : () => _pick('passport'),
                      icon: Icon(
                        _passportBytes != null
                            ? Icons.check_rounded
                            : Icons.badge_outlined,
                      ),
                      label: Text(l10n.referralPassport),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _saving ? null : () => _pick('med'),
                      icon: Icon(
                        _medBytes != null
                            ? Icons.check_rounded
                            : Icons.medical_services_outlined,
                      ),
                      label: Text(l10n.referralMedical),
                    ),
                  ),
                ],
              ),
              if (_error != null) ...[
                const SizedBox(height: 10),
                Text(_error!, style: TextStyle(color: AppColors.danger)),
              ],
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _saving ? null : _submit,
                child: Text(_saving ? l10n.saving : l10n.save),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PrefChipRow extends StatelessWidget {
  const _PrefChipRow({
    required this.label,
    required this.value,
    required this.options,
    required this.onChanged,
  });

  final String label;
  final String? value;
  final List<(String, String)> options;
  final ValueChanged<String?> onChanged;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        SizedBox(
          width: 78,
          child: Text(
            label,
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
          ),
        ),
        Expanded(
          child: Wrap(
            spacing: 6,
            runSpacing: 6,
            alignment: WrapAlignment.end,
            children: [
              for (final opt in options)
                ChoiceChip(
                  label: Text(opt.$2),
                  selected: value == opt.$1,
                  onSelected: (selected) {
                    onChanged(selected ? opt.$1 : null);
                  },
                  visualDensity: VisualDensity.compact,
                  materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
            ],
          ),
        ),
      ],
    );
  }
}
