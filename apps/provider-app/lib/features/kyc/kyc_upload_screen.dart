import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../app/app_info.dart';
import '../../app/router.dart';
import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/theme/tokens.dart';
import '../../core/widgets/widgets.dart';
import '../auth/auth_controller.dart';

const Set<String> _allowedExtensions = <String>{'jpg', 'jpeg', 'png', 'pdf'};

/// Client-side file validation shared by the picker paths. Returns an error or null.
String? validateKycFile({required String fileName, required int sizeBytes}) {
  final String ext = fileName.contains('.') ? fileName.split('.').last.toLowerCase() : '';
  if (!_allowedExtensions.contains(ext)) return 'Only JPG, PNG or PDF files are accepted.';
  if (sizeBytes <= 0) return 'The file is empty.';
  if (sizeBytes > AppInfo.maxKycFileBytes) return 'File is too large. Maximum size is ${AppInfo.maxKycFileBytes ~/ (1024 * 1024)} MB.';
  return null;
}

class KycUploadScreen extends ConsumerStatefulWidget {
  const KycUploadScreen({super.key});

  @override
  ConsumerState<KycUploadScreen> createState() => _KycUploadScreenState();
}

class _KycUploadScreenState extends ConsumerState<KycUploadScreen> {
  final Set<KycDocumentType> _uploading = <KycDocumentType>{};
  bool _submitting = false;

  Technician? get _me => ref.read(currentTechnicianProvider);

  KycDocument? _docFor(Technician t, KycDocumentType type) {
    for (final KycDocument d in t.kycDocuments.reversed) {
      if (d.type == type) return d;
    }
    return null;
  }

  Future<void> _pick(KycDocumentType type) async {
    final String? choice = await showFxBottomSheet<String>(
      context,
      title: type.label,
      builder: (BuildContext ctx) => Column(children: <Widget>[
        ListTile(leading: const Icon(LucideIcons.camera, color: FxColors.primary), title: const Text('Take a photo'), onTap: () => Navigator.of(ctx).pop('camera')),
        ListTile(leading: const Icon(LucideIcons.image, color: FxColors.primary), title: const Text('Choose from gallery'), onTap: () => Navigator.of(ctx).pop('gallery')),
        if (type != KycDocumentType.photo)
          ListTile(leading: const Icon(LucideIcons.fileText, color: FxColors.primary), title: const Text('Choose a PDF or image file'), onTap: () => Navigator.of(ctx).pop('file')),
      ]),
    );
    if (choice == null || !mounted) return;

    String? path;
    String? name;
    int size = 0;
    try {
      if (choice == 'file') {
        final FilePickerResult? res = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: _allowedExtensions.toList(), withData: false);
        final PlatformFile? f = res?.files.isNotEmpty == true ? res!.files.first : null;
        if (f == null || f.path == null) return;
        path = f.path;
        name = f.name;
        size = f.size;
      } else {
        final XFile? x = await ImagePicker().pickImage(source: choice == 'camera' ? ImageSource.camera : ImageSource.gallery, maxWidth: 2000, imageQuality: 85);
        if (x == null) return;
        path = x.path;
        name = x.name;
        size = await x.length();
      }
    } catch (e) {
      if (mounted) FxToast.error(context, 'Could not open the picker. Check app permissions.');
      return;
    }
    if (path == null) return;

