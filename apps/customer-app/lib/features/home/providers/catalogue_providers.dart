import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/models.dart';
import '../../../core/providers/app_providers.dart';
import '../../../core/providers/paged_notifier.dart';
import '../../../core/repositories/catalogue_repository.dart';

final FutureProvider<List<ServiceCategory>> categoriesProvider = FutureProvider<List<ServiceCategory>>((Ref ref) async {
  final List<ServiceCategory> list = await ref.watch(catalogueRepositoryProvider).categories();
  list.sort((ServiceCategory a, ServiceCategory b) => a.displayOrder.compareTo(b.displayOrder));
  return list.where((ServiceCategory c) => c.active).toList();
});

final FutureProvider<FeaturedServices> featuredProvider = FutureProvider<FeaturedServices>((Ref ref) {
  final String? areaId = ref.watch(appPrefsProvider).areaId;
  return ref.watch(catalogueRepositoryProvider).featured(areaId: areaId);
});

final FutureProvider<List<PromoBanner>> bannersProvider = FutureProvider<List<PromoBanner>>((Ref ref) async {
  final List<PromoBanner> list = await ref.watch(catalogueRepositoryProvider).banners();
  list.sort((PromoBanner a, PromoBanner b) => a.displayOrder.compareTo(b.displayOrder));
  return list.where((PromoBanner b) => b.active).toList();
});

final FutureProvider<List<ServiceArea>> areasProvider =
    FutureProvider<List<ServiceArea>>((Ref ref) => ref.watch(catalogueRepositoryProvider).areas());

final FutureProvider<List<Faq>> faqsProvider = FutureProvider<List<Faq>>((Ref ref) => ref.watch(catalogueRepositoryProvider).faqs());

final FutureProvider<List<Coupon>> couponsProvider =
    FutureProvider<List<Coupon>>((Ref ref) => ref.watch(customerRepositoryProvider).coupons());

/// Query for the service list. Records give value equality for family keys.
typedef ServiceQuery = ({String? categoryId, String? q, ServiceSort sort});

class ServicesPaged extends PagedAsyncNotifier<Service, ServiceQuery> {
  @override
  Future<Paginated<Service>> fetchPage(int page) => ref.read(catalogueRepositoryProvider).services(
        params: ListParams(page: page, pageSize: PagedAsyncNotifier.pageSize, q: arg.q),
        categoryId: arg.categoryId,
        areaId: ref.read(appPrefsProvider).areaId,
        sort: arg.sort,
      );
}

final AsyncNotifierProviderFamily<ServicesPaged, Paginated<Service>, ServiceQuery> servicesProvider =
    AsyncNotifierProvider.family<ServicesPaged, Paginated<Service>, ServiceQuery>(ServicesPaged.new);

final FutureProviderFamily<Service, String> serviceProvider =
    FutureProvider.family<Service, String>((Ref ref, String idOrSlug) => ref.watch(catalogueRepositoryProvider).service(idOrSlug));

class ServiceReviewsPaged extends PagedAsyncNotifier<Review, String> {
  @override
  Future<Paginated<Review>> fetchPage(int page) => ref
      .read(catalogueRepositoryProvider)
      .reviews(arg, params: ListParams(page: page, pageSize: PagedAsyncNotifier.pageSize));
}

final AsyncNotifierProviderFamily<ServiceReviewsPaged, Paginated<Review>, String> serviceReviewsProvider =
    AsyncNotifierProvider.family<ServiceReviewsPaged, Paginated<Review>, String>(ServiceReviewsPaged.new);

/// Slots for the cart's services on a given yyyy-MM-dd date.
typedef SlotQuery = ({String date, String serviceIds});

final FutureProviderFamily<List<TimeSlot>, SlotQuery> slotsProvider = FutureProvider.family<List<TimeSlot>, SlotQuery>(
  (Ref ref, SlotQuery q) => ref.watch(catalogueRepositoryProvider).slots(
        serviceIds: q.serviceIds.split(',').where((String s) => s.isNotEmpty).toList(),
        date: q.date,
        areaId: ref.watch(appPrefsProvider).areaId,
      ),
);

/// Current service area label shown in the home header.
class AreaController extends Notifier<({String? id, String name})> {
  @override
  ({String? id, String name}) build() {
    final String? name = ref.read(appPrefsProvider).areaName;
    return (id: ref.read(appPrefsProvider).areaId, name: name ?? 'Select your area');
  }

  Future<void> select(ServiceArea area) async {
    await ref.read(appPrefsProvider).setArea(id: area.id, name: area.name);
    state = (id: area.id, name: area.name);
    ref.invalidate(featuredProvider);
  }
}

final NotifierProvider<AreaController, ({String? id, String name})> areaProvider =
    NotifierProvider<AreaController, ({String? id, String name})>(AreaController.new);
