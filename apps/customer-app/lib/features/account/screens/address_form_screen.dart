import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/models/models.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/providers/auth_controller.dart';
import '../../../core/services/location_service.dart';
import '../../../core/theme/tokens.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/widgets.dart';
import '../../checkout/providers/checkout_controller.dart';
import '../providers/account_providers.dart';
import '../widgets/address_tile.dart';

/// Create or edit an address. With [addressId] the form is pre-filled from the saved list.
class AddressFormScreen extends ConsumerStatefulWidget {
  const AddressFormScreen({super.key, this.addressId});

  final String? addressId;

  @override
  ConsumerState<AddressFormScreen> createState() => _AddressFormScreenState();
}

class _AddressFormScreenState extends ConsumerState<AddressFormScreen> {
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _contactName = TextEditingController();
  final TextEditingController _contactPhone = TextEditingController();
  final TextEditingController _line1 = TextEditingController();
  final TextEditingController _line2 = TextEditingController();
  final TextEditingController _area = TextEditingController();
  final TextEditingController _city = TextEditingController();
  final TextEditingController _state = TextEditingController();
  final TextEditingController _pincode = TextEditingController();
  final TextEditingController _instructions = TextEditingController();

  AddressLabel _label = AddressLabel.home;
  bool _isDefault = false;
  double? _lat;
  double? _lng;
  bool _saving = false;
  bool _locating = false;
  bool _filled = false;
  Map<String, String> _serverErrors = <String, String>{};

  bool get _editing => widget.addressId != null;

  @override
  void initState() {
    super.initState();
    if (!_editing) {
      final Customer? me = ref.read(currentCustomerProvider);
      _contactName.text = me?.name ?? '';
      _contactPhone.text = me?.phone ?? '';
      _filled = true;
    }
  }

