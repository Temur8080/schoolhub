
abstract final class AppBrand {
  static const name = 'SchoolHub';
  static const tagline = 'Xususiy maktab boshqaruvi';

  /// TODO(brand): domen sotib olinguncha `.invalid` — bu manzil hech qachon ochilmaydi,
  /// shuning uchun ilova MControl serveriga ham, begona domenga ham ulanmaydi.
  /// Domen tayyor bo‘lgach (masalan `schoolhub.uz`) faqat shu qatorni o‘zgartiring.
  static const domain = 'schoolhub.invalid';
  static const websiteUrl = 'https://$domain';
  static const apiUrl = 'https://$domain/api/v1';
  static const supportEmail = 'support@$domain';

  static const logoAsset = 'assets/brand/logo.png';

  static const logoDarkAsset = 'assets/brand/logo_dark.png';
}
