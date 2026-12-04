
abstract final class AppBrand {
  static const name = 'MControl';
  static const tagline = 'Haydovchilik maktabi';

  /// TODO(brand): domen tanlanguncha `.invalid` — bu manzil hech qachon ochilmaydi,
  /// shuning uchun ilova MControl serveriga ham, begona domenga ham ulanmaydi.
  static const domain = 'schoolhub.invalid';
  static const websiteUrl = 'https://$domain';
  static const apiUrl = 'https://$domain/api/v1';

  static const logoAsset = 'assets/brand/logo.png';

  static const logoDarkAsset = 'assets/brand/logo_dark.png';
}