  @override
  void dispose() {
    for (final TextEditingController c in <TextEditingController>[
      _contactName,
      _contactPhone,
      _line1,
      _line2,
      _area,
      _city,
      _state,
      _pincode,
      _instructions,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  void _fill(Address a) {
    if (_filled) return;
    _filled = true;
    _label = a.label;
    _contactName.text = a.contactName;
    _contactPhone.text = a.contactPhone;
    _line1.text = a.line1;
    _line2.text = a.line2 ?? '';
    _area.text = a.area;
    _city.text = a.city;
    _state.text = a.state;
    _pincode.text = a.pincode;
    _instructions.text = a.instructions ?? '';
    _isDefault = a.isDefault;
    _lat = a.lat;
    _lng = a.lng;
  }

  Future<void> _useLocation() async {
    if (_locating) return;
    setState(() => _locating = true);
    final LocationResult result = await ref.read(locationServiceProvider).currentPosition();
    if (!mounted) return;
    setState(() {
      _locating = false;
      if (result.ok) {
        _lat = result.lat;
        _lng = result.lng;
      }
    });
    if (result.ok) {
      FxToast.success(context, 'Location pinned. It helps the technician find you.');
    } else {
      FxToast.error(context, result.error ?? 'Could not get your location.');
    }
  }

  String? _err(String field) => _serverErrors[field];

  Future<void> _save() async {
    setState(() => _serverErrors = <String, String>{});
    if (!(_form.currentState?.validate() ?? false) || _saving) return;
    setState(() => _saving = true);

    final Address draft = Address(
      id: widget.addressId ?? '',
      label: _label,
      contactName: _contactName.text.trim(),
      contactPhone: _contactPhone.text.trim(),
      line1: _line1.text.trim(),
      line2: _line2.text.trim(),
      area: _area.text.trim(),
      city: _city.text.trim(),
      state: _state.text.trim(),
      pincode: _pincode.text.trim(),
      instructions: _instructions.text.trim(),
      lat: _lat,
      lng: _lng,
      isDefault: _isDefault,
    );

    try {
      final Address saved = _editing
          ? await ref.read(customerRepositoryProvider).updateAddress(widget.addressId!, draft.toCreateJson())
          : await ref.read(customerRepositoryProvider).createAddress(draft);
      ref.invalidate(addressesProvider);
      // A new address is almost always the one the user wants for the checkout in progress.
      final String? selectedId = ref.read(checkoutProvider).address?.id;
      if (!_editing || selectedId == saved.id) ref.read(checkoutProvider.notifier).setAddress(saved);
      if (!mounted) return;
      FxToast.success(context, _editing ? 'Address updated' : 'Address saved');
      context.pop();
    } on ApiException catch (e) {
      if (!mounted) return;
      final Map<String, String> errors = <String, String>{};
      for (final String f in <String>['contactName', 'contactPhone', 'line1', 'line2', 'area', 'city', 'state', 'pincode']) {
        final String? m = e.fieldError(f);
        if (m != null) errors[f] = m;
      }
      if (errors.isEmpty) {
        FxToast.error(context, e);
      } else {
        setState(() => _serverErrors = errors);
      }
    } catch (e) {
      if (mounted) FxToast.error(context, e);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final String title = _editing ? 'Edit address' : 'Add address';
    if (!_editing) return _scaffold(title, _formBody());

    final AsyncValue<List<Address>> addresses = ref.watch(addressesProvider);
    return _scaffold(
      title,
      FxAsyncView<List<Address>>(
        value: addresses,
        loading: () => const FxSkeletonList(count: 4),
        onRetry: () => ref.invalidate(addressesProvider),
        data: (List<Address> list) {
          Address? found;
          for (final Address a in list) {
            if (a.id == widget.addressId) found = a;
          }
          if (found == null) {
            return FxEmptyState(
              icon: LucideIcons.mapPin,
              title: 'Address not found',
              message: 'It may have been deleted on another device.',
              actionLabel: 'Go back',
              onAction: () => context.pop(),
            );
          }
          _fill(found);
          return _formBody();
        },
      ),
    );
  }

  Widget _scaffold(String title, Widget body) => Scaffold(appBar: AppBar(title: Text(title)), body: body);

  Widget _formBody() {
    final FxSemanticColors c = context.fx;
    final TextTheme t = Theme.of(context).textTheme;
    const SizedBox gap = SizedBox(height: FxSpacing.s4);

    return Column(
      children: <Widget>[
        Expanded(
          child: Form(
            key: _form,
            child: ListView(
              padding: const EdgeInsets.all(FxSpacing.s4),
              children: <Widget>[
                Text('Save as', style: t.titleSmall),
                const SizedBox(height: FxSpacing.s2),
                Wrap(
                  spacing: FxSpacing.s2,
                  children: <Widget>[
                    for (final AddressLabel l in AddressLabel.values)
                      FxChoiceChip(
                        label: l.value,
                        icon: addressLabelIcon(l),
                        selected: _label == l,
                        onSelected: () => setState(() => _label = l),
                      ),
                  ],
                ),
                gap,
                FxTextField(
                  controller: _line1,
                  label: 'Flat, house number, building',
                  errorText: _err('line1'),
                  validator: (String? v) => (v == null || v.trim().length < 3) ? 'Enter flat, house number and building' : null,
                  textCapitalization: TextCapitalization.words,
                  textInputAction: TextInputAction.next,
                  autofillHints: const <String>[AutofillHints.streetAddressLine1],
                ),
                gap,
                FxTextField(
                  controller: _line2,
                  label: 'Street or landmark (optional)',
                  errorText: _err('line2'),
                  textCapitalization: TextCapitalization.words,
                  textInputAction: TextInputAction.next,
                  autofillHints: const <String>[AutofillHints.streetAddressLine2],
                ),
                gap,
                FxTextField(
                  controller: _area,
                  label: 'Area or locality',
                  errorText: _err('area'),
                  validator: (String? v) => (v == null || v.trim().length < 2) ? 'Enter the area or locality' : null,
                  textCapitalization: TextCapitalization.words,
                  textInputAction: TextInputAction.next,
                ),
                gap,
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Expanded(
                      child: FxTextField(
                        controller: _city,
                        label: 'City',
                        errorText: _err('city'),
                        validator: (String? v) => (v == null || v.trim().length < 2) ? 'Enter the city' : null,
                        textCapitalization: TextCapitalization.words,
                        textInputAction: TextInputAction.next,
                        autofillHints: const <String>[AutofillHints.addressCity],
                      ),
                    ),
                    const SizedBox(width: FxSpacing.s3),
                    Expanded(
                      child: FxTextField(
                        controller: _pincode,
                        label: 'Pincode',
                        errorText: _err('pincode'),
                        validator: Validators.pincode,
                        keyboardType: TextInputType.number,
                        inputFormatters: <TextInputFormatter>[
                          FilteringTextInputFormatter.digitsOnly,
                          LengthLimitingTextInputFormatter(6),
                        ],
                        textInputAction: TextInputAction.next,
                        autofillHints: const <String>[AutofillHints.postalCode],
                      ),
                    ),
                  ],
                ),
                gap,
                FxTextField(
                  controller: _state,
                  label: 'State',
                  errorText: _err('state'),
                  validator: (String? v) => (v == null || v.trim().length < 2) ? 'Enter the state' : null,
                  textCapitalization: TextCapitalization.words,
                  textInputAction: TextInputAction.next,
                  autofillHints: const <String>[AutofillHints.addressState],
                ),
                gap,
                FxCard(
                  color: c.surfaceSunken,
                  child: Row(
                    children: <Widget>[
                      Icon(LucideIcons.mapPin, size: 20, color: _lat == null ? c.textSubtle : c.success),
                      const SizedBox(width: FxSpacing.s3),
                      Expanded(
                        child: Text(
                          _lat == null ? 'Pin your location so the technician can find you faster.' : 'Location pinned to this address.',
                          style: t.bodyMedium?.copyWith(color: c.textMuted),
                        ),
                      ),
                      const SizedBox(width: FxSpacing.s2),
                      FxButton(
                        label: _lat == null ? 'Use current' : 'Update',
                        variant: FxButtonVariant.outline,
                        size: FxButtonSize.sm,
                        loading: _locating,
                        onPressed: _useLocation,
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: FxSpacing.s6),
                Text('Contact at this address', style: t.titleSmall),
                const SizedBox(height: FxSpacing.s2),
                FxTextField(
                  controller: _contactName,
                  label: 'Contact name',
                  errorText: _err('contactName'),
                  validator: (String? v) => (v == null || v.trim().length < 2) ? 'Enter the contact name' : null,
                  textCapitalization: TextCapitalization.words,
                  textInputAction: TextInputAction.next,
                  autofillHints: const <String>[AutofillHints.name],
                ),
                gap,
                FxTextField(
                  controller: _contactPhone,
                  label: 'Contact mobile number',
                  prefixText: '+91 ',
                  errorText: _err('contactPhone'),
                  validator: Validators.phone,
                  keyboardType: TextInputType.phone,
                  inputFormatters: <TextInputFormatter>[
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(10),
                  ],
                  textInputAction: TextInputAction.next,
                  autofillHints: const <String>[AutofillHints.telephoneNumberNational],
                ),
                gap,
                FxTextField(
                  controller: _instructions,
                  label: 'Directions for the technician (optional)',
                  hint: 'Gate code, floor, nearby landmark...',
                  maxLines: 3,
                  minLines: 2,
                  maxLength: 200,
                  textCapitalization: TextCapitalization.sentences,
                ),
                SwitchListTile.adaptive(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Use as my default address'),
                  value: _isDefault,
                  onChanged: (bool v) => setState(() => _isDefault = v),
                ),
              ],
            ),
          ),
        ),
        FxBottomBar(
          child: FxButton(
            label: _editing ? 'Save changes' : 'Save address',
            expand: true,
            size: FxButtonSize.lg,
            loading: _saving,
            onPressed: _save,
          ),
        ),
      ],
    );
  }
}