    final String? invalid = validateKycFile(fileName: name, sizeBytes: size);
    if (invalid != null) {
      if (mounted) FxToast.error(context, invalid);
      return;
    }
    await _upload(type, path, name);
  }

  Future<void> _upload(KycDocumentType type, String path, String name) async {
    setState(() => _uploading.add(type));
    try {
      final KycDocument doc = await ref.read(technicianRepositoryProvider).uploadKyc(type, path, name);
      final Technician? me = _me;
      if (me != null) {
        final List<KycDocument> docs = me.kycDocuments.where((KycDocument d) => d.type != type).toList()..add(doc);
        ref.read(authControllerProvider.notifier).setTechnician(me.copyWith(kycDocuments: docs));
      }
      if (mounted) FxToast.success(context, '${type.label} uploaded.');
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _uploading.remove(type));
      if (File(path).existsSync() && path.contains('cache')) {
        // Best-effort cleanup of picker temp files.
        try {
          File(path).deleteSync();
        } catch (_) {}
      }
    }
  }

  Future<void> _submit() async {
    final Technician? me = _me;
    if (me == null || _submitting) return;
    final bool ok = await showFxConfirm(context, title: 'Submit for verification?', message: 'Our team will review your documents within 24 to 48 hours. You cannot change them while the review is in progress.', confirmLabel: 'Submit');
    if (!ok) return;
    setState(() => _submitting = true);
    try {
      final Technician updated = await ref.read(technicianRepositoryProvider).submitKyc();
      ref.read(authControllerProvider.notifier).setTechnician(updated);
      if (mounted) {
        FxToast.success(context, 'Documents submitted for review.');
        context.go(Routes.kycStatus);
      }
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final Technician? me = ref.watch(currentTechnicianProvider);
    final TextTheme t = Theme.of(context).textTheme;
    if (me == null) return const Scaffold(body: FxSkeletonList());

    final bool allRequired = KycDocumentType.values.where((KycDocumentType k) => k.required).every((KycDocumentType k) {
      final KycDocument? d = _docFor(me, k);
      return d != null && d.status != KycDocumentStatus.rejected;
    });

    return Scaffold(
      appBar: AppBar(
        title: const Text('Verify your identity'),
        actions: <Widget>[FxIconButton(icon: LucideIcons.logOut, label: 'Sign out', onPressed: () => ref.read(authControllerProvider.notifier).logout())],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(FxSpace.s5),
          children: <Widget>[
            if (me.kycStatus == KycStatus.rejected)
              Padding(
                padding: const EdgeInsets.only(bottom: FxSpace.s4),
                child: FxInlineAlert.danger(title: 'Verification rejected', message: me.rejectionReason ?? 'Please re-upload the documents marked as rejected.'),
              ),
            Text('Upload clear photos or PDFs. JPG, PNG or PDF up to ${AppInfo.maxKycFileBytes ~/ (1024 * 1024)} MB each.', style: t.bodyMedium?.copyWith(color: FxColors.textMuted)),
            const SizedBox(height: FxSpace.s4),
            for (final KycDocumentType type in KycDocumentType.values)
              Padding(
                padding: const EdgeInsets.only(bottom: FxSpace.s3),
                child: _DocTile(type: type, doc: _docFor(me, type), uploading: _uploading.contains(type), onPick: () => _pick(type)),
              ),
            const SizedBox(height: FxSpace.s4),
            FxButton(label: 'Submit for review', size: FxButtonSize.lg, fullWidth: true, loading: _submitting, onPressed: allRequired ? _submit : null),
            if (!allRequired)
              Padding(
                padding: const EdgeInsets.only(top: FxSpace.s2),
                child: Text('Upload all required documents to continue.', textAlign: TextAlign.center, style: t.bodySmall),
              ),
          ],
        ),
      ),
    );
  }
}

class _DocTile extends StatelessWidget {
  const _DocTile({required this.type, required this.doc, required this.uploading, required this.onPick});
  final KycDocumentType type;
  final KycDocument? doc;
  final bool uploading;
  final VoidCallback onPick;

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final bool rejected = doc?.status == KycDocumentStatus.rejected;
    return FxCard(
      borderColor: rejected ? FxColors.danger : null,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: doc == null ? FxColors.surfaceSunken : FxColors.secondarySoft, borderRadius: FxRadius.input),
            alignment: Alignment.center,
            child: Icon(type == KycDocumentType.photo ? LucideIcons.userCircle2 : LucideIcons.fileCheck2, size: 20, color: doc == null ? FxColors.textSubtle : FxColors.primary),
          ),
          const SizedBox(width: FxSpace.s3),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
              Row(children: <Widget>[
                Expanded(child: Text(type.label, style: t.titleMedium)),
                if (doc != null) FxStatusBadge.document(doc!.status) else if (type.required) const FxStatusBadge(label: 'Required', tone: FxStatusTone.neutral, dot: false),
              ]),
              const SizedBox(height: 2),
              Text(doc == null ? type.hint : doc!.fileName, style: t.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
              if (rejected && doc?.note != null) Padding(padding: const EdgeInsets.only(top: FxSpace.s1), child: Text(doc!.note!, style: t.bodySmall?.copyWith(color: FxColors.dangerText))),
              const SizedBox(height: FxSpace.s2),
              Align(
                alignment: Alignment.centerLeft,
                child: FxButton(
                  label: doc == null ? 'Upload' : 'Replace',
                  icon: LucideIcons.upload,
                  size: FxButtonSize.sm,
                  variant: FxButtonVariant.outline,
                  loading: uploading,
                  onPressed: onPick,
                  semanticsLabel: '${doc == null ? 'Upload' : 'Replace'} ${type.label}',
                ),
              ),
            ]),
          ),
        ],
      ),
    );
  }
}
