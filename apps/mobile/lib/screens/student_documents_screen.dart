import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';
import '../widgets/premium_card.dart';
import '../widgets/premium_scaffold.dart';
import 'contract_sign_screen.dart';

class StudentDocumentsScreen extends StatefulWidget {
  final bool openContract;

  const StudentDocumentsScreen({super.key, this.openContract = false});

  @override
  State<StudentDocumentsScreen> createState() => _StudentDocumentsScreenState();
}

class _StudentDocumentsScreenState extends State<StudentDocumentsScreen> {
  final _picker = ImagePicker();
  final Map<String, XFile> _selected = {};
  final Set<String> _uploading = {};
  List<dynamic> _documents = [];
  Map<String, dynamic>? _pendingContract;
  bool _loading = true;
  bool _openedSign = false;

  static const _types = [
    _DocumentKind(
      type: 'PASSPORT',
      icon: Icons.badge_outlined,
    ),
    _DocumentKind(
      type: 'MEDICAL_086',
      icon: Icons.medical_information_outlined,
    ),
    _DocumentKind(
      type: 'CONTRACT',
      icon: Icons.description_outlined,
      viewOnly: true,
    ),
  ];

  String _titleFor(AppLocalizations l10n, String type) {
    switch (type) {
      case 'PASSPORT':
        return l10n.docPassport;
      case 'MEDICAL_086':
        return l10n.docMedical086;
      case 'CONTRACT':
        return l10n.studyContract;
      default:
        return type;
    }
  }

