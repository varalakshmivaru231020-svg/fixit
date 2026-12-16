import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'models/models.dart';
import 'network/api_client.dart';
import 'repositories/auth_repository.dart';
import 'repositories/catalogue_repository.dart';
import 'repositories/technician_repository.dart';

/// Dependency graph. [apiClientProvider] is overridden in bootstrap with the configured client.
final Provider<ApiClient> apiClientProvider = Provider<ApiClient>((Ref ref) {
  throw UnimplementedError('apiClientProvider must be overridden in bootstrap()');
});

final Provider<AuthRepository> authRepositoryProvider = Provider<AuthRepository>((Ref ref) => AuthRepository(ref.watch(apiClientProvider)));

final Provider<TechnicianRepository> technicianRepositoryProvider =
    Provider<TechnicianRepository>((Ref ref) => TechnicianRepository(ref.watch(apiClientProvider)));

final Provider<CatalogueRepository> catalogueRepositoryProvider =
    Provider<CatalogueRepository>((Ref ref) => CatalogueRepository(ref.watch(apiClientProvider)));

/// Catalogue lookups used by registration and profile editing.
final FutureProvider<List<ServiceCategory>> categoriesProvider =
    FutureProvider<List<ServiceCategory>>((Ref ref) => ref.watch(catalogueRepositoryProvider).categories());

final FutureProvider<List<ServiceArea>> areasProvider =
    FutureProvider<List<ServiceArea>>((Ref ref) => ref.watch(catalogueRepositoryProvider).areas());
