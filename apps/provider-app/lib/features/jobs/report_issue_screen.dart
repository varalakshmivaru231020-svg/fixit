import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/theme/tokens.dart';
import '../../core/utils/validators.dart';
import '../../core/widgets/widgets.dart';
import 'job_detail_controller.dart';

class ReportIssueScreen extends ConsumerStatefulWidget {
  const ReportIssueScreen({super.key, required this.jobId});
  final String jobId;

  static const List<String> reasons = <String>[
    'Customer not reachable',
    'Customer not at location',
    'Wrong address or location',
    'Safety concern',
    'Parts or tools unavailable',
    'Scope of work is different',
    'Other',
  ];

  @override
  ConsumerState<ReportIssueScreen> createState() => _ReportIssueScreenState();
}

class _ReportIssueScreenState extends ConsumerState<ReportIssueScreen> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _desc = TextEditingController();
  String? _reason;
  bool _busy = false;

  @override
  void dispose() {
    _desc.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    if (_reason == null) {
      FxToast.error(context, 'Choose a reason.');
      return;
    }
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    try {
      await ref.read(jobDetailProvider(widget.jobId).notifier).reportIssue(_reason!, _desc.text.trim());
      if (!mounted) return;
      FxToast.success(context, 'Issue reported. Support will contact you shortly.');
      context.pop();
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Report an issue'), leading: FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => context.pop())),
      body: SafeArea(
        child: Form(
          key: _form,
          child: ListView(
            padding: const EdgeInsets.all(FxSpace.s5),
            children: <Widget>[
              Text('What went wrong?', style: t.titleLarge),
              const SizedBox(height: FxSpace.s3),
              for (final String r in ReportIssueScreen.reasons)
                RadioListTile<String>(
                  value: r,
                  groupValue: _reason,
                  onChanged: (String? v) => setState(() => _reason = v),
                  title: Text(r),
                  contentPadding: EdgeInsets.zero,
                  activeColor: FxColors.primary,
                ),
              const SizedBox(height: FxSpace.s4),
              FxTextField(
                label: 'Describe the issue',
                controller: _desc,
                hint: 'Add any details that help our support team.',
                maxLines: 5,
                minLines: 3,
                textCapitalization: TextCapitalization.sentences,
                validator: (String? v) => FxValidators.minLength(v, 10, label: 'Description'),
              ),
              const SizedBox(height: FxSpace.s6),
              FxButton(label: 'Send report', variant: FxButtonVariant.danger, size: FxButtonSize.lg, fullWidth: true, loading: _busy, onPressed: _submit),
            ],
          ),
        ),
      ),
    );
  }
}
