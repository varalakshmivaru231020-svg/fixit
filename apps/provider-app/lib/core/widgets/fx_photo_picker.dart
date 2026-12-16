import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/tokens.dart';
import 'fx_sheet_dialog.dart';
import 'fx_skeleton.dart';

/// Picks a photo from camera or gallery. Returns null when the user cancels.
Future<XFile?> pickPhoto(BuildContext context, {int maxWidth = 1600, int quality = 82}) async {
  final ImageSource? source = await showFxBottomSheet<ImageSource>(
    context,
    title: 'Add a photo',
    builder: (BuildContext ctx) => Column(
      children: <Widget>[
        _SourceTile(icon: LucideIcons.camera, label: 'Take a photo', onTap: () => Navigator.of(ctx).pop(ImageSource.camera)),
        _SourceTile(icon: LucideIcons.image, label: 'Choose from gallery', onTap: () => Navigator.of(ctx).pop(ImageSource.gallery)),
      ],
    ),
  );
  if (source == null) return null;
  return ImagePicker().pickImage(source: source, maxWidth: maxWidth.toDouble(), imageQuality: quality);
}

class _SourceTile extends StatelessWidget {
  const _SourceTile({required this.icon, required this.label, required this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      leading: Icon(icon, color: FxColors.primary),
      title: Text(label),
      onTap: onTap,
      minTileHeight: 52,
      contentPadding: const EdgeInsets.symmetric(horizontal: FxSpace.s2),
    );
  }
}

/// Grid of uploaded photo URLs plus an "Add" tile. The parent performs the upload.
class FxPhotoPicker extends StatelessWidget {
  const FxPhotoPicker({
    super.key,
    required this.title,
    required this.urls,
    required this.onAdd,
    this.uploading = false,
    this.enabled = true,
    this.max = 6,
  });

  final String title;
  final List<String> urls;
  final VoidCallback onAdd;
  final bool uploading;
  final bool enabled;
  final int max;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final bool canAdd = enabled && !uploading && urls.length < max;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Row(
          children: <Widget>[
            Text(title, style: t.labelMedium),
            const SizedBox(width: FxSpace.s2),
            Text('${urls.length}/$max', style: t.bodySmall),
          ],
        ),
        const SizedBox(height: FxSpace.s2),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 3, mainAxisSpacing: FxSpace.s2, crossAxisSpacing: FxSpace.s2),
          itemCount: urls.length + (uploading ? 1 : 0) + (canAdd ? 1 : 0),
          itemBuilder: (BuildContext ctx, int i) {
            if (i < urls.length) {
              return Semantics(
                image: true,
                label: '$title photo ${i + 1}',
                child: ClipRRect(
                  borderRadius: FxRadius.input,
                  child: CachedNetworkImage(
                    imageUrl: urls[i],
                    fit: BoxFit.cover,
                    placeholder: (BuildContext _, String __) => const FxSkeleton(height: double.infinity),
                    errorWidget: (BuildContext _, String __, Object ___) => Container(color: FxColors.surfaceSunken, alignment: Alignment.center, child: const Icon(LucideIcons.imageOff, color: FxColors.textSubtle)),
                  ),
                ),
              );
            }
            if (uploading && i == urls.length) {
              return Container(
                decoration: BoxDecoration(color: FxColors.surfaceSunken, borderRadius: FxRadius.input),
                alignment: Alignment.center,
                child: const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2)),
              );
            }
            return Semantics(
              button: true,
              label: 'Add $title photo',
              child: Material(
                color: FxColors.surface,
                shape: RoundedRectangleBorder(borderRadius: FxRadius.input, side: const BorderSide(color: FxColors.borderStrong)),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: canAdd ? onAdd : null,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: <Widget>[
                      const Icon(LucideIcons.plus, color: FxColors.primary),
                      const SizedBox(height: FxSpace.s1),
                      Text('Add', style: t.labelSmall?.copyWith(color: FxColors.primary, letterSpacing: 0)),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
      ],
    );
  }
}
