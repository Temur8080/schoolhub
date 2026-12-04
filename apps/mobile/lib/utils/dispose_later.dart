import 'package:flutter/foundation.dart';

/// Dialog / bottom sheet ichidagi controllerlarni yopilish animatsiyasi
/// tugagandan keyin dispose qiladi.
///
/// `await showModalBottomSheet(...)` route yopilishi bilan qaytadi, lekin
/// sheet yana ~300 ms animatsiya bilan chiziladi. Shu paytda controller
/// dispose qilinsa, "TextEditingController was used after being disposed"
/// xatosi chiqadi.
void disposeLater(Iterable<ChangeNotifier> notifiers) {
  final list = List<ChangeNotifier>.of(notifiers);
  Future<void>.delayed(const Duration(milliseconds: 600), () {
    for (final n in list) {
      n.dispose();
    }
  });
}
