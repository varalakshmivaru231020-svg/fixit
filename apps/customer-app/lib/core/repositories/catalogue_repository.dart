import '../models/models.dart';
import '../network/api_client.dart';

/// Sort keys accepted by GET /catalogue/services.
enum ServiceSort {
  popular('popular', 'Most booked'),
  priceAsc('price_asc', 'Price: low to high'),
  priceDesc('price_desc', 'Price: high to low'),
  rating('rating', 'Top rated'),
  newest('newest', 'Newest');

  const ServiceSort(this.value, this.label);
  final String value;
  final String label;
}

class CatalogueRepository {
  CatalogueRepository(this._api);

  final ApiClient _api;

  /// GET /catalogue/categories
  Future<List<ServiceCategory>> categories() => _api.get<List<ServiceCategory>>(
        '/catalogue/categories',
        decode: (dynamic d) => decodeList(d, ServiceCategory.fromJson),
      );

  /// GET /catalogue/services
  Future<Paginated<Service>> services({
    ListParams params = const ListParams(),
    String? categoryId,
    String? areaId,
    int? minPrice,
    int? maxPrice,
    ServiceSort? sort,
  }) =>
      _api.get<Paginated<Service>>(
        '/catalogue/services',
        query: <String, dynamic>{
          ...params.toQuery(),
          'categoryId': categoryId,
          'areaId': areaId,
          'minPrice': minPrice,
          'maxPrice': maxPrice,
          if (sort != null) 'sort': sort.value,
        },
        decode: (dynamic d) => decodePaginated(d, Service.fromJson),
      );

  /// GET /catalogue/services/:idOrSlug
  Future<Service> service(String idOrSlug) =>
      _api.get<Service>('/catalogue/services/$idOrSlug', decode: (dynamic d) => decodeObject(d, Service.fromJson));

  /// GET /catalogue/featured
  Future<FeaturedServices> featured({String? areaId}) => _api.get<FeaturedServices>(
        '/catalogue/featured',
        query: <String, dynamic>{'areaId': areaId},
        decode: (dynamic d) => decodeObject(d, FeaturedServices.fromJson),
      );

  /// GET /catalogue/banners
  Future<List<PromoBanner>> banners() =>
      _api.get<List<PromoBanner>>('/catalogue/banners', decode: (dynamic d) => decodeList(d, PromoBanner.fromJson));

  /// GET /catalogue/areas
  Future<List<ServiceArea>> areas() =>
      _api.get<List<ServiceArea>>('/catalogue/areas', decode: (dynamic d) => decodeList(d, ServiceArea.fromJson));

  /// GET /catalogue/areas/check
  Future<AreaCheck> checkArea(String pincode) => _api.get<AreaCheck>(
        '/catalogue/areas/check',
        query: <String, dynamic>{'pincode': pincode},
        decode: (dynamic d) => decodeObject(d, AreaCheck.fromJson),
      );

  /// GET /catalogue/slots
  Future<List<TimeSlot>> slots({required List<String> serviceIds, required String date, String? areaId}) =>
      _api.get<List<TimeSlot>>(
        '/catalogue/slots',
        query: <String, dynamic>{'serviceIds': serviceIds.join(','), 'date': date, 'areaId': areaId},
        decode: (dynamic d) => decodeList(d, TimeSlot.fromJson),
      );

  /// GET /catalogue/services/:id/reviews
  Future<Paginated<Review>> reviews(String serviceId, {ListParams params = const ListParams()}) =>
      _api.get<Paginated<Review>>(
        '/catalogue/services/$serviceId/reviews',
        query: params.toQuery(),
        decode: (dynamic d) => decodePaginated(d, Review.fromJson),
      );

  /// GET /catalogue/faqs
  Future<List<Faq>> faqs() => _api.get<List<Faq>>('/catalogue/faqs', decode: (dynamic d) => decodeList(d, Faq.fromJson));
}