  String _subtitleFor(AppLocalizations l10n, String type) {
    switch (type) {
      case 'PASSPORT':
        return l10n.docPassportHint;
      case 'MEDICAL_086':
        return l10n.docMedical086Hint;
      case 'CONTRACT':
        return l10n.studyContractSubtitle;
      default:
        return '';
    }
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final results = await Future.wait([
      ApiClient.get('/app/student/documents'),
      ApiClient.get('/app/student/contracts'),
    ]);
    if (!mounted) return;
    final docsRes = results[0];
    final contractsRes = results[1];
    List<dynamic> documents = [];
    Map<String, dynamic>? pending;
    if (docsRes.statusCode == 200) {
      documents = jsonDecode(docsRes.body) as List<dynamic>;
    }
    if (contractsRes.statusCode == 200) {
      final list = jsonDecode(contractsRes.body);
      if (list is List) {
        for (final item in list) {
          if (item is Map && item['status']?.toString() == 'SENT') {
            pending = Map<String, dynamic>.from(item);
            break;
          }
        }
      }
    }
    setState(() {
      _documents = documents;
      _pendingContract = pending;
      _loading = false;
    });
    if (widget.openContract && pending != null && !_openedSign) {
      _openedSign = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _openSign();
      });
    }
  }

  Future<void> _openSign() async {
    final id = _pendingContract?['id']?.toString();
    if (id == null) return;
    final signed = await Navigator.push<bool>(
      context,
      MaterialPageRoute(builder: (_) => ContractSignScreen(contractId: id)),
    );
    if (signed == true && mounted) await _load();
  }

  Map<String, dynamic>? _documentFor(String type) {
    for (final item in _documents) {
      if (item['type'] == type) return item as Map<String, dynamic>;
    }
    return null;
  }

  Future<void> _chooseImage(String type) async {
    final l10n = context.l10n;
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                l10n.docPickImage,
                style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 16),
              ListTile(
                leading: const Icon(Icons.photo_camera_outlined),
                title: Text(l10n.docTakePhoto),
                onTap: () => Navigator.pop(context, ImageSource.camera),
              ),
              ListTile(
                leading: const Icon(Icons.photo_library_outlined),
                title: Text(l10n.docPickGallery),
                onTap: () => Navigator.pop(context, ImageSource.gallery),
              ),
            ],
          ),
        ),
      ),
    );
    if (source == null) return;
    final image = await _picker.pickImage(
      source: source,
      preferredCameraDevice: CameraDevice.rear,
      imageQuality: 88,
      maxWidth: 2400,
    );
    if (image != null && mounted) {
      setState(() => _selected[type] = image);
    }
  }

  Future<void> _upload(String type) async {
    final l10n = context.l10n;
    final image = _selected[type];
    if (image == null) return;
    setState(() => _uploading.add(type));
    final messenger = ScaffoldMessenger.of(context);
    try {
      final bytes = await image.readAsBytes();
      final response = await ApiClient.uploadFile(
        '/app/student/documents',
        bytes: bytes,
        fileName: image.name,
        fields: {'type': type},
      );
      if (!mounted) return;
      if (response.statusCode == 200 || response.statusCode == 201) {
        setState(() => _selected.remove(type));
        messenger.showSnackBar(
          SnackBar(content: Text(l10n.docSaved)),
        );
        await _load();
      } else {
        final body = jsonDecode(response.body);
        final message = body is Map ? body['message'] : null;
        messenger.showSnackBar(
          SnackBar(content: Text(message?.toString() ?? l10n.docUploadError)),
        );
      }
    } catch (error) {
      if (mounted) {
        messenger.showSnackBar(
          SnackBar(content: Text(l10n.docUploadErrorDetail('$error'))),
        );
      }
    } finally {
      if (mounted) setState(() => _uploading.remove(type));
    }
  }

  Future<void> _openUploaded(Map<String, dynamic> document) async {
    final l10n = context.l10n;
    final messenger = ScaffoldMessenger.of(context);
    final id = document['id']?.toString();
    if (id == null) return;
    final mime = document['mimeType']?.toString() ?? '';
    final isImage = mime.startsWith('image/');
    if (!isImage) {
      final url = await ApiClient.authorizedMediaUrl(
        '/app/student/documents/$id/content',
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
      return;
    }
    final response = await ApiClient.get(
      '/app/student/documents/$id/content',
    );
    if (!mounted) return;
    if (response.statusCode != 200) {
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.docOpenFailed)),
      );
      return;
    }
    await _showPreview(
      Uint8List.fromList(response.bodyBytes),
      '${document['fileName'] ?? l10n.docFallbackName}',
    );
  }

  Future<void> _showPreview(Uint8List bytes, String title) {
    return showDialog<void>(
      context: context,
      builder: (context) => Dialog(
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
                    onPressed: () => Navigator.pop(context),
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
    return PremiumScaffold(
      title: l10n.docTitle,
      subtitle: l10n.docSubtitle,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
                children: [
                  PremiumAlert(
                    message: l10n.docQualityHint,
                    isError: false,
                  ),
                  const SizedBox(height: 14),
                  for (final kind in _types) _documentCard(kind),
                ],
              ),
            ),
    );
  }

  Widget _documentCard(_DocumentKind kind) {
    final l10n = context.l10n;
    final title = _titleFor(l10n, kind.type);
    final subtitle = _subtitleFor(l10n, kind.type);
    final document = _documentFor(kind.type);
    final selected = _selected[kind.type];
    final uploading = _uploading.contains(kind.type);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: PremiumCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                IconBadge(
                  icon: kind.icon,
                  color: document == null
                      ? AppColors.primary
                      : AppColors.success,
                  bg: document == null
                      ? AppColors.primarySoft
                      : AppColors.successSoft,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        subtitle,
                        style: TextStyle(
                          color: AppColors.textMuted,
                          fontSize: 12,
                        ),
                      ),
                    ],
                  ),
                ),
                StatusChip(
                  label: kind.viewOnly
                      ? (_pendingContract != null
                          ? l10n.studyContractPending
                          : document == null
                              ? l10n.docNotUploaded
                              : l10n.studyContractAccepted)
                      : (document == null ? l10n.docNotUploaded : l10n.docUploaded),
                  color: kind.viewOnly
                      ? (_pendingContract != null
                          ? AppColors.warning
                          : document == null
                              ? AppColors.warning
                              : AppColors.success)
                      : (document == null
                          ? AppColors.warning
                          : AppColors.success),
                  bg: kind.viewOnly
                      ? (_pendingContract != null
                          ? AppColors.warningSoft
                          : document == null
                              ? AppColors.warningSoft
                              : AppColors.successSoft)
                      : (document == null
                          ? AppColors.warningSoft
                          : AppColors.successSoft),
                ),
              ],
            ),
            if (selected != null) ...[
              const SizedBox(height: 14),
              ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: FutureBuilder<Uint8List>(
                  future: selected.readAsBytes(),
                  builder: (context, snapshot) {
                    if (!snapshot.hasData) {
                      return const SizedBox(
                        height: 160,
                        child: Center(child: CircularProgressIndicator()),
                      );
                    }
                    return InkWell(
                      onTap: () => _showPreview(snapshot.data!, selected.name),
                      child: Image.memory(
                        snapshot.data!,
                        height: 180,
                        width: double.infinity,
                        fit: BoxFit.cover,
                      ),
                    );
                  },
                ),
              ),
            ],
            const SizedBox(height: 14),
            if (kind.viewOnly)
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  OutlinedButton.icon(
                    onPressed: document == null
                        ? null
                        : () => _openUploaded(document),
                    icon: const Icon(Icons.visibility_outlined),
                    label: Text(
                      document == null
                          ? l10n.studyContractPending
                          : l10n.docView,
                    ),
                  ),
                  if (_pendingContract != null) ...[
                    const SizedBox(height: 8),
                    FilledButton(
                      onPressed: _openSign,
                      child: Text(l10n.studyContractConfirm),
                    ),
                  ],
                ],
              )
            else
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: uploading ? null : () => _chooseImage(kind.type),
                      icon: Icon(
                        document == null
                            ? Icons.add_a_photo_outlined
                            : Icons.change_circle_outlined,
                      ),
                      label: Text(
                        document == null ? l10n.docChooseImage : l10n.docReplace,
                      ),
                    ),
                  ),
                  if (document != null && selected == null) ...[
                    const SizedBox(width: 8),
                    IconButton.filledTonal(
                      tooltip: l10n.docView,
                      onPressed: () => _openUploaded(document),
                      icon: const Icon(Icons.visibility_outlined),
                    ),
                  ],
                  if (selected != null) ...[
                    const SizedBox(width: 8),
                    Expanded(
                      child: ElevatedButton.icon(
                        onPressed: uploading ? null : () => _upload(kind.type),
                        icon: uploading
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Icon(Icons.cloud_upload_outlined),
                        label: Text(uploading ? l10n.docUploading : l10n.docUpload),
                      ),
                    ),
                  ],
                ],
              ),
          ],
        ),
      ),
    );
  }
}

class _DocumentKind {
  final String type;
  final IconData icon;
  final bool viewOnly;

  const _DocumentKind({
    required this.type,
    required this.icon,
    this.viewOnly = false,
  });
}
