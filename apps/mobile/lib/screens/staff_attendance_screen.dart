import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import '../l10n/l10n.dart';
import '../theme/app_colors.dart';
import '../services/api_client.dart';
import '../widgets/premium_scaffold.dart';
import '../widgets/staff_ui.dart';
import '../services/role_access.dart';
import '../services/location_service.dart';
import '../services/biometric_service.dart';
import '../widgets/loading_view.dart';
import '../widgets/face_id_verify_dialog.dart';
import '../widgets/premium_card.dart';
import '../utils/app_datetime.dart';

class StaffAttendanceScreen extends StatefulWidget {
  const StaffAttendanceScreen({super.key});

  @override
  State<StaffAttendanceScreen> createState() => _StaffAttendanceScreenState();
}

class _StaffAttendanceScreenState extends State<StaffAttendanceScreen> {
  List<dynamic> _schedules = [];
  List<dynamic> _weekSchedules = [];
  int _todayDayOfWeek = DateTime.now().weekday % 7;
  List<dynamic> _todayRecords = [];
  List<dynamic> _recentHistory = [];
  bool _loading = true;
  bool _checking = false;
  String? _error;
  bool _mockDetected = false;
  Position? _position;
  Timer? _pollTimer;
  Timer? _clockTimer;
  bool _hasMultipleBranches = false;

  /// Server vaqti − qurilma vaqti (qurilma soati noto‘g‘ri bo‘lsa ham hisob to‘g‘ri chiqsin).
  Duration _serverOffset = Duration.zero;

  /// API bilan bir xil: kirishdan keyin chiqishgacha minimal vaqt.
  static const _minCheckOutAfterCheckIn = Duration(hours: 1);

  @override
  void initState() {
    super.initState();
    _pollTimer = Timer.periodic(const Duration(seconds: 90), (_) {
      if (mounted) _load(silent: true);
    });
    _clockTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
    _init();
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _clockTimer?.cancel();
    super.dispose();
  }

  String _formatDelta(int? delta) {
    if (delta == null) return '';
    if (delta == 0) return '[0]';
    final sign = delta > 0 ? '+' : '-';
    return '[$sign${delta.abs()}]';
  }

  Color _deltaColor(int delta, {required bool isCheckIn}) {
    if (delta == 0) return AppColors.success;
    final isBad = isCheckIn ? delta > 0 : delta < 0;
    return isBad ? AppColors.danger : AppColors.success;
  }

  bool _isBadDelta(int delta, {required bool isCheckIn}) {
    if (delta == 0) return false;
    return isCheckIn ? delta > 0 : delta < 0;
  }

