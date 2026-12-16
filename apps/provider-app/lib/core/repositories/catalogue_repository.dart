import '../models/models.dart';
import '../network/api_client.dart';
import '../utils/json.dart';

/// Mirrors endpoints.ts `catalogue.categories` and `catalogue.areas`.
class CatalogueRepository {
  const CatalogueRepository(this._api);
  final ApiClient _api;

  Future<List<ServiceCategory>> categories() async {
    final dynamic res = await _api.get('/catalogue/categories');
    final List<ServiceCategory> list = asListOf<ServiceCategory>(res, ServiceCategory.fromJson);
    list.sort((ServiceCategory a, ServiceCategory b) => a.displayOrder.compareTo(b.displayOrder));
    return list;
  }

  Future<List<ServiceArea>> areas() async {
    final dynamic res = await _api.get('/catalogue/areas');
    return asListOf<ServiceArea>(res, ServiceArea.fromJson);
  }
}
