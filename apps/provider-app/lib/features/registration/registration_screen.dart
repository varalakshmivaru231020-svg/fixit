import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/models/models.dart';
import '../../core/providers.dart';
import '../../core/repositories/technician_repository.dart';
import '../../core/theme/tokens.dart';
import '../../core/utils/validators.dart';
import '../../core/widgets/widgets.dart';
import '../auth/auth_controller.dart';
import '../location/location_tracker.dart';
import 'registration_widgets.dart';

/// Seven-step registration wizard. Saves via technician.register, then technician.updateBank.
class RegistrationScreen extends ConsumerStatefulWidget {
  const RegistrationScreen({super.key});

  @override
  ConsumerState<RegistrationScreen> createState() => _RegistrationScreenState();
}

class _RegistrationScreenState extends ConsumerState<RegistrationScreen> {
  static const List<String> _titles = <String>[
    'About you',
    'Your address',
    'Experience and skills',
    'Service categories',
    'Working areas',
    'Bank details',
    'Emergency contact',
  ];

  int _step = 0;
  bool _submitting = false;
  final List<GlobalKey<FormState>> _forms = List<GlobalKey<FormState>>.generate(7, (_) => GlobalKey<FormState>());

  // Step 1
  final TextEditingController _name = TextEditingController();
  final TextEditingController _email = TextEditingController();
  // Step 2
  final TextEditingController _line1 = TextEditingController();
  final TextEditingController _line2 = TextEditingController();
  final TextEditingController _area = TextEditingController();
  final TextEditingController _city = TextEditingController();
  final TextEditingController _state = TextEditingController();
  final TextEditingController _pincode = TextEditingController();
  double? _lat;
  double? _lng;
  bool _locating = false;
  // Step 3
  final TextEditingController _years = TextEditingController();
  final TextEditingController _skillInput = TextEditingController();
  final List<String> _skills = <String>[];
  // Step 4/5
  final Set<String> _categoryIds = <String>{};
  final Set<String> _areaIds = <String>{};
  // Step 6
  final TextEditingController _holder = TextEditingController();
  final TextEditingController _account = TextEditingController();
  final TextEditingController _accountConfirm = TextEditingController();
  final TextEditingController _ifsc = TextEditingController();
  // Step 7
  final TextEditingController _ecName = TextEditingController();
  final TextEditingController _ecPhone = TextEditingController();

  @override
  void dispose() {
    for (final TextEditingController c in <TextEditingController>[_name, _email, _line1, _line2, _area, _city, _state, _pincode, _years, _skillInput, _holder, _account, _accountConfirm, _ifsc, _ecName, _ecPhone]) {
      c.dispose();
    }
    super.dispose();
  }

  bool _validateStep() {
    switch (_step) {
      case 2:
        final bool ok = _forms[2].currentState?.validate() ?? false;
        if (ok && _skills.isEmpty) {
          FxToast.error(context, 'Add at least one skill.');
          return false;
        }
        return ok;
      case 3:
        if (_categoryIds.isEmpty) {
          FxToast.error(context, 'Choose at least one category.');
          return false;
        }
        return true;
      case 4:
        if (_areaIds.isEmpty) {
          FxToast.error(context, 'Choose at least one working area.');
          return false;
        }
        return true;
      default:
        return _forms[_step].currentState?.validate() ?? true;
    }
  }

  void _next() {
    if (!_validateStep()) return;
    if (_step < _titles.length - 1) {
      setState(() => _step++);
    } else {
      _submit();
    }
  }

  void _back() {
    if (_step > 0) setState(() => _step--);
  }

  Future<void> _useCurrentLocation() async {
    setState(() => _locating = true);
    final Position? p = await tryGetPosition();
    if (!mounted) return;
    setState(() {
      _locating = false;
      _lat = p?.latitude;
      _lng = p?.longitude;
    });
    if (p == null) {
      FxToast.error(context, 'Could not get your location. Check location permission and try again.');
    } else {
      FxToast.success(context, 'Location captured.');
    }
  }

  void _addSkill() {
    final String s = _skillInput.text.trim();
    if (s.isEmpty) return;
    if (_skills.any((String x) => x.toLowerCase() == s.toLowerCase())) {
      _skillInput.clear();
      return;
    }
    setState(() {
      _skills.add(s);
      _skillInput.clear();
    });
  }

