import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/theme/tokens.dart';
import '../../core/widgets/widgets.dart';
import '../auth/auth_controller.dart';
import '../registration/registration_widgets.dart';

class SkillsScreen extends ConsumerStatefulWidget {
  const SkillsScreen({super.key});

  @override
  ConsumerState<SkillsScreen> createState() => _SkillsScreenState();
}

class _SkillsScreenState extends ConsumerState<SkillsScreen> {
  late final List<String> _skills = List<String>.from(ref.read(currentTechnicianProvider)?.skills ?? const <String>[]);
  late final Set<String> _categories = Set<String>.from(ref.read(currentTechnicianProvider)?.categoryIds ?? const <String>[]);
  late final Set<String> _areas = Set<String>.from(ref.read(currentTechnicianProvider)?.serviceAreaIds ?? const <String>[]);
  final TextEditingController _skill = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _skill.dispose();
    super.dispose();
  }

  void _addSkill() {
    final String s = _skill.text.trim();
    if (s.isEmpty) return;
    if (!_skills.any((String x) => x.toLowerCase() == s.toLowerCase())) setState(() => _skills.add(s));
    _skill.clear();
  }

  Future<void> _save() async {
    if (_busy) return;
    if (_skills.isEmpty || _categories.isEmpty || _areas.isEmpty) {
      FxToast.error(context, 'Keep at least one skill, one category and one area.');
      return;
    }
    setState(() => _busy = true);
    try {
      final Technician t = await ref.read(technicianRepositoryProvider).updateProfile(skills: _skills, categoryIds: _categories.toList(), serviceAreaIds: _areas.toList());
      ref.read(authControllerProvider.notifier).setTechnician(t);
      if (!mounted) return;
      FxToast.success(context, 'Skills and areas updated.');
      context.pop();
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Skills and areas'), leading: FxIconButton(icon: LucideIcons.arrowLeft, label: 'Back', onPressed: () => context.pop())),
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.all(FxSpace.s5), children: <Widget>[
          const FxSectionTitle('Skills'),
          FxTextField(label: 'Add a skill', controller: _skill, textInputAction: TextInputAction.done, onFieldSubmitted: (_) => _addSkill(), suffix: FxIconButton(icon: LucideIcons.plus, label: 'Add skill', onPressed: _addSkill)),
          const SizedBox(height: FxSpace.s3),
          FxChipGroup(labels: _skills, onRemove: (String s) => setState(() => _skills.remove(s)), emptyText: 'No skills yet.'),
          const SizedBox(height: FxSpace.s6),
          const FxSectionTitle('Service categories'),
          CategoryMultiSelect(selected: _categories, onChanged: (Set<String> s) => setState(() => _categories
            ..clear()
            ..addAll(s))),
          const SizedBox(height: FxSpace.s6),
          const FxSectionTitle('Working areas'),
          AreaMultiSelect(selected: _areas, onChanged: (Set<String> s) => setState(() => _areas
            ..clear()
            ..addAll(s))),
          const SizedBox(height: FxSpace.s6),
          FxButton(label: 'Save changes', size: FxButtonSize.lg, loading: _busy, onPressed: _save),
        ]),
      ),
    );
  }
}
