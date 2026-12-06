import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../utils/app_datetime.dart';
import '../widgets/empty_state.dart';
import '../widgets/loading_view.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';
import 'contract_sign_screen.dart';

class StudentContractsScreen extends StatefulWidget {
  const StudentContractsScreen({super.key});

  @override
  State<StudentContractsScreen> createState() => _StudentContractsScreenState();
}

class _StudentContractsScreenState extends State<StudentContractsScreen> {
  bool _loading = true;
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
    final res = await ApiClient.get('/app/student/contracts');
    if (!mounted) return;
    if (res.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = ApiClient.messageFromBody(res.body) ?? context.l10n.error;
      });
      return;
    }
    final body = jsonDecode(res.body);
    final list = body is List ? body : const [];
    setState(() {
      _items = list
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      _loading = false;
    });
  }

  String _statusLabel(AppLocalizations l10n, String status) {
    switch (status) {
      case 'ACCEPTED':
        return l10n.studyContractAccepted;
      case 'REJECTED':
        return l10n.studyContractRejected;
      default:
        return l10n.studyContractPending;
    }
  }

  Future<void> _open(Map<String, dynamic> item) async {
    final id = item['id']?.toString();
    if (id == null) return;
    final res = await ApiClient.get('/app/student/contracts/$id');
    if (!mounted) return;
    Map<String, dynamic> detail = item;
    if (res.statusCode == 200) {
      detail = Map<String, dynamic>.from(jsonDecode(res.body) as Map);
    }
    if (!mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => _ContractSheet(
        contract: detail,
        onAccepted: () {
          Navigator.pop(ctx);
          _load();
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PremiumScaffold(
      title: l10n.studyContract,
      subtitle: l10n.studyContractSubtitle,
      body: _loading
          ? const LoadingView()
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
                children: [
                  if (_error != null) ...[
                    Text(_error!, style: TextStyle(color: AppColors.danger)),
                    const SizedBox(height: 12),
                  ],
                  if (_items.isEmpty)
                    EmptyState(
                      icon: Icons.description_outlined,
                      title: l10n.studyContractEmpty,
                    )
                  else
                    ..._items.map((item) {
                      final status = item['status']?.toString() ?? 'SENT';
                      final created = AppDateTime.tryParseLocal(
                        item['createdAt']?.toString(),
                      );
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: PremiumCard(
                          padding: const EdgeInsets.all(14),
                          onTap: () => _open(item),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      item['title']?.toString() ??
                                          l10n.studyContract,
                                      style: TextStyle(
                                        fontWeight: FontWeight.w800,
                                        color: AppColors.text,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      [
                                        item['number']?.toString() ?? '',
                                        if (created != null)
                                          AppDateTime.date(created),
                                      ].where((s) => s.isNotEmpty).join(' · '),
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        color: AppColors.textMuted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              StatusChip(
                                label: _statusLabel(l10n, status),
                                color: status == 'ACCEPTED'
                                    ? AppColors.success
                                    : AppColors.warning,
                                bg: status == 'ACCEPTED'
                                    ? AppColors.successSoft
                                    : AppColors.warningSoft,
                              ),
                            ],
                          ),
                        ),
                      );
                    }),
                ],
              ),
            ),
    );
  }
}

class _ContractSheet extends StatefulWidget {
  final Map<String, dynamic> contract;
  final VoidCallback onAccepted;

  const _ContractSheet({required this.contract, required this.onAccepted});

  @override
  State<_ContractSheet> createState() => _ContractSheetState();
}

class _ContractSheetState extends State<_ContractSheet> {
  bool _opening = false;
  bool _rejecting = false;

  Future<void> _accept() async {
    final id = widget.contract['id']?.toString();
    if (id == null) return;
    final signed = await Navigator.push<bool>(
      context,
      MaterialPageRoute(builder: (_) => ContractSignScreen(contractId: id)),
    );
    if (signed == true && mounted) widget.onAccepted();
  }

