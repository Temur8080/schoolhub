import 'dart:convert';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../theme/app_colors.dart';

class ContractSignScreen extends StatefulWidget {
  final String contractId;

  const ContractSignScreen({super.key, required this.contractId});

  @override
  State<ContractSignScreen> createState() => _ContractSignScreenState();
}

class _ContractSignScreenState extends State<ContractSignScreen> {
  Uint8List? _page;
  int _pageW = 1;
  int _pageH = 1;
  int _pageIndex = 1;
  int _pageCount = 1;
  bool _loading = true;
  String? _error;
  bool _saving = false;

  Uint8List? _signature;
  Offset _rel = const Offset(0.62, 0.78);
  double _size = 0.28;
  double _sigAspect = 0.38;
  bool _movingSign = false;
  bool _askedDraw = false;

  double get _relW => _size;
  double get _relH {
    final h = _size * _sigAspect * _pageW / _pageH;
    return h.clamp(0.04, 0.45);
  }

  @override
  void initState() {
    super.initState();
    _loadPage(1);
  }

  Future<void> _loadPage(int page) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await ApiClient.get(
      '/app/student/contracts/${widget.contractId}/preview?page=$page',
      timeout: const Duration(seconds: 45),
    );
    if (!mounted) return;
    if (res.statusCode != 200) {
      setState(() {
        _loading = false;
        _error = ApiClient.messageFromBody(res.body) ?? context.l10n.error;
      });
      return;
    }
    final bytes = Uint8List.fromList(res.bodyBytes);
    final decoded = await decodeImageFromList(bytes);
    if (!mounted) return;
    final pages = int.tryParse(res.headers['x-page-count'] ?? '') ?? 1;
    final number = int.tryParse(res.headers['x-page-number'] ?? '') ?? page;
    setState(() {
      _page = bytes;
      _pageW = decoded.width;
      _pageH = decoded.height;
      _pageCount = pages < 1 ? 1 : pages;
      _pageIndex = number;
      _loading = false;
    });
    if (!_askedDraw && _signature == null) {
      _askedDraw = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _signature == null) _drawSignature();
      });
    }
  }

  Future<void> _drawSignature() async {
    final bytes = await showModalBottomSheet<Uint8List>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      builder: (ctx) => const _SignaturePadSheet(),
    );
    if (bytes == null || !mounted) return;
    final img = await decodeImageFromList(bytes);
    if (!mounted) return;
    setState(() {
      _signature = bytes;
      _sigAspect = img.height / img.width;
      _rel = Offset(
        (1 - _relW - 0.06).clamp(0.0, 1 - _relW),
        (1 - _relH - 0.08).clamp(0.0, 1 - _relH),
      );
    });
  }

  Future<void> _submit() async {
    if (_saving) return;
    final l10n = context.l10n;
    if (_signature == null) {
      await _drawSignature();
      if (_signature == null || !mounted) return;
    }
    setState(() => _saving = true);
    final res = await ApiClient.post(
      '/app/student/contracts/${widget.contractId}/sign',
      {
        'signaturePng': base64Encode(_signature!),
        'x': _rel.dx,
        'y': _rel.dy,
        'width': _relW,
        'height': _relH,
        'page': _pageIndex,
      },
      timeout: const Duration(seconds: 45),
    );
    if (!mounted) return;
    setState(() => _saving = false);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.studyContractSentBack)),
      );
      Navigator.pop(context, true);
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

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: Text(l10n.studyContractSignTitle),
        backgroundColor: AppColors.surface,
        foregroundColor: AppColors.text,
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!, style: TextStyle(color: AppColors.danger)))
              : Column(
                  children: [
                    Expanded(child: _documentStage()),
                    _toolbar(l10n),
                  ],
                ),
    );
  }

  Widget _documentStage() {
    if (_page == null) return const SizedBox.expand();
    return LayoutBuilder(
      builder: (context, constraints) {
        final maxW = constraints.maxWidth;
        final maxH = constraints.maxHeight;
        final scale = (maxW / _pageW).clamp(0.0, maxH / _pageH);
        final w = _pageW * scale;
        final h = _pageH * scale;
        return InteractiveViewer(
          minScale: 0.85,
          maxScale: 4,
          panEnabled: !_movingSign,
          child: Center(
            child: SizedBox(
              width: w,
              height: h,
              child: Stack(
                children: [
                  Positioned.fill(
                    child: Image.memory(_page!, fit: BoxFit.fill),
                  ),
                  if (_signature != null)
                    Positioned(
                      left: _rel.dx * w,
                      top: _rel.dy * h,
                      width: _relW * w,
                      height: _relH * h,
                      child: GestureDetector(
                        onPanStart: (_) => setState(() => _movingSign = true),
                        onPanEnd: (_) => setState(() => _movingSign = false),
                        onPanCancel: () => setState(() => _movingSign = false),
                        onPanUpdate: (d) {
                          setState(() {
                            _rel = Offset(
                              (_rel.dx + d.delta.dx / w).clamp(0.0, 1 - _relW),
                              (_rel.dy + d.delta.dy / h).clamp(0.0, 1 - _relH),
                            );
                          });
                        },
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            border: Border.all(color: AppColors.accent, width: 1.4),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Image.memory(_signature!, fit: BoxFit.contain),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _toolbar(AppLocalizations l10n) {
    return Material(
      color: AppColors.surface,
      elevation: 8,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                _signature == null
                    ? l10n.studyContractSignStart
                    : l10n.studyContractPlaceHint,
                textAlign: TextAlign.center,
                style: TextStyle(color: AppColors.textMuted, fontSize: 13),
              ),
              if (_pageCount > 1) ...[
                const SizedBox(height: 8),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    IconButton(
                      onPressed: _pageIndex <= 1
                          ? null
                          : () => _loadPage(_pageIndex - 1),
                      icon: const Icon(Icons.chevron_left_rounded),
                    ),
                    Text('$_pageIndex / $_pageCount'),
                    IconButton(
                      onPressed: _pageIndex >= _pageCount
                          ? null
                          : () => _loadPage(_pageIndex + 1),
                      icon: const Icon(Icons.chevron_right_rounded),
                    ),
                  ],
                ),
              ],
              if (_signature != null) ...[
                const SizedBox(height: 4),
                Row(
                  children: [
                    const Icon(Icons.photo_size_select_small, size: 18),
                    Expanded(
                      child: Slider(
                        value: _size,
                        min: 0.12,
                        max: 0.5,
                        onChanged: (v) => setState(() {
                          _size = v;
                          _rel = Offset(
                            _rel.dx.clamp(0.0, 1 - _relW),
                            _rel.dy.clamp(0.0, 1 - _relH),
                          );
                        }),
                      ),
                    ),
                    const Icon(Icons.photo_size_select_large, size: 22),
                  ],
                ),
              ],
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _saving ? null : _drawSignature,
                      icon: const Icon(Icons.draw_outlined),
                      label: Text(l10n.studyContractDraw),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton(
                      onPressed: _saving ? null : _submit,
                      child: Text(
                        _saving ? l10n.loading : l10n.studyContractConfirm,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SignaturePadSheet extends StatefulWidget {
  const _SignaturePadSheet();

  @override
  State<_SignaturePadSheet> createState() => _SignaturePadSheetState();
}

class _SignaturePadSheetState extends State<_SignaturePadSheet> {
  final _points = <Offset?>[];
  final _key = GlobalKey();

  Future<void> _save() async {
    final boundary =
        _key.currentContext?.findRenderObject() as RenderRepaintBoundary?;
    if (boundary == null) return;
    final image = await boundary.toImage(pixelRatio: 2.4);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    if (data == null || !mounted) return;
    final cropped = await _cropSignaturePng(data.buffer.asUint8List());
    if (!mounted) return;
    Navigator.pop(context, cropped);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final bottom = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 12, 16, 16 + bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            l10n.studyContractDraw,
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 12),
          Container(
            height: 220,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.border),
            ),
            child: RepaintBoundary(
              key: _key,
              child: GestureDetector(
                onPanStart: (d) => setState(() => _points.add(d.localPosition)),
                onPanUpdate: (d) => setState(() => _points.add(d.localPosition)),
                onPanEnd: (_) => setState(() => _points.add(null)),
                child: CustomPaint(
                  painter: _SignaturePainter(_points),
                  child: const SizedBox.expand(),
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              TextButton(
                onPressed: () => setState(_points.clear),
                child: Text(l10n.studyContractClear),
              ),
              const Spacer(),
              FilledButton(
                onPressed: _points.whereType<Offset>().length < 8 ? null : _save,
                child: Text(l10n.studyContractUseSign),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _SignaturePainter extends CustomPainter {
  final List<Offset?> points;
  _SignaturePainter(this.points);

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = const Color(0xFF0F172A)
      ..strokeWidth = 3.2
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..style = PaintingStyle.stroke;
    for (var i = 0; i < points.length - 1; i++) {
      final a = points[i];
      final b = points[i + 1];
      if (a != null && b != null) {
        canvas.drawLine(a, b, paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _SignaturePainter oldDelegate) => true;
}

Future<Uint8List> _cropSignaturePng(Uint8List png) async {
  final src = await decodeImageFromList(png);
  final raw = await src.toByteData(format: ui.ImageByteFormat.rawRgba);
  if (raw == null) return png;
  final w = src.width;
  final h = src.height;
  final px = raw.buffer.asUint8List();
  var minX = w;
  var minY = h;
  var maxX = 0;
  var maxY = 0;
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      if (px[(y * w + x) * 4 + 3] < 28) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX <= minX || maxY <= minY) return png;
  const pad = 10;
  minX = (minX - pad).clamp(0, w - 1);
  minY = (minY - pad).clamp(0, h - 1);
  maxX = (maxX + pad).clamp(0, w - 1);
  maxY = (maxY + pad).clamp(0, h - 1);
  final cw = maxX - minX + 1;
  final ch = maxY - minY + 1;
  final recorder = ui.PictureRecorder();
  final canvas = ui.Canvas(recorder);
  canvas.drawImageRect(
    src,
    ui.Rect.fromLTWH(minX.toDouble(), minY.toDouble(), cw.toDouble(), ch.toDouble()),
    ui.Rect.fromLTWH(0, 0, cw.toDouble(), ch.toDouble()),
    ui.Paint(),
  );
  final out = await recorder.endRecording().toImage(cw, ch);
  final data = await out.toByteData(format: ui.ImageByteFormat.png);
  return data?.buffer.asUint8List() ?? png;
}
