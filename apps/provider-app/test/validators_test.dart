import 'package:fixit_partner/core/utils/validators.dart';
import 'package:fixit_partner/features/kyc/kyc_upload_screen.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('FxValidators', () {
    test('phone', () {
      expect(FxValidators.phone('9876543210'), isNull);
      expect(FxValidators.phone('98765 43210'), isNull);
      expect(FxValidators.phone(''), isNotNull);
      expect(FxValidators.phone('1234567890'), isNotNull);
      expect(FxValidators.phone('98765'), isNotNull);
    });

    test('otp', () {
      expect(FxValidators.otp('123456'), isNull);
      expect(FxValidators.otp('12345'), isNotNull);
      expect(FxValidators.otp('12a456'), isNotNull);
      expect(FxValidators.otp(null), isNotNull);
    });

    test('bank fields', () {
      expect(FxValidators.ifsc('hdfc0001234'), isNull);
      expect(FxValidators.ifsc('HDFC1001234'), isNotNull);
      expect(FxValidators.accountNumber('123456789'), isNull);
      expect(FxValidators.accountNumber('12345'), isNotNull);
      expect(FxValidators.confirmAccount('123456789', '123456789'), isNull);
      expect(FxValidators.confirmAccount('123456780', '123456789'), isNotNull);
    });

    test('profile fields', () {
      expect(FxValidators.name('Ravi Kumar'), isNull);
      expect(FxValidators.name('R'), isNotNull);
      expect(FxValidators.optionalEmail(''), isNull);
      expect(FxValidators.optionalEmail('ravi@example.com'), isNull);
      expect(FxValidators.optionalEmail('ravi@'), isNotNull);
      expect(FxValidators.pincode('560001'), isNull);
      expect(FxValidators.pincode('012345'), isNotNull);
      expect(FxValidators.experience('5'), isNull);
      expect(FxValidators.experience('61'), isNotNull);
      expect(FxValidators.required('  ', label: 'City'), 'City is required');
      expect(FxValidators.minLength('abc', 10), isNotNull);
    });
  });

  group('validateWithdraw', () {
    test('accepts an amount between the minimum and the balance', () {
      expect(validateWithdraw(amountPaise: 60000, availablePaise: 100000, minimumPaise: 50000), isNull);
      expect(validateWithdraw(amountPaise: 100000, availablePaise: 100000, minimumPaise: 50000), isNull);
    });

    test('rejects missing, zero, below-minimum and over-balance amounts', () {
      expect(validateWithdraw(amountPaise: null, availablePaise: 100000, minimumPaise: 50000), 'Enter an amount');
      expect(validateWithdraw(amountPaise: 0, availablePaise: 100000, minimumPaise: 50000), isNotNull);
      expect(validateWithdraw(amountPaise: 40000, availablePaise: 100000, minimumPaise: 50000), 'Minimum withdrawal is \u20B9500');
      expect(validateWithdraw(amountPaise: 150000, availablePaise: 100000, minimumPaise: 50000), 'You can withdraw up to \u20B91000');
    });
  });

  group('validateKycFile', () {
    test('accepts allowed types within the size limit', () {
      expect(validateKycFile(fileName: 'aadhaar.PDF', sizeBytes: 1024), isNull);
      expect(validateKycFile(fileName: 'photo.jpeg', sizeBytes: 1024), isNull);
    });

    test('rejects other types, empty and oversized files', () {
      expect(validateKycFile(fileName: 'doc.docx', sizeBytes: 1024), isNotNull);
      expect(validateKycFile(fileName: 'noextension', sizeBytes: 1024), isNotNull);
      expect(validateKycFile(fileName: 'a.png', sizeBytes: 0), isNotNull);
      expect(validateKycFile(fileName: 'a.png', sizeBytes: 6 * 1024 * 1024), isNotNull);
    });
  });
}
