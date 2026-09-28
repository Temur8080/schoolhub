import 'dart:convert';
import 'dart:io' show Platform;

import 'package:package_info_plus/package_info_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api_client.dart';

class AppVersionInfo {
  final String version;
  final int build;
  final String latestVersion;
  final int latestBuild;
  final int minBuild;
  final String androidStoreUrl;
  final String iosStoreUrl;

  const AppVersionInfo({
    required this.version,
    required this.build,
    required this.latestVersion,
    required this.latestBuild,
    required this.minBuild,
    required this.androidStoreUrl,
    required this.iosStoreUrl,
  });

  bool get updateAvailable => build < latestBuild;
  bool get forceUpdate => build < minBuild;

  String get storeUrl {
    if (Platform.isIOS) return iosStoreUrl;
    return androidStoreUrl;
  }
}

class AppUpdateService {
  static const _fallbackAndroid =
      'https://play.google.com/store/apps/details?id=uz.mcontrol.mobile';
  static const _fallbackIos = 'https://apps.apple.com/app/id6806567814';

  static Future<AppVersionInfo> check() async {
    final info = await PackageInfo.fromPlatform();
    final build = int.tryParse(info.buildNumber) ?? 0;
    var latestBuild = build;
    var latestVersion = info.version;
    var minBuild = 1;
    var androidUrl = _fallbackAndroid;
    var iosUrl = _fallbackIos;

    try {
      final res = await ApiClient.get('/app/mobile-version');
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        latestBuild = (body['latestBuild'] as num?)?.toInt() ?? latestBuild;
        minBuild = (body['minBuild'] as num?)?.toInt() ?? minBuild;
        latestVersion =
            (body['latestVersion'] as String?)?.trim().isNotEmpty == true
                ? body['latestVersion'] as String
                : latestVersion;
        final a = (body['androidStoreUrl'] as String?)?.trim();
        final i = (body['iosStoreUrl'] as String?)?.trim();
        if (a != null && a.isNotEmpty) androidUrl = a;
        if (i != null && i.isNotEmpty) iosUrl = i;
      }
    } catch (_) {}

    return AppVersionInfo(
      version: info.version,
      build: build,
      latestVersion: latestVersion,
      latestBuild: latestBuild,
      minBuild: minBuild,
      androidStoreUrl: androidUrl,
      iosStoreUrl: iosUrl,
    );
  }

  static Future<bool> openStore([AppVersionInfo? info]) async {
    final v = info ?? await check();
    final uri = Uri.parse(v.storeUrl);
    return launchUrl(uri, mode: LaunchMode.externalApplication);
  }
}