  Widget _buildRecordList({
    required List<dynamic> records,
    required bool showDate,
    required AppLocalizations l10n,
  }) {
    if (records.isEmpty) {
      return Text(
        l10n.noRecordsYet,
        style: TextStyle(color: AppColors.textMuted),
      );
    }

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.border.withValues(alpha: 0.45)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          for (var i = 0; i < records.length; i++) ...[
            if (i > 0)
              Divider(
                height: 1,
                thickness: 1,
                color: AppColors.border.withValues(alpha: 0.35),
              ),
            _AttendanceRecordTile(
              record: records[i] as Map<String, dynamic>,
              showDate: showDate,
              showLocation: _hasMultipleBranches,
              formatDelta: _formatDelta,
              deltaColor: _deltaColor,
              isBadDelta: _isBadDelta,
              onPhoto: _showPhoto,
            ),
          ],
        ],
      ),
    );
  }

  void _showPhoto(String photoBase64) {
    showDialog<void>(
      context: context,
      builder: (ctx) => Dialog(
        backgroundColor: AppColors.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: Stack(
            children: [
              InteractiveViewer(
                minScale: 0.5,
                maxScale: 4,
                child: Image.memory(base64Decode(photoBase64)),
              ),
              Positioned(
                top: 8,
                right: 8,
                child: IconButton.filledTonal(
                  onPressed: () => Navigator.pop(ctx),
                  icon: const Icon(Icons.close_rounded),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  String get _clockText => AppDateTime.timeWithSeconds(DateTime.now());

  Future<void> _init() async {
    await _loadBranchContext();
    await _refreshLocation();
    final mocked =
        _position?.isMocked ?? await LocationService.isMockLocationActive();
    if (mounted) setState(() => _mockDetected = mocked);
    await _load();
  }

  Future<void> _loadBranchContext() async {
    final user = await ApiClient.getUser();
    final orgId = user?['organizationId'] as String?;
    if (orgId == null || !RoleAccess.isOrgAdmin(user)) {
      if (mounted) setState(() => _hasMultipleBranches = false);
      return;
    }
    final res = await ApiClient.get('/organizations/$orgId/branches');
    if (!mounted) return;
    if (res.statusCode == 200) {
      final list = jsonDecode(res.body) as List<dynamic>;
      setState(
        () => _hasMultipleBranches = RoleAccess.hasMultipleBranches(list),
      );
    }
  }

  Future<void> _refreshLocation() async {
    try {
      final pos = await LocationService.tryGetCurrentPosition();
      if (!mounted) return;
      setState(() {
        _position = pos;
        _mockDetected = LocationService.isUntrustedMockNullable(pos);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _position = null);
    }
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final res = await ApiClient.get('/app/work-schedule/today');
      final histRes = await ApiClient.get('/app/staff-attendance/my');
      if (!mounted) return;
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        setState(() {
          _schedules = data['schedules'] as List<dynamic>? ?? [];
          _weekSchedules = data['weekSchedules'] as List<dynamic>? ?? [];
          _todayDayOfWeek =
              (data['todayDayOfWeek'] as num?)?.toInt() ??
              (DateTime.now().weekday % 7);
          _todayRecords = data['todayRecords'] as List<dynamic>? ?? [];
          final serverTime = DateTime.tryParse(
            data['serverTime'] as String? ?? '',
          );
          if (serverTime != null) {
            _serverOffset = serverTime.difference(DateTime.now());
          }
          _error = null;
        });
      } else if (res.statusCode == 403) {
        setState(() {
          _schedules = [];
          _weekSchedules = [];
          _error = context.l10n.scheduleNoPermission;
        });
      } else {
        setState(() {
          _error = context.l10n.scheduleLoadFailed('${res.statusCode}');
        });
      }
      if (histRes.statusCode == 200) {
        setState(
          () => _recentHistory = jsonDecode(histRes.body) as List<dynamic>,
        );
      }
    } catch (e) {
      if (!silent && mounted) setState(() => _error = e.toString());
    } finally {
      if (!silent && mounted) setState(() => _loading = false);
    }
  }

  Map<String, dynamic>? get _activeSchedule {
    if (_schedules.isEmpty) return null;
    return _schedules.first as Map<String, dynamic>;
  }

  bool _hasRecord(String scheduleId, String type) {
    return _todayRecords.any(
      (r) =>
          r['scheduleId'] == scheduleId &&
          r['checkType'] == type &&
          r['isVerified'] == true,
    );
  }

  /// Chiqishgacha qolgan vaqt (null — cheklov yo‘q yoki kirish qilinmagan).
  Duration? _checkOutWaitLeft(String scheduleId) {
    DateTime? checkInAt;
    for (final r in _todayRecords) {
      if (r['scheduleId'] == scheduleId &&
          r['checkType'] == 'CHECK_IN' &&
          r['isVerified'] == true) {
        checkInAt = DateTime.tryParse(r['checkedAt'] as String? ?? '');
        break;
      }
    }
    if (checkInAt == null) return null;
    final now = DateTime.now().add(_serverOffset);
    final left = checkInAt.add(_minCheckOutAfterCheckIn).difference(now);
    return left > Duration.zero ? left : null;
  }

  String _formatWait(Duration d) {
    final m = d.inMinutes;
    final s = d.inSeconds % 60;
    return '${AppDateTime.two(m)}:${AppDateTime.two(s)}';
  }

  bool _inRadius(Map<String, dynamic> schedule) {
    if (_position == null) return false;
    final lat = (schedule['locationLat'] as num?)?.toDouble();
    final lng = (schedule['locationLng'] as num?)?.toDouble();
    if (lat == null || lng == null) return false;
    // API bilan bir xil: min 40 m + GPS xatosi (maks +40 m)
    final configured = (schedule['radiusMeters'] as num?)?.toDouble() ?? 50;
    final base = configured < 40 ? 40.0 : configured;
    final accuracy = _position!.accuracy;
    final slack = accuracy.isFinite && accuracy > 0
        ? (accuracy > 40 ? 40.0 : accuracy)
        : 0.0;
    final allowed = base + slack;
    return LocationService.distanceMeters(
          _position!.latitude,
          _position!.longitude,
          lat,
          lng,
        ) <=
        allowed;
  }

  Future<String> _resolveVerifyMethod() async {
    final user = await ApiClient.refreshUser() ?? await ApiClient.getUser();
    final allowFp = user?['authAllowFingerprint'] == true;
    final hasFp = allowFp && await BiometricService.hasFingerprintHardware();
    return hasFp ? 'FINGERPRINT' : 'FACE_ID';
  }

  Future<void> _check(String scheduleId, String checkType) async {
    if (_mockDetected) {
      setState(() => _error = MockLocationException().toString());
      return;
    }
    final l10n = context.l10n;
    final label =
        checkType == 'CHECK_IN' ? l10n.staffCheckIn : l10n.staffCheckOut;
    final method = await _resolveVerifyMethod();
    if (!mounted) return;

    String? photo;
    if (method == 'FACE_ID') {
      photo = await showFaceIdVerifyDialog(
        context: context,
        checkLabel: label,
      );
      if (photo == null || photo.isEmpty || !mounted) return;
    } else {
      try {
        final ok = await BiometricService.authenticateFingerprint(
          reason: l10n.attendanceFingerprintReason(label.toLowerCase()),
        );
        if (!ok || !mounted) return;
      } catch (e) {
        if (!mounted) return;
        setState(() => _error = BiometricService.friendlyError(e));
        return;
      }
    }

    setState(() {
      _checking = true;
      _error = null;
    });
    try {
      final pos = await LocationService.getVerifiedPosition();
      if (mounted) setState(() => _position = pos);
      final res = await ApiClient.post('/app/staff-attendance/check', {
        'scheduleId': scheduleId,
        'checkType': checkType,
        'gpsLat': pos.latitude,
        'gpsLng': pos.longitude,
        'accuracyMeters': pos.accuracy,
        'isMocked': LocationService.isUntrustedMock(pos),
        'verifyMethod': method,
        'photoBase64': ?photo,
      });
      if (res.statusCode != 200 && res.statusCode != 201) {
        final body = jsonDecode(res.body);
        final msg = body['message'];
        final text = msg is String ? msg : (msg is List ? msg.join(', ') : null);
        if (text != null &&
            (text.contains('mos kelmadi') ||
                text.toLowerCase().contains('face does not match') ||
                text.toLowerCase().contains('не совпал'))) {
          throw Exception(l10n.faceMismatch);
        }
        throw Exception(text ?? l10n.error);
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            checkType == 'CHECK_IN'
                ? l10n.checkInRecorded
                : l10n.checkOutRecorded,
            style: TextStyle(color: AppColors.onColor(AppColors.success)),
          ),
          backgroundColor: AppColors.success,
        ),
      );
      await _load();
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  Widget _buildBody() {
    final l10n = context.l10n;
    final schedule = _activeSchedule;
    final checkedIn =
        schedule != null && _hasRecord(schedule['id'] as String, 'CHECK_IN');
    final checkedOut =
        schedule != null && _hasRecord(schedule['id'] as String, 'CHECK_OUT');
    final inZone = schedule != null && _inRadius(schedule);
    final checkOutWait = schedule != null && checkedIn && !checkedOut
        ? _checkOutWaitLeft(schedule['id'] as String)
        : null;
    final canCheckIn =
        schedule != null &&
        !checkedIn &&
        !_mockDetected &&
        inZone &&
        !_checking;
    final canCheckOut =
        schedule != null &&
        checkedIn &&
        !checkedOut &&
        checkOutWait == null &&
        !_mockDetected &&
        inZone &&
        !_checking;

    return RefreshIndicator(
      onRefresh: () async {
        await _refreshLocation();
        await _load();
      },
      color: AppColors.accent,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20),
        children: [
          if (_mockDetected)
            PremiumCard(
              accentColor: AppColors.dangerSoft,
              child: Text(
                l10n.mockLocationDetected,
                style: TextStyle(color: AppColors.danger, height: 1.4),
              ),
            ),
          if (_mockDetected) SizedBox(height: 12),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(_error!, style: TextStyle(color: AppColors.danger)),
            ),
          if (_loading)
            LoadingView(message: l10n.loading)
          else if (schedule == null)
            PremiumCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _weekSchedules.isEmpty
                        ? l10n.scheduleNotAssigned
                        : l10n.notWorkDayToday(
                            l10n.dayFull(_todayDayOfWeek),
                          ),
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 15,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _weekSchedules.isEmpty
                        ? l10n.askDirectorSchedule
                        : l10n.yourWeeklySchedule,
                    style: TextStyle(
                      fontSize: 13,
                      color: AppColors.textMuted,
                      height: 1.4,
                    ),
                  ),
                  if (_weekSchedules.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    ..._weekSchedules.map((raw) {
                      final s = raw as Map<String, dynamic>;
                      final dow = (s['dayOfWeek'] as num?)?.toInt() ?? -1;
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 6),
                        child: Row(
                          children: [
                            SizedBox(
                              width: 110,
                              child: Text(
                                dow >= 0 && dow <= 6
                                    ? l10n.dayFull(dow)
                                    : l10n.dayNumber(dow),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                  fontSize: 13,
                                ),
                              ),
                            ),
                            Text(
                              '${s['startTime']} – ${s['endTime']}',
                              style: TextStyle(
                                fontSize: 13,
                                color: AppColors.textMuted,
                              ),
                            ),
                          ],
                        ),
                      );
                    }),
                  ],
                ],
              ),
            )
          else ...[
            PremiumCard(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _hasMultipleBranches
                              ? (schedule['locationName'] as String? ??
                                    l10n.workplace)
                              : l10n.workSchedule,
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 16,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          _hasMultipleBranches
                              ? l10n.radiusLabel(
                                  (schedule['radiusMeters'] as num?)?.toInt() ??
                                      0,
                                )
                              : '${schedule['startTime']} – ${schedule['endTime']} · ${schedule['radiusMeters']} m',
                          style: TextStyle(
                            fontSize: 13,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  StatusChip(
                    label: inZone ? l10n.allowedZone : l10n.farAway,
                    color: inZone ? AppColors.success : AppColors.warning,
                    bg: inZone ? AppColors.successSoft : AppColors.warningSoft,
                  ),
                ],
              ),
            ),
            SizedBox(height: 28),
            Center(
              child: _checking
                  ? CircularProgressIndicator(color: AppColors.accent)
                  : Column(
                      children: [
                        if (!checkedOut)
                          CheckInCircleButton(
                            label: checkedIn
                                ? l10n.staffCheckOut
                                : l10n.staffCheckIn,
                            timeText: _clockText,
                            icon: checkedIn
                                ? Icons.logout_rounded
                                : Icons.calendar_today_rounded,
                            color: checkedIn
                                ? AppColors.warning
                                : AppColors.success,
                            enabled: checkedIn ? canCheckOut : canCheckIn,
                            onPressed: () => _check(
                              schedule['id'] as String,
                              checkedIn ? 'CHECK_OUT' : 'CHECK_IN',
                            ),
                          ),
                        if (checkOutWait != null) ...[
                          const SizedBox(height: 12),
                          Text(
                            l10n.checkOutAvailableIn(_formatWait(checkOutWait)),
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 13,
                              color: AppColors.textMuted,
                            ),
                          ),
                        ],
                        if (checkedOut)
                          CheckInCircleButton(
                            label: l10n.finishedLabel,
                            timeText: _clockText,
                            icon: Icons.check_circle_rounded,
                            color: AppColors.textMuted,
                            enabled: false,
                          ),
                      ],
                    ),
            ),
            const SizedBox(height: 28),
            if (_todayRecords.isNotEmpty) ...[
              Text(
                l10n.todayRecords,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                  color: AppColors.textMuted,
                  letterSpacing: 0.2,
                ),
              ),
              const SizedBox(height: 8),
              _buildRecordList(
                records: _todayRecords,
                showDate: false,
                l10n: l10n,
              ),
              const SizedBox(height: 20),
            ],
            Text(
              l10n.recentActivity,
              style: TextStyle(
                fontWeight: FontWeight.w700,
                fontSize: 14,
                color: AppColors.textMuted,
                letterSpacing: 0.2,
              ),
            ),
            const SizedBox(height: 8),
            _buildRecordList(
              records: _recentHistory.take(8).toList(),
              showDate: true,
              l10n: l10n,
            ),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => _buildBody();
}

