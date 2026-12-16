import '../../core/models/models.dart';

/// What the primary button on the job detail screen does for a given booking state.
enum JobPrimaryAction {
  startTravelling,
  markArrived,
  enterStartOtp,
  completeJob,
  collectPayment,
  none;

  String get label {
    switch (this) {
      case JobPrimaryAction.startTravelling:
        return 'Start travelling';
      case JobPrimaryAction.markArrived:
        return 'Mark arrived';
      case JobPrimaryAction.enterStartOtp:
        return 'Enter start OTP';
      case JobPrimaryAction.completeJob:
        return 'Complete job';
      case JobPrimaryAction.collectPayment:
        return 'Collect payment';
      case JobPrimaryAction.none:
        return '';
    }
  }
}

/// Pure mapping used by the detail screen and its tests.
/// Status machine: TECHNICIAN_ACCEPTED/CONFIRMED -> ON_THE_WAY -> ARRIVED -> (otp) IN_PROGRESS -> COMPLETED -> (pay after service) collect.
JobPrimaryAction primaryActionFor(Booking booking) {
  switch (booking.status) {
    case BookingStatus.confirmed:
    case BookingStatus.technicianAssigned:
    case BookingStatus.technicianAccepted:
      return JobPrimaryAction.startTravelling;
    case BookingStatus.onTheWay:
      return JobPrimaryAction.markArrived;
    case BookingStatus.arrived:
      return JobPrimaryAction.enterStartOtp;
    case BookingStatus.inProgress:
      return JobPrimaryAction.completeJob;
    case BookingStatus.completed:
      return booking.needsCollection ? JobPrimaryAction.collectPayment : JobPrimaryAction.none;
    case BookingStatus.pending:
    case BookingStatus.cancelled:
    case BookingStatus.refundPending:
    case BookingStatus.refunded:
    case BookingStatus.unknown:
      return JobPrimaryAction.none;
  }
}

/// Completing requires every required checklist item and at least one after photo.
/// Returns the blocking reason or null when the job can be completed.
String? completionBlocker(JobDetail job) {
  if (!job.requiredChecklistDone) return 'Finish all required job steps first.';
  final JobPhotos photos = job.booking.photos ?? JobPhotos.empty;
  if (photos.before.isEmpty) return 'Add at least one before photo.';
  if (photos.after.isEmpty) return 'Add at least one after photo.';
  return null;
}

/// Human steps shown in the "Job steps" checklist header area, derived from the status.
bool stepReached(BookingStatus status, BookingStatus milestone) => _rank(status) >= _rank(milestone);

int _rank(BookingStatus s) {
  switch (s) {
    case BookingStatus.pending:
      return 0;
    case BookingStatus.confirmed:
    case BookingStatus.technicianAssigned:
    case BookingStatus.technicianAccepted:
      return 1;
    case BookingStatus.onTheWay:
      return 2;
    case BookingStatus.arrived:
      return 3;
    case BookingStatus.inProgress:
      return 4;
    case BookingStatus.completed:
      return 5;
    case BookingStatus.cancelled:
    case BookingStatus.refundPending:
    case BookingStatus.refunded:
    case BookingStatus.unknown:
      return -1;
  }
}
