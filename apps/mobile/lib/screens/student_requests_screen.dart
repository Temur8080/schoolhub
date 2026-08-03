import 'dart:convert';

import 'package:flutter/material.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';

const _requestTypeKeys = [
  'SCHEDULE',
  'LESSON',
  'COMPLAINT',
  'DOCUMENT',
  'PAYMENT',
  'OTHER',
];

class StudentRequestsScreen extends StatefulWidget {
  const StudentRequestsScreen({super.key});

  @override
  State<StudentRequestsScreen> createState() => _StudentRequestsScreenState();
}

class _StudentRequestsScreenState extends State<StudentRequestsScreen> {
  bool _loading = true;
  List<Map<String, dynamic>> _items = [];
  String? _error;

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
    final res = await ApiClient.get('/app/student/requests');
    if (!mounted) return;
    if (res.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = context.l10n.requestLoadFailed;
      });
      return;
    }
    final list = (jsonDecode(res.body) as List<dynamic>).cast<Map<String, dynamic>>();
    setState(() {
      _items = list;
      _loading = false;
    });
  }

  Future<void> _openCreate() async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => const _CreateRequestSheet(),
    );
    if (created == true) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.requestTitle,
      subtitle: l10n.requestSubtitle,
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openCreate,
        icon: const Icon(Icons.add),
        label: Text(l10n.requestNew),
      ),
      body: _loading
          ? LoadingView(message: l10n.requestLoading)
          : _error != null
              ? EmptyState(
                  icon: Icons.error_outline,
                  title: _error!,
                  subtitle: l10n.examTryAgainHint,
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  color: AppColors.primary,
                  child: _items.isEmpty
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          children: [
                            const SizedBox(height: 80),
                            EmptyState(
                              icon: Icons.mail_outline,
                              title: l10n.requestEmpty,
                              subtitle: l10n.requestEmptyHint,
                            ),
                          ],
                        )
                      : ListView.separated(
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: const EdgeInsets.fromLTRB(20, 8, 20, 100),
                          itemCount: _items.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 10),
                          itemBuilder: (context, i) {
                            final item = _items[i];
                            final status = '${item['status'] ?? 'OPEN'}';
                            final type = '${item['type'] ?? 'OTHER'}';
                            return PremiumCard(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          '${item['title'] ?? ''}',
                                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
                                        ),
                                      ),
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                        decoration: BoxDecoration(
                                          color: AppColors.primarySoft,
                                          borderRadius: BorderRadius.circular(8),
                                        ),
                                        child: Text(
                                          l10n.requestStatusLabel(status),
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w700,
                                            color: AppColors.primary,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    l10n.requestTypeLabel(type),
                                    style: TextStyle(fontSize: 12, color: AppColors.textMuted, fontWeight: FontWeight.w600),
                                  ),
                                  const SizedBox(height: 8),
                                  Text('${item['message'] ?? ''}', style: const TextStyle(height: 1.35)),
                                  if (item['adminNote'] != null && '${item['adminNote']}'.isNotEmpty) ...[
                                    const SizedBox(height: 10),
                                    Text(
                                      l10n.requestAdminReply('${item['adminNote']}'),
                                      style: TextStyle(color: AppColors.success, fontWeight: FontWeight.w600),
                                    ),
                                  ],
                                ],
                              ),
                            );
                          },
                        ),
                ),
    );
  }
}

class _CreateRequestSheet extends StatefulWidget {
  const _CreateRequestSheet();

  @override
  State<_CreateRequestSheet> createState() => _CreateRequestSheetState();
}

class _CreateRequestSheetState extends State<_CreateRequestSheet> {
  String _type = 'SCHEDULE';
  final _title = TextEditingController();
  final _message = TextEditingController();
  bool _saving = false;

  @override
  void dispose() {
    _title.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final l10n = context.l10n;
    if (_title.text.trim().length < 3 || _message.text.trim().length < 5) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.requestFillFields)),
      );
      return;
    }
    setState(() => _saving = true);
    final res = await ApiClient.post('/app/student/requests', {
      'type': _type,
      'title': _title.text.trim(),
      'message': _message.text.trim(),
    });
    if (!mounted) return;
    setState(() => _saving = false);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      Navigator.pop(context, true);
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(l10n.requestSendFailed)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 16, 20, 16 + bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.requestNew, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
          const SizedBox(height: 14),
          DropdownButtonFormField<String>(
            initialValue: _type,
            decoration: InputDecoration(
              labelText: l10n.requestTypeLabelField,
              border: const OutlineInputBorder(),
            ),
            items: _requestTypeKeys
                .map(
                  (key) => DropdownMenuItem(
                    value: key,
                    child: Text(l10n.requestTypeLabel(key)),
                  ),
                )
                .toList(),
            onChanged: (v) => setState(() => _type = v ?? 'SCHEDULE'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _title,
            decoration: InputDecoration(
              labelText: l10n.requestTitleLabel,
              border: const OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _message,
            minLines: 3,
            maxLines: 5,
            decoration: InputDecoration(
              labelText: l10n.requestDetailsLabel,
              hintText: l10n.requestDetailsHint,
              border: const OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _saving ? null : _save,
            child: Text(_saving ? l10n.requestSending : l10n.requestSend),
          ),
        ],
      ),
    );
  }
}