  Future<void> _submit() async {
    if (_submitting) return;
    setState(() => _submitting = true);
    final TechnicianRepository repo = ref.read(technicianRepositoryProvider);
    final Technician? me = ref.read(currentTechnicianProvider);
    try {
      final RegistrationInput input = RegistrationInput(
        name: _name.text.trim(),
        email: _email.text.trim().isEmpty ? null : _email.text.trim(),
        experienceYears: int.tryParse(_years.text.trim()) ?? 0,
        skills: List<String>.unmodifiable(_skills),
        categoryIds: _categoryIds.toList(),
        serviceAreaIds: _areaIds.toList(),
        address: Address(
          id: '',
          label: 'Home',
          contactName: _name.text.trim(),
          contactPhone: me?.phone ?? '',
          line1: _line1.text.trim(),
          line2: _line2.text.trim(),
          area: _area.text.trim(),
          city: _city.text.trim(),
          state: _state.text.trim(),
          pincode: _pincode.text.trim(),
          lat: _lat,
          lng: _lng,
        ),
        emergencyContactName: _ecName.text.trim(),
        emergencyContactPhone: _ecPhone.text.trim().isEmpty ? null : '+91${_ecPhone.text.trim()}',
      );
      Technician created = await repo.register(input);
      try {
        final BankDetails? bank = await repo.updateBank(accountHolder: _holder.text.trim(), accountNumber: _account.text.trim(), ifsc: _ifsc.text.trim().toUpperCase());
        if (bank != null) created = created.copyWith(bank: bank);
      } catch (e) {
        if (mounted) FxToast.error(context, e, fallback: 'Profile saved, but bank details could not be saved. Add them later from Profile.');
      }
      ref.read(authControllerProvider.notifier).setTechnician(created);
      if (mounted) FxToast.success(context, 'Profile created. Next, verify your identity.');
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final TextTheme t = Theme.of(context).textTheme;
    final bool last = _step == _titles.length - 1;
    return Scaffold(
      appBar: AppBar(
        leading: _step == 0 ? null : FxIconButton(icon: LucideIcons.arrowLeft, label: 'Previous step', onPressed: _submitting ? null : _back),
        title: Text('Step ${_step + 1} of ${_titles.length}', style: t.labelMedium?.copyWith(color: FxColors.textMuted)),
        actions: <Widget>[
          FxIconButton(icon: LucideIcons.logOut, label: 'Sign out', onPressed: () => ref.read(authControllerProvider.notifier).logout()),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: <Widget>[
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: FxSpace.s6),
              child: Semantics(
                label: 'Registration progress, step ${_step + 1} of ${_titles.length}',
                child: ClipRRect(
                  borderRadius: FxRadius.pill,
                  child: LinearProgressIndicator(value: (_step + 1) / _titles.length, minHeight: 6),
                ),
              ),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(FxSpace.s6),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    Semantics(header: true, child: Text(_titles[_step], style: t.headlineLarge)),
                    const SizedBox(height: FxSpace.s6),
                    _buildStep(),
                  ],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(FxSpace.s6, FxSpace.s2, FxSpace.s6, FxSpace.s4),
              child: FxButton(
                label: last ? 'Create my profile' : 'Continue',
                size: FxButtonSize.lg,
                fullWidth: true,
                loading: _submitting,
                trailingIcon: last ? null : LucideIcons.arrowRight,
                onPressed: _next,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStep() {
    switch (_step) {
      case 0:
        return Form(
          key: _forms[0],
          child: Column(children: <Widget>[
            FxTextField(label: 'Full name', controller: _name, hint: 'As printed on your Aadhaar', validator: FxValidators.name, textCapitalization: TextCapitalization.words, autofocus: true),
            const SizedBox(height: FxSpace.s4),
            FxTextField(label: 'Email', controller: _email, hint: 'you@example.com', optional: true, keyboardType: TextInputType.emailAddress, validator: FxValidators.optionalEmail),
          ]),
        );
      case 1:
        return Form(
          key: _forms[1],
          child: Column(children: <Widget>[
            FxTextField(label: 'House / flat, street', controller: _line1, validator: (String? v) => FxValidators.required(v, label: 'Address line')),
            const SizedBox(height: FxSpace.s4),
            FxTextField(label: 'Landmark', controller: _line2, optional: true),
            const SizedBox(height: FxSpace.s4),
            FxTextField(label: 'Area / locality', controller: _area, validator: (String? v) => FxValidators.required(v, label: 'Area')),
            const SizedBox(height: FxSpace.s4),
            Row(children: <Widget>[
              Expanded(child: FxTextField(label: 'City', controller: _city, validator: (String? v) => FxValidators.required(v, label: 'City'))),
              const SizedBox(width: FxSpace.s3),
              Expanded(child: FxTextField(label: 'State', controller: _state, validator: (String? v) => FxValidators.required(v, label: 'State'))),
            ]),
            const SizedBox(height: FxSpace.s4),
            FxTextField(label: 'Pincode', controller: _pincode, keyboardType: TextInputType.number, maxLength: 6, inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly], validator: FxValidators.pincode),
            const SizedBox(height: FxSpace.s5),
            FxCard(
              child: Row(children: <Widget>[
                Icon(_lat == null ? LucideIcons.locateFixed : LucideIcons.checkCircle2, color: _lat == null ? FxColors.primary : FxColors.success),
                const SizedBox(width: FxSpace.s3),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
                    Text('Working location', style: Theme.of(context).textTheme.titleMedium),
                    Text(_lat == null ? 'Capture your current position to get jobs nearby.' : 'Captured (${_lat!.toStringAsFixed(4)}, ${_lng!.toStringAsFixed(4)})', style: Theme.of(context).textTheme.bodySmall),
                  ]),
                ),
                const SizedBox(width: FxSpace.s2),
                FxButton(label: _lat == null ? 'Use GPS' : 'Update', size: FxButtonSize.sm, variant: FxButtonVariant.outline, loading: _locating, onPressed: _useCurrentLocation),
              ]),
            ),
          ]),
        );
      case 2:
        return Form(
          key: _forms[2],
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: <Widget>[
            FxTextField(label: 'Years of experience', controller: _years, keyboardType: TextInputType.number, maxLength: 2, inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly], validator: FxValidators.experience),
            const SizedBox(height: FxSpace.s4),
            FxTextField(
              label: 'Skills',
              controller: _skillInput,
              hint: 'e.g. Split AC servicing',
              helper: 'Press add after each skill.',
              textInputAction: TextInputAction.done,
              textCapitalization: TextCapitalization.sentences,
              onFieldSubmitted: (_) => _addSkill(),
              suffix: FxIconButton(icon: LucideIcons.plus, label: 'Add skill', onPressed: _addSkill),
            ),
            const SizedBox(height: FxSpace.s3),
            FxChipGroup(
              labels: _skills,
              onRemove: (String s) => setState(() => _skills.remove(s)),
              emptyText: 'No skills added yet.',
            ),
          ]),
        );
      case 3:
        return CategoryMultiSelect(selected: _categoryIds, onChanged: (Set<String> s) => setState(() => _categoryIds
          ..clear()
          ..addAll(s)));
      case 4:
        return AreaMultiSelect(selected: _areaIds, onChanged: (Set<String> s) => setState(() => _areaIds
          ..clear()
          ..addAll(s)));
      case 5:
        return Form(
          key: _forms[5],
          child: Column(children: <Widget>[
            const FxInlineAlert(message: 'Payouts are sent to this account every week. Make sure the name matches your bank records.'),
            const SizedBox(height: FxSpace.s4),
            FxTextField(label: 'Account holder name', controller: _holder, textCapitalization: TextCapitalization.words, validator: FxValidators.name),
            const SizedBox(height: FxSpace.s4),
            FxTextField(label: 'Account number', controller: _account, keyboardType: TextInputType.number, obscureText: true, inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly], validator: FxValidators.accountNumber),
            const SizedBox(height: FxSpace.s4),
            FxTextField(label: 'Re-enter account number', controller: _accountConfirm, keyboardType: TextInputType.number, inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly], validator: (String? v) => FxValidators.confirmAccount(v, _account.text)),
            const SizedBox(height: FxSpace.s4),
            FxTextField(label: 'IFSC code', controller: _ifsc, hint: 'HDFC0001234', textCapitalization: TextCapitalization.characters, maxLength: 11, inputFormatters: <TextInputFormatter>[UpperCaseTextFormatter(), LengthLimitingTextInputFormatter(11)], validator: FxValidators.ifsc),
          ]),
        );
      default:
        return Form(
          key: _forms[6],
          child: Column(children: <Widget>[
            Text('Someone we can reach if there is an emergency during a job.', style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: FxColors.textMuted)),
            const SizedBox(height: FxSpace.s4),
            FxTextField(label: 'Contact name', controller: _ecName, optional: true, textCapitalization: TextCapitalization.words),
            const SizedBox(height: FxSpace.s4),
            FxTextField(
              label: 'Contact mobile',
              controller: _ecPhone,
              optional: true,
              prefixText: '+91  ',
              keyboardType: TextInputType.phone,
              maxLength: 10,
              inputFormatters: <TextInputFormatter>[FilteringTextInputFormatter.digitsOnly],
              validator: (String? v) => (v == null || v.isEmpty) ? null : FxValidators.phone(v),
            ),
          ]),
        );
    }
  }
}
