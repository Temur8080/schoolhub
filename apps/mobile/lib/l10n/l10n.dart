import 'package:flutter/widgets.dart';

import '../services/app_preferences.dart';
import 'strings_en.dart';
import 'strings_ru.dart';
import 'strings_uz.dart';

class AppLocalizations {
  final String languageCode;

  AppLocalizations(this.languageCode);

  static const supported = ['uz', 'ru', 'en'];

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations) ??
        AppLocalizations('uz');
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  Map<String, String> get _map {
    switch (languageCode) {
      case 'ru':
        return stringsRu;
      case 'en':
        return stringsEn;
      default:
        return stringsUz;
    }
  }

  String t(String key) => _map[key] ?? stringsUz[key] ?? key;

  String tr(String key, Map<String, String> p) {
    var s = t(key);
    p.forEach((k, v) => s = s.replaceAll('{$k}', v));
    return s;
  }

  String get loading => t('loading');
  String get error => t('error');
  String get retry => t('retry');
  String get cancel => t('cancel');
  String get save => t('save');
  String get ok => t('ok');
  String get understood => t('understood');
  String get logout => t('logout');
  String get refresh => t('refresh');
  String get empty => t('empty');
  String get search => t('search');
  String get all => t('all');
  String get history => t('history');
  String get report => t('report');
  String get close => t('close');
  String get som => t('som');

  String get loginTitle => t('loginTitle');
  String get loginHint => t('loginHint');
  String get password => t('password');
  String get signIn => t('signIn');
  String get forgotPassword => t('forgotPassword');
  String get forgotPasswordTitle => t('forgotPasswordTitle');
  String get forgotPasswordBody => t('forgotPasswordBody');
  String get apiOffline => t('apiOffline');
  String get mockGpsWarning => t('mockGpsWarning');
  String get fillLoginPassword => t('fillLoginPassword');

  String get tabHome => t('tabHome');
  String get tabAttendance => t('tabAttendance');
  String get tabStudents => t('tabStudents');
  String get tabFleet => t('tabFleet');
  String get tabCameras => t('tabCameras');
  String get tabLiveLesson => t('tabLiveLesson');
  String get tabProfile => t('tabProfile');
  String get tabAdmin => t('tabAdmin');

  String get titleHome => t('titleHome');
  String get titleAttendance => t('titleAttendance');
  String get titleStudents => t('titleStudents');
  String get titleFleet => t('titleFleet');
  String get titleCameras => t('titleCameras');
  String get titleLiveLesson => t('titleLiveLesson');
  String get titleProfile => t('titleProfile');
  String get titleAdmin => t('titleAdmin');

  String get subtitleAttendance => t('subtitleAttendance');
  String get subtitleStudents => t('subtitleStudents');
  String get subtitleFleet => t('subtitleFleet');
  String get subtitleFleetInstructor => t('subtitleFleetInstructor');
  String get subtitleProfile => t('subtitleProfile');
  String get subtitleCameras => t('subtitleCameras');
  String get subtitleLiveLesson => t('subtitleLiveLesson');
  String get subtitleAdmin => t('subtitleAdmin');

  String get greetMorning => t('greetMorning');
  String get greetDay => t('greetDay');
  String get greetEvening => t('greetEvening');
  String get greetNight => t('greetNight');

  String get sectionAccount => t('sectionAccount');
  String get sectionSettings => t('sectionSettings');
  String get sectionHelp => t('sectionHelp');
  String get personalInfo => t('personalInfo');
  String get editProfile => t('editProfile');
  String get payroll => t('payroll');
  String get payrollSubtitle => t('payrollSubtitle');
  String get referralTitle => t('referralTitle');
  String get referralSubtitle => t('referralSubtitle');
  String get referralAdd => t('referralAdd');
  String get referralEmpty => t('referralEmpty');
  String get referralEmptyHint => t('referralEmptyHint');
  String get referralPassport => t('referralPassport');
  String get referralMedical => t('referralMedical');
  String get referralDocsHint => t('referralDocsHint');
  String get referralPinfl => t('referralPinfl');
  String get referralFormRequired => t('referralFormRequired');
  String get referralCreateFailed => t('referralCreateFailed');
  String get referralCreated => t('referralCreated');
  String get referralDocUploaded => t('referralDocUploaded');
  String get referralDocFailed => t('referralDocFailed');
  String referralBonusAdded(int amount) =>
      tr('referralBonusAdded', {'amount': '$amount'});
  String get studentStatusLead => t('studentStatusLead');
  String get studentStatusEnrolled => t('studentStatusEnrolled');
  String get studentStatusActive => t('studentStatusActive');
  String get studentStatusGraduated => t('studentStatusGraduated');
  String get studentStatusSuspended => t('studentStatusSuspended');
  String get firstName => t('firstName');
  String get lastName => t('lastName');
  String get phone => t('phone');
  String get saving => t('saving');
  String get notifications => t('notifications');
  String get bgGps => t('bgGps');
  String get bgGpsOn => t('bgGpsOn');
  String get bgGpsStarting => t('bgGpsStarting');
  String get bgGpsOff => t('bgGpsOff');
  String get theme => t('theme');
  String get language => t('language');
  String get help => t('help');
  String get helpSubtitle => t('helpSubtitle');
  String get appUpdate => t('appUpdate');
  String appUpdateAvailable(String version) =>
      tr('appUpdateAvailable', {'version': version});
  String appUpdateCurrent(String version) =>
      tr('appUpdateCurrent', {'version': version});
  String get appUpdateOpenStore => t('appUpdateOpenStore');
  String get appUpdateFailed => t('appUpdateFailed');
  String get appUpdateNow => t('appUpdateNow');
  String get appUpdateRequiredTitle => t('appUpdateRequiredTitle');
  String get appUpdateRequiredBody => t('appUpdateRequiredBody');
  String get staff => t('staff');

  String get themeSystem => t('themeSystem');
  String get themeLight => t('themeLight');
  String get themeDark => t('themeDark');

  String get checkIn => t('checkIn');
  String get checkOut => t('checkOut');
  String get weeklyWorkDays => t('weeklyWorkDays');
  String get todayWorkDay => t('todayWorkDay');
  String get todayDayOff => t('todayDayOff');
  String get workDayNamed => t('workDayNamed');
  String get dayOffNamed => t('dayOffNamed');
  String get myCheckInOut => t('myCheckInOut');
  String get present => t('present');
  String get late => t('late');
  String get unmarked => t('unmarked');
  String get inLesson => t('inLesson');
  String get attendanceToday => t('attendanceToday');
  String get indicators => t('indicators');
  String get debtors => t('debtors');
  String get noDebtors => t('noDebtors');
  String get noDebtorsHint => t('noDebtorsHint');
  String get totalDebt => t('totalDebt');
  String get debtor => t('debtor');
  String get students => t('students');
  String get noStudents => t('noStudents');
  String get noStudentsHint => t('noStudentsHint');
  String get map => t('map');
  String get todayStatus => t('todayStatus');
  String get inLessonNow => t('inLessonNow');

  String get netSalary => t('netSalary');
  String get attendance => t('attendanceLabel');
  String get earned => t('earned');
  String get bonus => t('bonus');
  String get fine => t('fine');
  String get latePenalty => t('latePenalty');
  String get bonusesAndFines => t('bonusesAndFines');
  String get noAdjustments => t('noAdjustments');
  String get noAdjustmentsHint => t('noAdjustmentsHint');
  String get salaryPaid => t('salaryPaid');
  String get salaryRemaining => t('salaryRemaining');
  String get salaryStatusPaid => t('salaryStatusPaid');
  String get salaryStatusPartial => t('salaryStatusPartial');
  String get salaryStatusUnpaid => t('salaryStatusUnpaid');
  String salaryPayoutStatusLabel(String? status) {
    switch (status) {
      case 'PAID':
        return salaryStatusPaid;
      case 'PARTIAL':
        return salaryStatusPartial;
      default:
        return salaryStatusUnpaid;
    }
  }

  String get dailyCheckInOut => t('dailyCheckInOut');
  String get noAttendanceRecords => t('noAttendanceRecords');
  String get noAttendanceHint => t('noAttendanceHint');
  String get noHistory => t('noHistory');
  String get noHistoryHint => t('noHistoryHint');
  String get pickMonth => t('pickMonth');
  String get show => t('show');
  String get cameAt => t('cameAt');
  String get leftAt => t('leftAt');
  String get minLate => t('minLate');


  String get pendingTitle => t('pendingTitle');

  String roleLabel(String? role) {
    switch (role) {
      case 'SUPER_ADMIN':
        return t('roleSuperAdmin');
      case 'SUPPORT':
        return t('roleSupport');
      case 'DIRECTOR':
        return t('roleDirector');
      case 'MODERATOR':
        return t('roleModerator');
      case 'REGISTRAR':
        return t('roleRegistrar');
      case 'CLASS_TEACHER':
        return t('roleGroupLeader');
      case 'ACCOUNTANT':
        return t('roleAccountant');
      case 'TEACHER':
        return t('roleTheoryTeacher');
      case 'DRIVER':
        return t('roleInstructor');
      case 'MECHANIC':
        return t('roleMechanic');
      case 'MARKETOLOG':
        return t('roleMarketolog');
      case 'HEAD_TEACHER':
        return t('roleHeadTeacher');
      case 'STUDENT':
        return t('roleStudent');
      case 'PARENT':
        return t('roleParent');
      default:
        return role ?? t('staff');
    }
  }

  String dayShort(int dow) {
    const keys = {
      1: 'dayDu',
      2: 'daySe',
      3: 'dayCho',
      4: 'dayPa',
      5: 'dayJu',
      6: 'daySha',
      0: 'dayYa',
    };
    return t(keys[dow] ?? 'dayDu');
  }

  String dayFull(int dow) {
    const keys = {
      1: 'dayDuFull',
      2: 'daySeFull',
      3: 'dayChoFull',
      4: 'dayPaFull',
      5: 'dayJuFull',
      6: 'dayShaFull',
      0: 'dayYaFull',
    };
    return t(keys[dow] ?? 'dayDuFull');
  }

  String monthShort(int month) {
    const keys = [
      'mYan',
      'mFev',
      'mMar',
      'mApr',
      'mMay',
      'mIyn',
      'mIyl',
      'mAvg',
      'mSen',
      'mOkt',
      'mNoy',
      'mDek',
    ];
    if (month < 1 || month > 12) return '';
    return t(keys[month - 1]);
  }

  String monthFull(int month) {
    const keys = [
      'mYanFull',
      'mFevFull',
      'mMarFull',
      'mAprFull',
      'mMayFull',
      'mIynFull',
      'mIylFull',
      'mAvgFull',
      'mSenFull',
      'mOktFull',
      'mNoyFull',
      'mDekFull',
    ];
    if (month < 1 || month > 12) return '';
    return t(keys[month - 1]);
  }

  String get came => t('came');
  String get left => t('left');
  String get financeTitle => t('financeTitle');
  String get coursePrice => t('coursePrice');
  String get paid => t('paid');
  String get debt => t('debt');
  String get paymentHistory => t('paymentHistory');
  String get noPayments => t('noPayments');
  String get installments => t('installments');
  String get paymentStatus => t('paymentStatus');
  String get noDebt => t('noDebt');
  String get groupStudent => t('groupStudent');
  String get statistics => t('statistics');
  String get lessonsToday => t('lessonsToday');
  String get completed => t('completed');
  String get pending => t('pending');
  String get failed => t('failed');
  String get refunded => t('refunded');

  String get studentsLoadFailed => t('studentsLoadFailed');
  String get sessionExpiredRelogin => t('sessionExpiredRelogin');
  String get branchLabel => t('branchLabel');
  String get branchAll => t('branchAll');
  String get branchAllHint => t('branchAllHint');
  String get branchSwitchTitle => t('branchSwitchTitle');
  String get branchSwitchHint => t('branchSwitchHint');
  String get instructorDriveTitle => t('instructorDriveTitle');
  String get instructorNoVehicle => t('instructorNoVehicle');
  String get instructorOpenFleet => t('instructorOpenFleet');
  String get instructorSpeedNow => t('instructorSpeedNow');
  String get instructorDailyKm => t('instructorDailyKm');
  String get instructorSpeeding => t('instructorSpeeding');
  String get instructorTimes => t('instructorTimes');
  String get instructorRoute => t('instructorRoute');
  String instructorRouteProgress({
    required String pct,
    required String total,
    required String left,
  }) =>
      tr('instructorRouteProgress', {'pct': pct, 'total': total, 'left': left});
  String get instructorFuelTitle => t('instructorFuelTitle');
  String instructorFuelRemaining({required String km}) =>
      tr('instructorFuelRemaining', {'km': km});
  String get instructorFuelAllowed => t('instructorFuelAllowed');
  String get checkInOutAtAttendance => t('checkInOutAtAttendance');
  String get todayDayOffLong => t('todayDayOffLong');
  String get weeklyScheduleAtAttendance => t('weeklyScheduleAtAttendance');
  String get activeStudents => t('activeStudents');
  String get groups => t('groups');
  String get newEnrollment => t('newEnrollment');
  String get monthShortLabel => t('monthShort');
  String get monthLabel => t('monthLabel');
  String get yearLabel => t('yearLabel');
  String get monthlyRevenue => t('monthlyRevenue');
  String get testPassRate => t('testPassRate');
  String get studentsBreakdown => t('studentsBreakdown');
  String get totalLabel => t('totalLabel');
  String get otherLabel => t('otherLabel');
  String get enrollmentTrend => t('enrollmentTrend');
  String get last6Months => t('last6Months');
  String get staffAttendance => t('staffAttendance');
  String get atWork => t('atWork');
  String get atWorkLabel => t('atWorkLabel');
  String get leftWork => t('leftWork');
  String get absentStaff => t('absentStaff');
  String get noStatisticsYet => t('noStatisticsYet');
  String get noStatisticsHint => t('noStatisticsHint');
  String get presentAbsentChart => t('presentAbsentChart');
  String get studentCount => t('studentCount');
  String get unmarkedShort => t('unmarkedShort');
  String debtColon(String amount) => tr('debtColon', {'amount': amount});
  String debtInline(String amount) => tr('debtInline', {'amount': amount});
  String get student => t('student');
  String get listNotOpened => t('listNotOpened');
  String get noStudentsOrg => t('noStudentsOrg');
  String get noStudentsOrgHint => t('noStudentsOrgHint');
  String get noGroup => t('noGroup');
  String get instructorWorkload => t('instructorWorkload');
  String dataLoadFailed(String code) => tr('dataLoadFailed', {'code': code});
  String get noPaymentsRecorded => t('noPaymentsRecorded');
  String installmentDue(String date, String status) =>
      tr('installmentDue', {'date': date, 'status': status});
  String get payCash => t('payCash');
  String get payCard => t('payCard');
  String get payPayme => t('payPayme');
  String get payClick => t('payClick');
  String get payUzum => t('payUzum');
  String get payUzumNasiya => t('payUzumNasiya');
  String get payApelsin => t('payApelsin');
  String get statusActive => t('statusActive');
  String get statusGraduated => t('statusGraduated');
  String get statusDropped => t('statusDropped');
  String get baseSalaryPrefix => t('baseSalaryPrefix');
  String get attendedLabel => t('attendedLabel');
  String get attendedDays => t('attendedDays');
  String get absentDays => t('absentDays');
  String historyLine(String attended, String expected, String bonus) => tr(
    'historyLine',
    {'attended': attended, 'expected': expected, 'bonus': bonus},
  );
  String reportLoadFailed(String code) =>
      tr('reportLoadFailed', {'code': code});
  String get noRecordsYet => t('noRecordsYet');
  String get scheduleNoPermission => t('scheduleNoPermission');
  String scheduleLoadFailed(String code) =>
      tr('scheduleLoadFailed', {'code': code});
  String get staffCheckIn => t('staffCheckIn');
  String get staffCheckOut => t('staffCheckOut');
  String attendanceFingerprintReason(String action) =>
      tr('attendanceFingerprintReason', {'action': action});
  String get checkInRecorded => t('checkInRecorded');
  String get checkOutRecorded => t('checkOutRecorded');
  String checkOutAvailableIn(String time) =>
      tr('checkOutAvailableIn', {'time': time});
  String get mockLocationDetected => t('mockLocationDetected');
  String get scheduleNotAssigned => t('scheduleNotAssigned');
  String notWorkDayToday(String day) => tr('notWorkDayToday', {'day': day});
  String get askDirectorSchedule => t('askDirectorSchedule');
  String get yourWeeklySchedule => t('yourWeeklySchedule');
  String dayNumber(int n) => tr('dayNumber', {'n': '$n'});
  String get workplace => t('workplace');
  String get workSchedule => t('workSchedule');
  String radiusLabel(int n) => tr('radiusLabel', {'n': '$n'});
  String get allowedZone => t('allowedZone');
  String get farAway => t('farAway');
  String get finishedLabel => t('finishedLabel');
  String get todayRecords => t('todayRecords');
  String get recentActivity => t('recentActivity');
  String get gpsStatusReady => t('gpsStatusReady');
  String get gpsStatusLocationDisabled => t('gpsStatusLocationDisabled');
  String get gpsStatusPermissionDenied => t('gpsStatusPermissionDenied');
  String get gpsStatusPermissionForever => t('gpsStatusPermissionForever');
  String get gpsStatusNotificationDenied => t('gpsStatusNotificationDenied');
  String get gpsStatusMock => t('gpsStatusMock');
  String get gpsStatusFailed => t('gpsStatusFailed');
  String get pendingSubtitle => t('pendingSubtitle');
  String get pendingSentBody => t('pendingSentBody');
  String get pendingRejected => t('pendingRejected');
  String get statusCheckFailed => t('statusCheckFailed');
  String get statusChecking => t('statusChecking');
  String get attendanceSaveFailed => t('attendanceSaveFailed');
  String get liveStatus => t('liveStatus');
  String get staleStatus => t('staleStatus');
  String get pausedStatus => t('pausedStatus');
  String get offlineStatus => t('offlineStatus');
  String get excused => t('excused');
  String get vehicle => t('vehicle');


  String formatMoney(dynamic v) {
    final n = v is num ? v.toDouble() : double.tryParse('$v') ?? 0;
    return '${n.toStringAsFixed(0).replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+(?!\d))'), (m) => '${m[1]} ')} $som';
  }

  String paymentStatusLabel(String? s) {
    switch (s) {
      case 'COMPLETED':
        return completed;
      case 'PENDING':
        return pending;
      case 'FAILED':
        return failed;
      case 'REFUNDED':
        return refunded;
      default:
        return s ?? '—';
    }
  }

  String providerLabel(String? p) {
    switch (p) {
      case 'CASH':
        return payCash;
      case 'CARD':
        return payCard;
      case 'PAYME':
        return payPayme;
      case 'CLICK':
        return payClick;
      case 'UZUM':
        return payUzum;
      case 'UZUM_NASIYA':
        return payUzumNasiya;
      case 'APELSIN':
        return payApelsin;
      default:
        return p ?? '—';
    }
  }

  String studentStatusLabel(String? status) {
    switch (status) {
      case 'ACTIVE':
      case 'ENROLLED':
        return statusActive;
      case 'GRADUATED':
        return statusGraduated;
      case 'DROPPED':
        return statusDropped;
      case 'LEAD':
        return studentStatusLead;
      case 'SUSPENDED':
        return studentStatusSuspended;
      default:
        return status ?? '';
    }
  }

  String attendanceStatusLabel(String? status, {bool inLessonNow = false}) {
    if (inLessonNow) return inLesson;
    switch (status) {
      case 'PRESENT':
        return checkIn;
      case 'ABSENT':
        return checkOut;
      case 'LATE':
        return late;
      case 'EXCUSED':
        return excused;
      default:
        return unmarked;
    }
  }

  String gpsReadyStatusMessage(String status) {
    switch (status) {
      case 'ready':
        return gpsStatusReady;
      case 'locationServiceDisabled':
        return gpsStatusLocationDisabled;
      case 'permissionDenied':
        return gpsStatusPermissionDenied;
      case 'permissionForever':
        return gpsStatusPermissionForever;
      case 'notificationDenied':
        return gpsStatusNotificationDenied;
      case 'mockLocation':
        return gpsStatusMock;
      default:
        return gpsStatusFailed;
    }
  }

  String liveGpsStatusLabel(String status) {
    switch (status) {
      case 'FRESH':
        return liveStatus;
      case 'STALE':
        return staleStatus;
      case 'PAUSED':
        return pausedStatus;
      default:
        return offlineStatus;
    }
  }

  String get studentTabHome => t('studentTabHome');
  String get studentTabLessons => t('studentTabLessons');
  String get studentTitleLessons => t('studentTitleLessons');
  String get studentSubtitleLessons => t('studentSubtitleLessons');
  String get studentSubtitleProfile => t('studentSubtitleProfile');
  String get studentHomeSubtitle => t('studentHomeSubtitle');
  String get studentChartAttendance => t('studentChartAttendance');
  String get studentChartWeek => t('studentChartWeek');
  String get studentUpcomingEmpty => t('studentUpcomingEmpty');
  String get studentHomeOverdue => t('studentHomeOverdue');
  String weekdayShort(int weekday) {
    switch (weekday) {
      case DateTime.monday:
        return t('wdMon');
      case DateTime.tuesday:
        return t('wdTue');
      case DateTime.wednesday:
        return t('wdWed');
      case DateTime.thursday:
        return t('wdThu');
      case DateTime.friday:
        return t('wdFri');
      case DateTime.saturday:
        return t('wdSat');
      default:
        return t('wdSun');
    }
  }
  String get studentGreetingHello => t('studentGreetingHello');
  String get studentNextLesson => t('studentNextLesson');
  String get studentMyDocuments => t('studentMyDocuments');
  String get studentDocumentsSubtitle => t('studentDocumentsSubtitle');
  String get studentPayments => t('studentPayments');
  String get studentPaymentsSubtitle => t('studentPaymentsSubtitle');
  String get studentPaymentHistorySubtitle =>
      t('studentPaymentHistorySubtitle');
  String get studentLogoutSubtitle => t('studentLogoutSubtitle');
  String get parentHomeSubtitle => t('parentHomeSubtitle');
  String get parentNoChildren => t('parentNoChildren');
  String get parentNoChildrenHint => t('parentNoChildrenHint');
  String get parentTodayLessons => t('parentTodayLessons');
  String get parentNoLessonsToday => t('parentNoLessonsToday');
  String get parentAttendanceYear => t('parentAttendanceYear');
  String get parentAbsences => t('parentAbsences');
  String get parentNoDebt => t('parentNoDebt');
  String get parentFinanceSubtitle => t('parentFinanceSubtitle');
  String get parentPaymentsHistory => t('parentPaymentsHistory');

  String studentGreetingHelloName(String name) =>
      tr('studentGreetingHelloName', {'name': name});



  String get timetableTitle => t('timetableTitle');
  String get timetableSubtitle => t('timetableSubtitle');
  String get timetableEmptyDay => t('timetableEmptyDay');
  String get timetableNoClass => t('timetableNoClass');
  String get timetableNoYear => t('timetableNoYear');
  String get timetableNoTeacher => t('timetableNoTeacher');
  String get timetableNow => t('timetableNow');
  String get timetableMyLessons => t('timetableMyLessons');
  String get gradesTitle => t('gradesTitle');
  String get gradesSubtitle => t('gradesSubtitle');
  String get gradesAverage => t('gradesAverage');
  String get gradesYear => t('gradesYear');
  String get gradesEmpty => t('gradesEmpty');
  String get gradeControlWork => t('gradeControlWork');
  String get gradeLabel => t('gradeLabel');
  String gradesTermShort(int n) => tr('gradesTermShort', {'n': '$n'});
  String get adminGradeLevelLabel => t('adminGradeLevelLabel');
  String get adminLetterLabel => t('adminLetterLabel');
  String get attTitle => t('attTitle');
  String get attSubtitle => t('attSubtitle');
  String get attNoLessons => t('attNoLessons');
  String get attNotMarked => t('attNotMarked');
  String get attUpcoming => t('attUpcoming');
  String get attPresent => t('attPresent');
  String get attLate => t('attLate');
  String get attAbsent => t('attAbsent');
  String get attExcused => t('attExcused');
  String get attAllPresent => t('attAllPresent');
  String get attTopic => t('attTopic');
  String get attNote => t('attNote');
  String get attSaved => t('attSaved');
  String get attNoPermission => t('attNoPermission');
  String get attNoStudents => t('attNoStudents');
  String get attRate => t('attRate');
  String get attLast30 => t('attLast30');
  String get attYear => t('attYear');
  String get attHistoryEmpty => t('attHistoryEmpty');
  String attLocked(int days) => tr('attLocked', {'days': '$days'});
  String attCame(int came, int total) => tr('attCame', {'came': '$came', 'total': '$total'});
  String attAbsentN(int n) => tr('attAbsentN', {'n': '$n'});
  String attPeriod(int n) => tr('attPeriod', {'n': '$n'});
  String get lessonLoadFailed => t('lessonLoadFailed');
  String get lessonCommentHint => t('lessonCommentHint');
  String get lessonRateThanks => t('lessonRateThanks');
  String get lessonRateFailed => t('lessonRateFailed');


  String get docPassport => t('docPassport');
  String get docPassportHint => t('docPassportHint');
  String get docMedical086 => t('docMedical086');
  String get docMedical086Hint => t('docMedical086Hint');
  String get docPickImage => t('docPickImage');
  String get docTakePhoto => t('docTakePhoto');
  String get docPickGallery => t('docPickGallery');
  String get docSaved => t('docSaved');
  String get docUploadError => t('docUploadError');
  String get docOpenFailed => t('docOpenFailed');
  String get docFallbackName => t('docFallbackName');
  String get docTitle => t('docTitle');
  String get docSubtitle => t('docSubtitle');
  String get docQualityHint => t('docQualityHint');
  String get docNotUploaded => t('docNotUploaded');
  String get docUploaded => t('docUploaded');
  String get docChooseImage => t('docChooseImage');
  String get docReplace => t('docReplace');
  String get docView => t('docView');
  String get docUploading => t('docUploading');
  String get docUpload => t('docUpload');

  String docUploadErrorDetail(String error) =>
      tr('docUploadErrorDetail', {'error': error});

  String get bookingNotRated => t('bookingNotRated');
  String get bookingConfirm => t('bookingConfirm');
  String get bookingSubmitRating => t('bookingSubmitRating');


  String bookingStatusLabel(String status) {
    switch (status) {
      case 'COMPLETED':
        return t('bookingStatusCompleted');
      case 'CANCELLED':
        return t('bookingStatusCancelled');
      case 'PENDING':
        return t('bookingStatusPending');
      default:
        return t('bookingStatusConfirmed');
    }
  }

  String formatBookingDate(DateTime value) {
    final local = value.toLocal();
    return '${local.day}-${monthFull(local.month)}, ${local.year}';
  }

  String get fleetOrgNotFound => t('fleetOrgNotFound');
  String get fleetLoadFailed => t('fleetLoadFailed');
  String get fleetRoute => t('fleetRoute');
  String get fleetSaveFailed => t('fleetSaveFailed');
  String get fleetSaving => t('fleetSaving');
  String get fleetDelete => t('fleetDelete');
  String get fleetGpsOff => t('fleetGpsOff');
  String get fleetGpsActive => t('fleetGpsActive');
  String get fleetPhone => t('fleetPhone');
  String get fleetOffline => t('fleetOffline');

  String get fleetMapLoadFailed => t('fleetMapLoadFailed');
  String get fleetMapPreparing => t('fleetMapPreparing');
  String get fleetMapNow => t('fleetMapNow');
  String get fleetMapPhoneGps => t('fleetMapPhoneGps');
  String get fleetMapLastSignal => t('fleetMapLastSignal');
  String get fleetMapSpeed => t('fleetMapSpeed');
  String get fleetMapSource => t('fleetMapSource');
  String get fleetMapSourceMobile => t('fleetMapSourceMobile');
  String get fleetMapSourceVehicle => t('fleetMapSourceVehicle');
  String get fleetMapSourceAttendance => t('fleetMapSourceAttendance');
  String get fleetMapSourceOffice => t('fleetMapSourceOffice');
  String get fleetMapFuel => t('fleetMapFuel');
  String get fleetMapPractice => t('fleetMapPractice');
  String get fleetMapStudentsSection => t('fleetMapStudentsSection');
  String get fleetMapVehiclesSection => t('fleetMapVehiclesSection');
  String get fleetMapNoGps => t('fleetMapNoGps');
  String get fleetMapGpsOff => t('fleetMapGpsOff');
  String get fleetMapStaffSection => t('fleetMapStaffSection');
  String get fleetMapLiveActive => t('fleetMapLiveActive');
  String get fleetMapTrackingPaused => t('fleetMapTrackingPaused');

  String fleetMapMinutesAgo(int n) => tr('fleetMapMinutesAgo', {'n': '$n'});
  String fleetMapHoursAgo(int n) => tr('fleetMapHoursAgo', {'n': '$n'});
  String fleetMapSpeedValue(num n) => tr('fleetMapSpeedValue', {'n': '$n'});
  String fleetMapLiveAt(String time) => tr('fleetMapLiveAt', {'time': time});
  String fleetMapCount(int vehicles, int staff) =>
      tr('fleetMapCount', {'vehicles': '$vehicles', 'staff': '$staff'});

  String fleetMapSourceLabel(String source) {
    switch (source) {
      case 'mobile':
        return fleetMapSourceMobile;
      case 'vehicle':
        return fleetMapSourceVehicle;
      case 'attendance':
        return fleetMapSourceAttendance;
      case 'office':
        return fleetMapSourceOffice;
      default:
        return source;
    }
  }

  String get onboardingTitle => t('onboardingTitle');
  String get onboardingSubtitle => t('onboardingSubtitle');
  String get onboardingSessionExpired => t('onboardingSessionExpired');
  String get onboardingNoPermission => t('onboardingNoPermission');
  String get onboardingFaceCheck => t('onboardingFaceCheck');
  String get onboardingLoadingData => t('onboardingLoadingData');
  String get onboardingFaceReady => t('onboardingFaceReady');
  String get onboardingFaceHint => t('onboardingFaceHint');
  String get onboardingFaceRequired => t('onboardingFaceRequired');
  String get faceMismatch => t('faceMismatch');
  String get onboardingRetakeFace => t('onboardingRetakeFace');
  String get onboardingCaptureFace => t('onboardingCaptureFace');
  String get onboardingPersonalInfo => t('onboardingPersonalInfo');
  String get onboardingFirstName => t('onboardingFirstName');
  String get onboardingLastName => t('onboardingLastName');
  String get onboardingMiddleName => t('onboardingMiddleName');
  String get onboardingPhone => t('onboardingPhone');
  String get onboardingPassportInfo => t('onboardingPassportInfo');
  String get onboardingPassportSeries => t('onboardingPassportSeries');
  String get onboardingPassportNumber => t('onboardingPassportNumber');
  String get onboardingSubmitting => t('onboardingSubmitting');
  String get onboardingSubmit => t('onboardingSubmit');
  String get onboardingReLogin => t('onboardingReLogin');

  String onboardingServerError(int code, String hint) =>
      tr('onboardingServerError', {'code': '$code', 'hint': hint});
  String onboardingConnectionFailed(String hint, String detail) =>
      tr('onboardingConnectionFailed', {'hint': hint, 'detail': detail});

  String get profileEditSubtitle => t('profileEditSubtitle');
  String get profileViewSubtitle => t('profileViewSubtitle');
  String get profilePhotoChangeHint => t('profilePhotoChangeHint');
  String get profilePhotoLabel => t('profilePhotoLabel');
  String get profileLogin => t('profileLogin');
  String get profileRoleLabel => t('profileRoleLabel');
  String get profileFieldFirstName => t('profileFieldFirstName');
  String get profileFieldLastName => t('profileFieldLastName');
  String get profileFieldMiddleName => t('profileFieldMiddleName');
  String get profileFieldPhone => t('profileFieldPhone');
  String get profileFieldPassportSeries => t('profileFieldPassportSeries');
  String get profileFieldPassportNumber => t('profileFieldPassportNumber');
  String get profileEditApprovedOnly => t('profileEditApprovedOnly');
  String get profileSecuritySection => t('profileSecuritySection');
  String get profileFaceAttendance => t('profileFaceAttendance');
  String get profileFingerprint => t('profileFingerprint');
  String get profileEnrolled => t('profileEnrolled');
  String get profileNotEnrolled => t('profileNotEnrolled');
  String get profileConnectAction => t('profileConnectAction');
  String get profilePhotoSaveFailed => t('profilePhotoSaveFailed');
  String get profilePhotoRemoved => t('profilePhotoRemoved');
  String get profilePickFaceAttendance => t('profilePickFaceAttendance');
  String get profileRemovePhoto => t('profileRemovePhoto');
  String get profileDataSaved => t('profileDataSaved');
  String get profileFaceSavedUnlock => t('profileFaceSavedUnlock');
  String get profileFingerprintEnrollReason =>
      t('profileFingerprintEnrollReason');
  String get profileFingerprintLinked => t('profileFingerprintLinked');

  String get notifySubtitle => t('notifySubtitle');
  String get notifyFleetTitle => t('notifyFleetTitle');
  String get notifyFleetSubtitle => t('notifyFleetSubtitle');
  String get notifyAttendanceTitle => t('notifyAttendanceTitle');
  String get notifyAttendanceSubtitle => t('notifyAttendanceSubtitle');
  String get notifyTasksTitle => t('notifyTasksTitle');
  String get notifyTasksSubtitle => t('notifyTasksSubtitle');
  String get notifySavedOnDevice => t('notifySavedOnDevice');
  String get notifySummaryAll => t('notifySummaryAll');
  String get notifySummaryOff => t('notifySummaryOff');
  String get notifySummaryPartial => t('notifySummaryPartial');
  String get notifyPrefsTitle => t('notifyPrefsTitle');
  String get notificationsInbox => t('notificationsInbox');
  String get notificationsInboxSubtitle => t('notificationsInboxSubtitle');
  String get notificationsEmpty => t('notificationsEmpty');
  String get notificationsEmptyHint => t('notificationsEmptyHint');
  String get notificationsLoadFailed => t('notificationsLoadFailed');
  String get notificationsNoAccess => t('notificationsNoAccess');
  String get notificationsMarkAllRead => t('notificationsMarkAllRead');
  String get notificationsMarkedAll => t('notificationsMarkedAll');
  String get notificationsMarkFailed => t('notificationsMarkFailed');
  String get notificationsInboxUnavailable =>
      t('notificationsInboxUnavailable');

  String notificationsUnreadCount(int count) =>
      tr('notificationsUnreadCount', {'count': '$count'});

  String notificationsSummary({
    required bool fleet,
    required bool attendance,
    required bool tasks,
  }) {
    if (fleet && attendance && tasks) return notifySummaryAll;
    if (!fleet && !attendance && !tasks) return notifySummaryOff;
    return notifySummaryPartial;
  }

  String themeDescription(AppThemeMode mode) {
    switch (mode) {
      case AppThemeMode.system:
        return t('themeDescSystem');
      case AppThemeMode.light:
        return t('themeDescLight');
      case AppThemeMode.dark:
        return t('themeDescDark');
    }
  }

  String get helpFaqSubtitle => t('helpFaqSubtitle');
  String get helpFaq1Title => t('helpFaq1Title');
  String get helpFaq1Body => t('helpFaq1Body');
  String get helpFaq2Title => t('helpFaq2Title');
  String get helpFaq2Body => t('helpFaq2Body');
  String get helpFaq3Title => t('helpFaq3Title');
  String get helpFaq3Body => t('helpFaq3Body');
  String get helpSupport => t('helpSupport');

  String helpAppVersion(String version) =>
      tr('helpAppVersion', {'version': version});

  String get paymentFinanceLoadFailed => t('paymentFinanceLoadFailed');
  String get paymentInitFailed => t('paymentInitFailed');
  String get paymentLinkFailed => t('paymentLinkFailed');
  String get paymentBrowserFailed => t('paymentBrowserFailed');
  String get paymentNasiyaTitle => t('paymentNasiyaTitle');
  String get paymentNasiyaConfirmBody => t('paymentNasiyaConfirmBody');
  String get paymentLater => t('paymentLater');
  String get paymentNasiyaConfirmed => t('paymentNasiyaConfirmed');
  String get paymentNasiyaPending => t('paymentNasiyaPending');
  String get paymentRefreshHint => t('paymentRefreshHint');
  String get paymentInstallmentPeriod => t('paymentInstallmentPeriod');
  String get paymentAutoTariff => t('paymentAutoTariff');
  String get paymentOnlinePay => t('paymentOnlinePay');
  String get paymentOnlinePayHint => t('paymentOnlinePayHint');
  String get paymentOpening => t('paymentOpening');
  String get paymentNasiyaButton => t('paymentNasiyaButton');
  String get paymentNoPaymentsSubtitle => t('paymentNoPaymentsSubtitle');
  String get paymentUzumCheckout => t('paymentUzumCheckout');

  String paymentMonths(int n) => tr('paymentMonths', {'n': '$n'});

  String get fleetTabAlerts => t('fleetTabAlerts');
  String get fleetTabManage => t('fleetTabManage');

  String get deleteAction => t('deleteAction');
  String get mechanicFleetTitle => t('mechanicFleetTitle');
  String get mechanicFleetSubtitle => t('mechanicFleetSubtitle');
  String get mechanicHomeServiceHint => t('mechanicHomeServiceHint');
  String get mechanicHomeAttendanceHint => t('mechanicHomeAttendanceHint');
  String get mechanicTabVehicles => t('mechanicTabVehicles');
  String get mechanicTabService => t('mechanicTabService');
  String get mechanicAddVehicle => t('mechanicAddVehicle');
  String get mechanicEditVehicle => t('mechanicEditVehicle');
  String get mechanicAddService => t('mechanicAddService');
  String get mechanicDeleteVehicle => t('mechanicDeleteVehicle');
  String get mechanicDeleteService => t('mechanicDeleteService');
  String mechanicDeleteConfirm(String plate) =>
      tr('mechanicDeleteConfirm', {'plate': plate});
  String get mechanicPlateRequired => t('mechanicPlateRequired');
  String get mechanicBrand => t('mechanicBrand');
  String get mechanicModel => t('mechanicModel');
  String get mechanicStudentCapacity => t('mechanicStudentCapacity');
  String get mechanicStatus => t('mechanicStatus');
  String get mechanicStatusActive => t('mechanicStatusActive');
  String get mechanicStatusMaintenance => t('mechanicStatusMaintenance');
  String get mechanicStatusInactive => t('mechanicStatusInactive');
  String get mechanicMileage => t('mechanicMileage');
  String get mechanicAssignInstructor => t('mechanicAssignInstructor');
  String get mechanicAssignRoute => t('mechanicAssignRoute');
  String get mechanicUnassigned => t('mechanicUnassigned');
  String get mechanicAssignShort => t('mechanicAssignShort');
  String get mechanicServiceShort => t('mechanicServiceShort');
  String get mechanicMarkMaintenance => t('mechanicMarkMaintenance');
  String get mechanicMarkActive => t('mechanicMarkActive');
  String get mechanicVehicle => t('mechanicVehicle');
  String get mechanicServiceKind => t('mechanicServiceKind');
  String get mechanicServiceTitle => t('mechanicServiceTitle');
  String get mechanicServiceNote => t('mechanicServiceNote');
  String get mechanicCost => t('mechanicCost');
  String get mechanicLiters => t('mechanicLiters');
  String get mechanicFuelLevel => t('mechanicFuelLevel');
  String get mechanicKindFuel => t('mechanicKindFuel');
  String get mechanicKindMileage => t('mechanicKindMileage');
  String get mechanicKindRepair => t('mechanicKindRepair');
  String get mechanicKindMaintenance => t('mechanicKindMaintenance');
  String get mechanicKindInspection => t('mechanicKindInspection');
  String get mechanicKindOther => t('mechanicKindOther');
  String get mechanicSearchHint => t('mechanicSearchHint');
  String get mechanicNoVehicles => t('mechanicNoVehicles');
  String get mechanicNoServiceRecords => t('mechanicNoServiceRecords');
  String get mechanicFilterVehicle => t('mechanicFilterVehicle');
  String get mechanicAllVehicles => t('mechanicAllVehicles');
  String mechanicServiceTotalCost(String amount) =>
      tr('mechanicServiceTotalCost', {'amount': amount});
  String mechanicKpiTotal(Object n) => tr('mechanicKpiTotal', {'n': '$n'});
  String mechanicKpiActive(Object n) => tr('mechanicKpiActive', {'n': '$n'});
  String mechanicKpiMaintenance(Object n) =>
      tr('mechanicKpiMaintenance', {'n': '$n'});
  String mechanicKpiAssigned(Object n) =>
      tr('mechanicKpiAssigned', {'n': '$n'});
  String get mechanicSaved => t('mechanicSaved');
  String get mechanicDeleted => t('mechanicDeleted');
  String get mechanicSaveFailed => t('mechanicSaveFailed');

  String get mechanicDepartureTitle => t('mechanicDepartureTitle');
  String get mechanicDepartureSubtitle => t('mechanicDepartureSubtitle');

  String fleetTabLabel(String id) {
    switch (id) {
      case 'live':
        return liveStatus;
      case 'fuel':
        return fleetMapFuel;
      case 'alerts':
        return fleetTabAlerts;
      case 'manage':
        return fleetTabManage;
      default:
        return id;
    }
  }



  String get errorLoadFailedTitle => t('errorLoadFailedTitle');
  String get errorNetworkRetryHint => t('errorNetworkRetryHint');

  String get faceBarrierLabel => t('faceBarrierLabel');
  String get faceHintPlaceInCircle => t('faceHintPlaceInCircle');
  String get faceCameraOpening => t('faceCameraOpening');
  String get faceCameraNotFound => t('faceCameraNotFound');
  String get faceHintAutoCapture => t('faceHintAutoCapture');
  String get faceCameraPermissionError => t('faceCameraPermissionError');
  String get faceReopenCamera => t('faceReopenCamera');
  String get faceCapturingPhoto => t('faceCapturingPhoto');
  String get faceNotFound => t('faceNotFound');
  String get faceTooSmall => t('faceTooSmall');
  String get faceNotCentered => t('faceNotCentered');
  String get faceTurnToCamera => t('faceTurnToCamera');
  String get faceMultiple => t('faceMultiple');
  String get faceCapturingFace => t('faceCapturingFace');
  String get faceConfirmUnlock => t('faceConfirmUnlock');
  String get faceVerifyCancelled => t('faceVerifyCancelled');
  String get faceAutoCaptureNote => t('faceAutoCaptureNote');
  String get faceManualCapture => t('faceManualCapture');

  String faceDetectedProgress(int pct) =>
      tr('faceDetectedProgress', {'pct': '$pct'});
  String faceVerifyReason(String action) =>
      tr('faceVerifyReason', {'action': action});

  String get fleetFuelNewLocation => t('fleetFuelNewLocation');
  String get fleetFuelEditLocation => t('fleetFuelEditLocation');
  String get fleetFuelNameRequired => t('fleetFuelNameRequired');
  String get fleetFuelAddress => t('fleetFuelAddress');
  String get fleetFuelRadius => t('fleetFuelRadius');
  String get fleetFuelCurrentLocation => t('fleetFuelCurrentLocation');
  String get fleetFuelLoading => t('fleetFuelLoading');
  String get fleetFuelAddLocation => t('fleetFuelAddLocation');
  String get fleetFuelEmpty => t('fleetFuelEmpty');
  String get fleetFuelPlace => t('fleetFuelPlace');
  String get fleetFuelDeleted => t('fleetFuelDeleted');
  String get edit => t('edit');

  String fleetFuelCoords(String lat, String lng) =>
      tr('fleetFuelCoords', {'lat': lat, 'lng': lng});
  String fleetFuelRadiusValue(Object n) =>
      tr('fleetFuelRadiusValue', {'n': '$n'});
  String fleetFuelDeleteConfirm(String name) =>
      tr('fleetFuelDeleteConfirm', {'name': name});
  String fleetFuelDeleteFailedStatus(Object code) =>
      tr('fleetFuelDeleteFailedStatus', {'code': '$code'});
  String fleetFuelTodayVisits(Object n) =>
      tr('fleetFuelTodayVisits', {'n': '$n'});
  String get fleetFuelVisitsTitle => t('fleetFuelVisitsTitle');
  String get fleetFuelVisitsHint => t('fleetFuelVisitsHint');
  String get fleetFuelVisitsEmpty => t('fleetFuelVisitsEmpty');
  String fleetFuelVisitTimes(Object n) =>
      tr('fleetFuelVisitTimes', {'n': '$n'});
  String fleetFuelUniqueVehicles(Object n) =>
      tr('fleetFuelUniqueVehicles', {'n': '$n'});
  String fleetFuelTotalVisits(Object n) =>
      tr('fleetFuelTotalVisits', {'n': '$n'});
  String fleetFuelLastEntered(String time) =>
      tr('fleetFuelLastEntered', {'time': time});
  String get fleetFuelNoInstructor => t('fleetFuelNoInstructor');
  String get fleetFuelDate => t('fleetFuelDate');
  String get fleetFuelVisitsLoading => t('fleetFuelVisitsLoading');

  String get fleetNoPermission => t('fleetNoPermission');
  String get fleetAlertOffRoute => t('fleetAlertOffRoute');
  String get fleetAlertPersonalUse => t('fleetAlertPersonalUse');
  String get fleetAlertSpeeding => t('fleetAlertSpeeding');
  String get fleetAlertDeviceOffline => t('fleetAlertDeviceOffline');
  String get fleetAlertGeofenceExit => t('fleetAlertGeofenceExit');
  String get fleetAlertDefault => t('fleetAlertDefault');
  String get fleetAlertsLoading => t('fleetAlertsLoading');
  String get fleetAlertsNone => t('fleetAlertsNone');
  String get fleetAlertsAllGood => t('fleetAlertsAllGood');
  String get fleetAlertResolved => t('fleetAlertResolved');

  String fleetAlertsOpenCount(int n) => tr('fleetAlertsOpenCount', {'n': '$n'});

  String fleetAlertLabel(String? type) {
    switch (type) {
      case 'OFF_ROUTE':
        return fleetAlertOffRoute;
      case 'PERSONAL_USE':
        return fleetAlertPersonalUse;
      case 'SPEEDING':
        return fleetAlertSpeeding;
      case 'DEVICE_OFFLINE':
        return fleetAlertDeviceOffline;
      case 'GEOFENCE_EXIT':
        return fleetAlertGeofenceExit;
      default:
        return type ?? fleetAlertDefault;
    }
  }

  String get camerasTitle => t('camerasTitle');
  String get camerasEmpty => t('camerasEmpty');
  String get camerasEmptySubtitle => t('camerasEmptySubtitle');
  String get cameraDefaultName => t('cameraDefaultName');
  String get camerasLive => t('camerasLive');
  String get camerasExpand => t('camerasExpand');
  String get camerasCredentialsNeeded => t('camerasCredentialsNeeded');
  String get camerasRtspLive => t('camerasRtspLive');

  String get ratingTitle => t('ratingTitle');
  String get ratingSubtitle => t('ratingSubtitle');
  String get ratingMenuSubtitle => t('ratingMenuSubtitle');
  String get ratingStudentSubtitle => t('ratingStudentSubtitle');
  String get ratingScaleHint => t('ratingScaleHint');
  String get ratingBandYomon => t('ratingBandYomon');
  String get ratingBandYaxshi => t('ratingBandYaxshi');
  String get ratingBandAlo => t('ratingBandAlo');
  String get ratingLoadFailed => t('ratingLoadFailed');
  String get ratingMyScore => t('ratingMyScore');
  String get ratingStaffList => t('ratingStaffList');
  String get ratingEmpty => t('ratingEmpty');
  String ratingRateTitle(String name) => tr('ratingRateTitle', {'name': name});
  String ratingYouGave(int rating) =>
      tr('ratingYouGave', {'rating': '$rating'});
  String ratingTotalScores(int count) =>
      tr('ratingTotalScores', {'count': '$count'});
  String get ratingUniqueStudents => t('ratingUniqueStudents');
  String get ratingStudentScores => t('ratingStudentScores');
  String ratingManagerScores(int count) =>
      tr('ratingManagerScores', {'count': '$count'});
  String get ratingRecentTitle => t('ratingRecentTitle');
  String get ratingNoScoresYet => t('ratingNoScoresYet');
  String get ratingFromLesson => t('ratingFromLesson');
  String get ratingFromStudent => t('ratingFromStudent');
  String get ratingFromManager => t('ratingFromManager');
  String get ratingMyTeachers => t('ratingMyTeachers');
  String get ratingNoTeachers => t('ratingNoTeachers');
  String get ratingTapToRate => t('ratingTapToRate');

  String get notifyStudentsPushTitle => t('notifyStudentsPushTitle');
  String get notifyStudentsPushSubtitle => t('notifyStudentsPushSubtitle');
  String get notifyStudentsPushMenuSubtitle =>
      t('notifyStudentsPushMenuSubtitle');
  String get notifyStudentsSmsTitle => t('notifyStudentsSmsTitle');
  String get notifyStudentsSmsSubtitle => t('notifyStudentsSmsSubtitle');
  String get notifyStudentsSmsMenuSubtitle => t('notifyStudentsSmsMenuSubtitle');
  String get notifyStudentsLoadFailed => t('notifyStudentsLoadFailed');
  String get notifyStudentsNeedText => t('notifyStudentsNeedText');
  String notifyStudentsSent(int n) => tr('notifyStudentsSent', {'n': '$n'});
  String notifyStudentsSmsSent(int n) =>
      tr('notifyStudentsSmsSent', {'n': '$n'});
  String notifyStudentsSmsSentSkipped(int n, int skipped) => tr(
        'notifyStudentsSmsSentSkipped',
        {'n': '$n', 'skipped': '$skipped'},
      );
  String notifyStudentsSmsAllHint(int withPhone, int n) => tr(
        'notifyStudentsSmsAllHint',
        {'withPhone': '$withPhone', 'n': '$n'},
      );
  String get notifyStudentsNoPhone => t('notifyStudentsNoPhone');
  String get notifyStudentsFailed => t('notifyStudentsFailed');
  String get notifyStudentsSubject => t('notifyStudentsSubject');
  String get notifyStudentsBody => t('notifyStudentsBody');
  String get notifyStudentsAll => t('notifyStudentsAll');
  String notifyStudentsAllHint(int n) =>
      tr('notifyStudentsAllHint', {'n': '$n'});
  String get notifyStudentsSearch => t('notifyStudentsSearch');
  String get notifyStudentsEmpty => t('notifyStudentsEmpty');
  String get notifyStudentsSendPush => t('notifyStudentsSendPush');
  String get notifyStudentsSendSms => t('notifyStudentsSendSms');
  String get notifyStudentsOne => t('notifyStudentsOne');
  String get notifyStudentsGroup => t('notifyStudentsGroup');
  String get notifyStudentsNeedStudent => t('notifyStudentsNeedStudent');
  String get notifyStudentsNeedGroup => t('notifyStudentsNeedGroup');

  String get studyPeriod => t('studyPeriod');
  String get studyLessonsAttended => t('studyLessonsAttended');
  String get studyNoGroup => t('studyNoGroup');
  String get studyEndedTitle => t('studyEndedTitle');
  String get studyEndedMessage => t('studyEndedMessage');
  String get studyContract => t('studyContract');
  String get studyContractSubtitle => t('studyContractSubtitle');
  String get studyContractEmpty => t('studyContractEmpty');
  String get studyContractAccepted => t('studyContractAccepted');
  String get studyContractRejected => t('studyContractRejected');
  String get studyContractPending => t('studyContractPending');
  String get studyContractSentBack => t('studyContractSentBack');
  String get studyContractFailed => t('studyContractFailed');
  String get studyContractViewFile => t('studyContractViewFile');
  String get studyContractSignTitle => t('studyContractSignTitle');
  String get studyContractDraw => t('studyContractDraw');
  String get studyContractClear => t('studyContractClear');
  String get studyContractUseSign => t('studyContractUseSign');
  String get studyContractConfirm => t('studyContractConfirm');
  String get studyContractReject => t('studyContractReject');
  String get studyContractRejectHint => t('studyContractRejectHint');
  String get studyContractSignStart => t('studyContractSignStart');
  String get studyContractPlaceHint => t('studyContractPlaceHint');
  String studyPendingContracts(int n) =>
      tr('studyPendingContracts', {'n': '$n'});

  String get standingTitle => t('standingTitle');
  String get standingSubtitle => t('standingSubtitle');
  String get standingStaffTitle => t('standingStaffTitle');
  String get standingStaffSubtitle => t('standingStaffSubtitle');
  String get standingScoreTitle => t('standingScoreTitle');
  String get standingBandOk => t('standingBandOk');
  String get standingBandWatch => t('standingBandWatch');
  String get standingBandDanger => t('standingBandDanger');
  String get standingBandExpelled => t('standingBandExpelled');
  String standingRemaining(int n) => tr('standingRemaining', {'n': '$n'});
  String get standingExpelledHint => t('standingExpelledHint');
  String get standingAttendance => t('standingAttendance');
  String standingAttendanceHint(int attended, int planned) => tr(
        'standingAttendanceHint',
        {'attended': '$attended', 'planned': '$planned'},
      );
  String get standingPresent => t('standingPresent');
  String get standingLate => t('standingLate');
  String get standingAbsent => t('standingAbsent');
  String get standingPayments => t('standingPayments');
  String standingDebt(String amount) => tr('standingDebt', {'amount': amount});
  String standingOverdue(int n) => tr('standingOverdue', {'n': '$n'});
  String standingDaysOverdue(int n) => tr('standingDaysOverdue', {'n': '$n'});
  String get standingHistory => t('standingHistory');
  String get standingHistoryEmpty => t('standingHistoryEmpty');
  String get standingEventAbsence => t('standingEventAbsence');
  String get standingEventLate => t('standingEventLate');
  String get standingEventPayWarn => t('standingEventPayWarn');
  String get standingEventPay => t('standingEventPay');
  String get standingEventWarn => t('standingEventWarn');
  String get standingEventPenalty => t('standingEventPenalty');
  String get standingEventExpel => t('standingEventExpel');
  String get standingZeroPoints => t('standingZeroPoints');
  String get standingRevoked => t('standingRevoked');
  String get standingRulesHint => t('standingRulesHint');
  String get standingLoadFailed => t('standingLoadFailed');
  String get standingIssueTitle => t('standingIssueTitle');
  String get standingKindWarn => t('standingKindWarn');
  String get standingKindPenalty => t('standingKindPenalty');
  String get standingPointsHint => t('standingPointsHint');
  String get standingReasonHint => t('standingReasonHint');
  String get standingReasonShort => t('standingReasonShort');
  String get standingIssued => t('standingIssued');
  String get standingIssueFailed => t('standingIssueFailed');
  String get brandTagline => t('brandTagline');
  String get pinEnterTitle => t('pinEnterTitle');
  String get pinWrong => t('pinWrong');
  String get pinResetTitle => t('pinResetTitle');
  String get pinResetBody => t('pinResetBody');
  String get pinSetupTitle => t('pinSetupTitle');
  String get pinConfirmTitle => t('pinConfirmTitle');
  String get pinSetupSubtitle => t('pinSetupSubtitle');
  String get pinConfirmSubtitle => t('pinConfirmSubtitle');
  String get pinMismatch => t('pinMismatch');
  String get pinBiometricReason => t('pinBiometricReason');
  String get pinForgotPrompt => t('pinForgotPrompt');
  String get fleetAlertsOpenTab => t('fleetAlertsOpenTab');
  String get fleetAlertsClosedTab => t('fleetAlertsClosedTab');
  String get fleetAlertsClosedEmpty => t('fleetAlertsClosedEmpty');
  String fleetAlertsClosedCount(String n) => tr('fleetAlertsClosedCount', {'n': n});
  String get workScheduleSection => t('workScheduleSection');
  String get workScheduleLocationSection => t('workScheduleLocationSection');
  String get workScheduleLocationName => t('workScheduleLocationName');
  String get workScheduleRadius => t('workScheduleRadius');
  String get workScheduleSaveSelf => t('workScheduleSaveSelf');
  String get workScheduleDefaultLocation => t('workScheduleDefaultLocation');
  String get adminBranchesHubSubtitle => t('adminBranchesHubSubtitle');
  String get adminFuelLocationTitle => t('adminFuelLocationTitle');
  String get adminFuelLocationsEmpty => t('adminFuelLocationsEmpty');
  String get adminTabRoute => t('adminTabRoute');
  String get adminLeadDefault => t('adminLeadDefault');
  String adminLeadsCount(String n) => tr('adminLeadsCount', {'n': n});
  String adminDebtLabel(String amount) => tr('adminDebtLabel', {'amount': amount});
  String get adminPaymentDefault => t('adminPaymentDefault');
  String get adminAmountSom => t('adminAmountSom');
  String get adminCameraAgent => t('adminCameraAgent');
  String get adminNewRoom => t('adminNewRoom');
  String get adminAgentToken => t('adminAgentToken');
  String get adminAgentLabel => t('adminAgentLabel');
  String get adminRoomLabel => t('adminRoomLabel');
  String adminCamerasCount(String n) => tr('adminCamerasCount', {'n': n});
  String get adminTodayNoData => t('adminTodayNoData');
  String get adminKpiAbsent => t('adminKpiAbsent');
  String get adminKpiTotal => t('adminKpiTotal');
  String get adminFilterQualified => t('adminFilterQualified');
  String get adminFilterConverted => t('adminFilterConverted');
  String get adminReload => t('adminReload');
  String get adminGenericError => t('adminGenericError');
  String get adminNoData => t('adminNoData');
  String adminItemCount(String n) => tr('adminItemCount', {'n': n});
  String get adminCreate => t('adminCreate');
  String get adminFinish => t('adminFinish');
  String get adminApprove => t('adminApprove');
  String get adminUnassigned => t('adminUnassigned');
  String get adminStatusActive => t('adminStatusActive');
  String get adminStatusInactive => t('adminStatusInactive');
  String get adminCompleted => t('adminCompleted');
  String get adminHubNoModules => t('adminHubNoModules');
  String get adminStudentsSubtitleEdit => t('adminStudentsSubtitleEdit');
  String get adminStudentsSubtitleView => t('adminStudentsSubtitleView');
  String get adminGroupsSubtitle => t('adminGroupsSubtitle');
  String get adminPaymentQrTitle => t('adminPaymentQrTitle');
  String get adminPaymentQrHint => t('adminPaymentQrHint');
  String get adminPaymentCopyLink => t('adminPaymentCopyLink');
  String get adminPaymentLinkCopied => t('adminPaymentLinkCopied');
  String get historyTitle => t('historyTitle');
  String get historyEmpty => t('historyEmpty');
  String get historyStatusPresent => t('historyStatusPresent');
  String get historyStatusLate => t('historyStatusLate');
  String get historyStatusAbsent => t('historyStatusAbsent');
  String get historyStatusExcused => t('historyStatusExcused');
  String get historyStatusUnmarked => t('historyStatusUnmarked');
  String get historyMonthNames => t('historyMonthNames');
  String get adminGroupOverdue => t('adminGroupOverdue');
  String get adminStaffSubtitle => t('adminStaffSubtitle');
  String get adminStaffAttendanceSubtitle => t('adminStaffAttendanceSubtitle');
  String get adminCrmTitle => t('adminCrmTitle');
  String get adminCrmSubtitle => t('adminCrmSubtitle');
  String get adminPaymentsTitle => t('adminPaymentsTitle');
  String get adminPaymentsSubtitle => t('adminPaymentsSubtitle');
  String get adminExpensesTitle => t('adminExpensesTitle');
  String get adminExpensesSubtitle => t('adminExpensesSubtitle');
  String get adminExpensesEmpty => t('adminExpensesEmpty');
  String get adminExpensesAdd => t('adminExpensesAdd');
  String get adminExpensesTitleField => t('adminExpensesTitleField');
  String get adminExpensesCategory => t('adminExpensesCategory');
  String get adminSendContract => t('adminSendContract');
  String adminSendContractAsk(String name) =>
      tr('adminSendContractAsk', {'name': name});
  String adminContractSent(String sent, String skipped) =>
      tr('adminContractSent', {'sent': sent, 'skipped': skipped});
  String get adminExpensesSaved => t('adminExpensesSaved');
  String adminExpensesTotal(String amount) => tr('adminExpensesTotal', {'amount': amount});
  String get adminExpensesNote => t('adminExpensesNote');
  String get adminExpensesDate => t('adminExpensesDate');
  String get adminExpensesMethod => t('adminExpensesMethod');
  String get adminExpensesUpdated => t('adminExpensesUpdated');
  String get adminExpensesDeleted => t('adminExpensesDeleted');
  String get adminExpensesDeleteAsk => t('adminExpensesDeleteAsk');
  String adminExpensesPrevPeriod(String amount) => tr('adminExpensesPrevPeriod', {'amount': amount});
  String get adminExpensesAll => t('adminExpensesAll');
  String get adminExpensesSearch => t('adminExpensesSearch');
  String get adminFilterByDay => t('adminFilterByDay');
  String get adminWholeMonth => t('adminWholeMonth');
  String get adminReportsTitle => t('adminReportsTitle');
  String get adminReportsSubtitle => t('adminReportsSubtitle');
  String get adminFleetTitle => t('adminFleetTitle');
  String get adminFleetSubtitle => t('adminFleetSubtitle');
  String get adminCamerasSubtitle => t('adminCamerasSubtitle');
  String get adminCameraAdminTitle => t('adminCameraAdminTitle');
  String get adminCameraAdminSubtitle => t('adminCameraAdminSubtitle');
  String get adminBranchesTitle => t('adminBranchesTitle');
  String adminBranchesSubtitle(String n) => tr('adminBranchesSubtitle', {'n': n});
  String get fleetMapTypeStandard => t('fleetMapTypeStandard');
  String get fleetMapTypeSatellite => t('fleetMapTypeSatellite');
  String fleetMapTooltipMap(String type) => tr('fleetMapTooltipMap', {'type': type});
  String fleetMapTooltipMapType(String type) => tr('fleetMapTooltipMapType', {'type': type});
  String get fleetMapShowAll => t('fleetMapShowAll');
  String get fleetMapMyLocation => t('fleetMapMyLocation');
  String get fleetMapZoomIn => t('fleetMapZoomIn');
  String get fleetMapZoomOut => t('fleetMapZoomOut');
  String get fleetMapShowRoute => t('fleetMapShowRoute');
  String get fleetMapSearchHint => t('fleetMapSearchHint');
  String get fleetMapNoResults => t('fleetMapNoResults');
  String get fleetMapNoVehicles => t('fleetMapNoVehicles');
  String get fleetMapPauseTracking => t('fleetMapPauseTracking');
  String get fleetMapResumeTracking => t('fleetMapResumeTracking');
  String get fleetMapCall => t('fleetMapCall');
  String get fleetMapNoSignal => t('fleetMapNoSignal');
  String fleetMapClusterLabel(int n) => tr('fleetMapClusterLabel', {'n': '$n'});
  String get unsupportedRoleTitle => t('unsupportedRoleTitle');
  String get unsupportedRoleWebOnly => t('unsupportedRoleWebOnly');
  String unsupportedRoleWebOnlyNamed(String role) => tr('unsupportedRoleWebOnlyNamed', {'role': role});
  String get adminCompleteGroupTitle => t('adminCompleteGroupTitle');
  String get adminCompleteGroupBody => t('adminCompleteGroupBody');
  String get adminGroupsEmpty => t('adminGroupsEmpty');
  String get adminNoLeader => t('adminNoLeader');
  String adminStudentsCount(String n) => tr('adminStudentsCount', {'n': n});
  String get adminNewGroup => t('adminNewGroup');
  String get adminMaxStudentsLabel => t('adminMaxStudentsLabel');
  String get adminGroupLeaderLabel => t('adminGroupLeaderLabel');
  String get adminBranchesEmpty => t('adminBranchesEmpty');
  String get adminBranchAddHint => t('adminBranchAddHint');
  String adminPayrollFor(String name) => tr('adminPayrollFor', {'name': name});
  String get adminBaseSalary => t('adminBaseSalary');
  String get adminPeriod => t('adminPeriod');
  String get adminSalaryHourly => t('adminSalaryHourly');
  String get adminSalaryDaily => t('adminSalaryDaily');
  String get adminSalaryWeekly => t('adminSalaryWeekly');
  String get adminSalaryMonthly => t('adminSalaryMonthly');
  String get adminLatePenalty => t('adminLatePenalty');
  String get adminPayrollSaved => t('adminPayrollSaved');
  String get adminPendingApproval => t('adminPendingApproval');
  String get adminAllStaff => t('adminAllStaff');
  String get adminStaffEmpty => t('adminStaffEmpty');
  String get adminWorkScheduleTooltip => t('adminWorkScheduleTooltip');
  String get adminPayrollTooltip => t('adminPayrollTooltip');
  String get adminNewStudent => t('adminNewStudent');
  String get adminEditStudent => t('adminEditStudent');
  String get adminReferredBy => t('adminReferredBy');
  String get adminReferredByNone => t('adminReferredByNone');
  String get adminPaymentTitle => t('adminPaymentTitle');
  String get adminPaymentAdd => t('adminPaymentAdd');
  String get adminPaymentAmount => t('adminPaymentAmount');
  String get adminPaymentDate => t('adminPaymentDate');
  String get adminPaymentMethod => t('adminPaymentMethod');
  String get adminPaymentCash => t('adminPaymentCash');
  String get adminPaymentCard => t('adminPaymentCard');
  String get adminPaymentNote => t('adminPaymentNote');
  String get adminPaymentSubmit => t('adminPaymentSubmit');
  String get adminPaymentNeedAmount => t('adminPaymentNeedAmount');
  String get adminPaymentAdded => t('adminPaymentAdded');
  String get adminPaymentHistory => t('adminPaymentHistory');
  String get adminPaymentHistoryEmpty => t('adminPaymentHistoryEmpty');
  String get adminPaymentTotalFee => t('adminPaymentTotalFee');
  String get adminPaymentPaid => t('adminPaymentPaid');
  String get adminPaymentDebt => t('adminPaymentDebt');
  String get adminStudentsNotFound => t('adminStudentsNotFound');
  String get adminFirstName => t('adminFirstName');
  String get adminLastName => t('adminLastName');
  String get adminPhone => t('adminPhone');
  String get optional => t('optional');
  String get adminDashboard => t('adminDashboard');
  String get adminRevenue => t('adminRevenue');
  String get adminEnrollmentTrend => t('adminEnrollmentTrend');
  String get adminWorkload => t('adminWorkload');
  String get adminGpsReport => t('adminGpsReport');
  String get adminGpsReportEmpty => t('adminGpsReportEmpty');
  String adminGpsDistance(String total, String vehicle) => tr('adminGpsDistance', {'total': total, 'vehicle': vehicle});
  String adminGpsSummaryLine(String staff, String alertsOpen, String alertsTotal, String speed, String route, String fuel) => tr('adminGpsSummaryLine', {'staff': staff, 'alertsOpen': alertsOpen, 'alertsTotal': alertsTotal, 'speed': speed, 'route': route, 'fuel': fuel});
  String get adminRecordPayment => t('adminRecordPayment');
  String get adminTabPayments => t('adminTabPayments');
  String get adminTabDebtors => t('adminTabDebtors');
  String get adminPaymentsEmpty => t('adminPaymentsEmpty');
  String get adminDebtorsEmpty => t('adminDebtorsEmpty');
  String get adminNewLead => t('adminNewLead');
  String get adminLeadsEmpty => t('adminLeadsEmpty');
  String get adminFilterAll => t('adminFilterAll');
  String get adminFilterNew => t('adminFilterNew');
  String get adminFilterContacted => t('adminFilterContacted');
  String get adminFilterLost => t('adminFilterLost');
  String get adminTabVehicles => t('adminTabVehicles');
  String get adminTabFuel => t('adminTabFuel');
  String get adminFuelName => t('adminFuelName');
  String get adminLatitude => t('adminLatitude');
  String get adminLongitude => t('adminLongitude');
  String get adminVehiclesEmpty => t('adminVehiclesEmpty');
  String get adminRoutesEmpty => t('adminRoutesEmpty');
  String get adminStaffAttendanceTitle => t('adminStaffAttendanceTitle');
  String get adminAgentsTitle => t('adminAgentsTitle');
  String get adminRoomsTitle => t('adminRoomsTitle');
  String get adminAgentsEmpty => t('adminAgentsEmpty');
  String get adminRoomsEmpty => t('adminRoomsEmpty');
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  bool isSupported(Locale locale) =>
      AppLocalizations.supported.contains(locale.languageCode);

  @override
  Future<AppLocalizations> load(Locale locale) async =>
      AppLocalizations(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

extension AppLocalizationsX on BuildContext {
  AppLocalizations get l10n => AppLocalizations.of(this);
}