class _AttendanceRecordTile extends StatelessWidget {
  final Map<String, dynamic> record;
  final bool showDate;
  final bool showLocation;
  final String Function(int?) formatDelta;
  final Color Function(int delta, {required bool isCheckIn}) deltaColor;
  final bool Function(int delta, {required bool isCheckIn}) isBadDelta;
  final void Function(String photoBase64) onPhoto;

  const _AttendanceRecordTile({
    required this.record,
    required this.showDate,
    this.showLocation = false,
    required this.formatDelta,
    required this.deltaColor,
    required this.isBadDelta,
    required this.onPhoto,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final isIn = record['checkType'] == 'CHECK_IN';
    final type = isIn ? l10n.staffCheckIn : l10n.staffCheckOut;
    final at = AppDateTime.tryParseLocal(record['checkedAt'] as String?);
    final time = at == null
        ? ''
        : showDate
        ? AppDateTime.dateTime(at)
        : AppDateTime.time(at);
    final delta = (record['scheduleDeltaMinutes'] as num?)?.toInt();
    final loc = record['schedule']?['locationName'] as String? ?? '';
    final photo = record['photoBase64'] as String?;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                type,
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: AppColors.text,
                ),
              ),
              const Spacer(),
              Text(
                time,
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  fontFeatures: const [FontFeature.tabularFigures()],
                  color: AppColors.text,
                ),
              ),
              if (delta != null) ...[
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 6,
                    vertical: 2,
                  ),
                  decoration: BoxDecoration(
                    color:
                        (isBadDelta(delta, isCheckIn: isIn)
                                ? AppColors.danger
                                : AppColors.success)
                            .withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    formatDelta(delta),
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      fontFeatures: const [FontFeature.tabularFigures()],
                      color: deltaColor(delta, isCheckIn: isIn),
                    ),
                  ),
                ),
              ],
              if (photo != null) ...[
                const SizedBox(width: 4),
                InkWell(
                  onTap: () => onPhoto(photo),
                  borderRadius: BorderRadius.circular(8),
                  child: Padding(
                    padding: const EdgeInsets.all(4),
                    child: Icon(
                      Icons.photo_outlined,
                      size: 18,
                      color: AppColors.textMuted,
                    ),
                  ),
                ),
              ] else if (record['verifyMethod'] == 'FINGERPRINT') ...[
                const SizedBox(width: 4),
                Icon(
                  Icons.fingerprint_rounded,
                  size: 18,
                  color: AppColors.textMuted,
                ),
              ],
            ],
          ),
          if (showDate && showLocation && loc.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 3),
              child: Text(
                loc,
                style: TextStyle(fontSize: 11, color: AppColors.textMuted),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
        ],
      ),
    );
  }
}