  Future<void> _reject() async {
    final id = widget.contract['id']?.toString();
    if (id == null) return;
    final l10n = context.l10n;
    final noteCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.studyContractReject),
        content: TextField(
          controller: noteCtrl,
          maxLines: 3,
          decoration: InputDecoration(
            hintText: l10n.studyContractRejectHint,
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(l10n.studyContractReject),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _rejecting = true);
    final res = await ApiClient.post(
      '/app/student/contracts/$id/reject',
      {'note': noteCtrl.text.trim()},
    );
    if (!mounted) return;
    setState(() => _rejecting = false);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      widget.onAccepted();
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          ApiClient.messageFromBody(res.body) ?? l10n.studyContractFailed,
        ),
      ),
    );
  }

  Future<void> _openFile() async {
    final documentId = widget.contract['documentId']?.toString();
    if (documentId == null || documentId.isEmpty) return;
    setState(() => _opening = true);
    final l10n = context.l10n;
    final messenger = ScaffoldMessenger.of(context);
    final mime = widget.contract['mimeType']?.toString() ?? '';
    final title = widget.contract['fileName']?.toString() ?? l10n.studyContract;
    final isImage = mime.startsWith('image/');
    if (!isImage) {
      try {
        final url = await ApiClient.authorizedMediaUrl(
          '/app/student/documents/$documentId/content',
        );
        if (!mounted) return;
        if (url == null) {
          messenger.showSnackBar(SnackBar(content: Text(l10n.docOpenFailed)));
          return;
        }
        final ok = await launchUrl(
          Uri.parse(url),
          mode: LaunchMode.externalApplication,
        );
        if (!ok && mounted) {
          messenger.showSnackBar(SnackBar(content: Text(l10n.docOpenFailed)));
        }
      } finally {
        if (mounted) setState(() => _opening = false);
      }
      return;
    }
    final res = await ApiClient.get('/app/student/documents/$documentId/content');
    if (!mounted) return;
    setState(() => _opening = false);
    if (res.statusCode != 200) {
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.docOpenFailed)),
      );
      return;
    }
    final bytes = Uint8List.fromList(res.bodyBytes);
    await showDialog<void>(
      context: context,
      builder: (ctx) => Dialog(
        insetPadding: const EdgeInsets.all(16),
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 10, 8, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(ctx),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ],
              ),
            ),
            Expanded(
              child: InteractiveViewer(
                minScale: 0.8,
                maxScale: 5,
                child: Center(child: Image.memory(bytes, fit: BoxFit.contain)),
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final status = widget.contract['status']?.toString() ?? 'SENT';
    final body = widget.contract['body']?.toString() ?? '';
    final documentId = widget.contract['documentId']?.toString();
    final fileName = widget.contract['fileName']?.toString();
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          20,
          8,
          20,
          16 + MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              widget.contract['title']?.toString() ?? l10n.studyContract,
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w800,
                color: AppColors.text,
              ),
            ),
            if (fileName != null && fileName.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                fileName,
                style: TextStyle(color: AppColors.textMuted, fontSize: 13),
              ),
            ],
            if (body.isNotEmpty) ...[
              const SizedBox(height: 12),
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 360),
                child: SingleChildScrollView(
                  child: Text(
                    body,
                    style: TextStyle(height: 1.45, color: AppColors.text),
                  ),
                ),
              ),
            ],
            const SizedBox(height: 16),
            if (documentId != null && documentId.isNotEmpty)
              OutlinedButton(
                onPressed: _opening ? null : _openFile,
                child: Text(_opening ? l10n.loading : l10n.studyContractViewFile),
              ),
            if (status == 'SENT') ...[
              if (documentId != null && documentId.isNotEmpty)
                const SizedBox(height: 8),
              FilledButton(
                onPressed: (_opening || _rejecting) ? null : _accept,
                child: Text(l10n.studyContractConfirm),
              ),
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: (_opening || _rejecting) ? null : _reject,
                child: Text(
                  _rejecting ? l10n.loading : l10n.studyContractReject,
                ),
              ),
            ] else if (status == 'REJECTED')
              Text(
                l10n.studyContractRejected,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: AppColors.danger,
                ),
              )
            else
              Text(
                l10n.studyContractAccepted,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: AppColors.success,
                ),
              ),
          ],
        ),
      ),
    );
  }
}
