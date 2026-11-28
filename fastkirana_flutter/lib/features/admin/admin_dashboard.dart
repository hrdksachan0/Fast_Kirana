import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../providers/auth_provider.dart';
import '../../providers/restaurant_provider.dart';
import '../../providers/store_settings_provider.dart';
import '../../providers/store_hub_provider.dart';
import '../../providers/address_provider.dart';
import '../../providers/product_provider.dart';
import '../../providers/hub_availability_provider.dart';
import '../../data/models/restaurant.dart';
import '../../data/models/store_hub.dart';
import '../../data/models/address.dart';
import '../../core/config/app_config.dart';
import '../../data/repositories/product_repository.dart';
import '../../core/network/api_client.dart';
import '../../core/services/supabase_service.dart';
import 'admin_orders_list.dart';
import 'admin_products.dart';
import 'vendor_console_screen.dart';
import 'admin_riders_screen.dart';
import '../../core/theme/responsive.dart';
import '../../widgets/app_confirmation_dialog.dart';
import '../../widgets/store_serviceability_sheet.dart';

class AdminDashboard extends ConsumerStatefulWidget {
  const AdminDashboard({super.key});

  @override
  ConsumerState<AdminDashboard> createState() => _AdminDashboardState();
}

class _AdminDashboardState extends ConsumerState<AdminDashboard> {
  int _currentIndex = 0;

  static const Color primaryRed = Color(0xFFE20A22);

  final List<Widget> _screens = const [
    AdminOrdersScreen(showAppBar: false),
    AdminProductsScreen(showAppBar: false),
    VendorConsoleScreen(showAppBar: false),
    AdminRidersScreen(showAppBar: false),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _bindAssignedHubIfStoreManager();
    });
  }

  void _bindAssignedHubIfStoreManager() {
    final user = ref.read(currentUserProvider);
    if (user != null && user.isStoreManager) {
      final hubs = ref.read(activeStoreHubsProvider).valueOrNull ?? StoreHub.defaultHubs;
      final assignedHub = hubs.cast<StoreHub?>().firstWhere(
        (h) => h?.id == user.assignedStoreId,
        orElse: () => null,
      );
      if (assignedHub != null) {
        _switchToHub(assignedHub, showToast: false);
      }
    }
  }

  void _switchToHub(StoreHub hub, {bool showToast = true}) {
    ref.read(selectedAddressProvider.notifier).state = Address(
      id: 'admin_hub_${hub.id}',
      userId: 'admin',
      label: hub.name,
      houseNo: 'Store Hub',
      street: hub.name,
      area: hub.city,
      city: hub.city,
      pincode: hub.id.contains('224122') ? '224122' : (hub.id.contains('816107') ? '816107' : '209206'),
      latitude: hub.latitude,
      longitude: hub.longitude,
      isDefault: true,
    );
    AppConfig.updateDarkstore(
      lat: hub.latitude,
      lng: hub.longitude,
      address: '${hub.name}, ${hub.city}',
      id: hub.id,
    );
    ProductRepository.invalidateHubCache(hub.id);
    ref.invalidate(homeProductCatalogProvider);
    ref.invalidate(productsProvider(null));
    ref.invalidate(hubAvailabilityProvider);

    if (showToast && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: const Color(0xFF10B981),
          content: Row(
            children: [
              const Icon(Icons.check_circle_rounded, color: Colors.white, size: 18),
              const SizedBox(width: 8),
              Text(
                'Switched to ${hub.name} (${hub.city})',
                style: GoogleFonts.inter(fontWeight: FontWeight.w700),
              ),
            ],
          ),
          behavior: SnackBarBehavior.floating,
          duration: const Duration(seconds: 2),
        ),
      );
    }
  }

  Future<void> _handleLogout() async {
    final shouldLogout = await AppConfirmationDialog.showLogout(
      context: context,
      title: 'Logout Admin?',
      subtitle: 'You will be securely signed out from the Store Operations portal.',
      accountNote: 'Unsaved live metrics and dashboard sessions are preserved in cloud.',
      confirmLabel: 'Sign Out',
    );

    if (shouldLogout == true && mounted) {
      await ref.read(authProvider.notifier).clear();
      if (!mounted) return;
      await ref.read(staffCustomerModeProvider.notifier).setCustomerMode(false);
      if (!mounted) return;
      Navigator.of(context).pushNamedAndRemoveUntil('/home', (route) => false);
    }
  }

  void _openOperationsModal() {
    HapticFeedback.lightImpact();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => const _OperationsBottomSheet(),
    );
  }

  void _openStoreHubPickerModal(BuildContext context, List<StoreHub> hubs, StoreHub currentHub) {
    final user = ref.read(currentUserProvider);
    if (user != null && user.isStoreManager) {
      HapticFeedback.lightImpact();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: const Color(0xFF1E293B),
          content: Row(
            children: [
              const Icon(Icons.lock_rounded, color: Color(0xFF38BDF8), size: 18),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Store managers are restricted to their assigned hub: ${currentHub.name} (${currentHub.city})',
                  style: GoogleFonts.inter(fontWeight: FontWeight.w600, color: Colors.white, fontSize: 12),
                ),
              ),
            ],
          ),
          behavior: SnackBarBehavior.floating,
          duration: const Duration(seconds: 2),
        ),
      );
      return;
    }

    HapticFeedback.lightImpact();
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 32),
        decoration: const BoxDecoration(
          color: Color(0xFF1E293B),
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          border: Border(top: BorderSide(color: Color(0xFF334155), width: 1)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: const Color(0xFF475569),
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                const Icon(Icons.store_mall_directory_rounded, color: Color(0xFF38BDF8), size: 20),
                const SizedBox(width: 8),
                Text(
                  'Switch Active Store Hub',
                  style: GoogleFonts.outfit(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: Colors.white,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              'Select a store hub to view live catalog, inventory & orders',
              style: GoogleFonts.inter(fontSize: 12, color: const Color(0xFF94A3B8)),
            ),
            const SizedBox(height: 16),
            ...hubs.map((hub) {
              final isSelected = hub.id == currentHub.id;
              return Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: InkWell(
                  onTap: () {
                    HapticFeedback.selectionClick();
                    Navigator.pop(ctx);
                    _switchToHub(hub);
                  },
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: isSelected ? const Color(0xFF0F172A) : const Color(0xFF334155).withValues(alpha: 0.4),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: isSelected ? const Color(0xFF38BDF8) : const Color(0xFF475569),
                        width: isSelected ? 1.5 : 1,
                      ),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 36,
                          height: 36,
                          decoration: BoxDecoration(
                            color: isSelected ? const Color(0xFF0284C7).withValues(alpha: 0.2) : const Color(0xFF1E293B),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Icon(
                            Icons.storefront_rounded,
                            size: 18,
                            color: isSelected ? const Color(0xFF38BDF8) : const Color(0xFF94A3B8),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                hub.name,
                                style: GoogleFonts.inter(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.white,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${hub.city} · ${hub.id} · ${hub.deliveryRadiusKm.toInt()} km radius',
                                style: GoogleFonts.inter(
                                  fontSize: 11,
                                  color: const Color(0xFF94A3B8),
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (isSelected)
                          const Icon(Icons.check_circle_rounded, color: Color(0xFF38BDF8), size: 20),
                      ],
                    ),
                  ),
                ),
              );
            }),
          ],
        ),
      ),
    );
  }

  void _handleBackPress() {
    HapticFeedback.lightImpact();
    if (_currentIndex != 0) {
      setState(() => _currentIndex = 0);
      return;
    }
    ref.read(staffCustomerModeProvider.notifier).setCustomerMode(true);
    Navigator.of(context).pushNamedAndRemoveUntil('/home', (route) => false);
  }

  @override
  Widget build(BuildContext context) {
    final hubsAsync = ref.watch(activeStoreHubsProvider);
    final activeHubs = hubsAsync.valueOrNull ?? StoreHub.defaultHubs;
    final currentHub = ref.watch(currentStoreHubProvider);
    final user = ref.watch(currentUserProvider);
    final isStoreManager = user?.isStoreManager ?? false;
    final storeSettings = ref.watch(storeSettingsProvider).valueOrNull;
    final isStoreOpen = storeSettings != null ? (storeSettings.groceryMartOpen || storeSettings.restaurantOpen) : true;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _handleBackPress();
      },
      child: Scaffold(
        backgroundColor: const Color(0xFF0F172A),
        body: SafeArea(
          child: Column(
            children: [
              // Top Executive Header
              Container(
                padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                decoration: const BoxDecoration(
                  color: Color(0xFF0F172A),
                  border: Border(
                    bottom: BorderSide(color: Color(0xFF1E293B), width: 1),
                  ),
                ),
                child: Row(
                  children: [
                    // Back Button
                    GestureDetector(
                      onTap: _handleBackPress,
                      child: Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(
                        color: const Color(0xFF1E293B),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: const Color(0xFF334155)),
                      ),
                      child: const Icon(Icons.arrow_back_ios_new_rounded, color: Colors.white, size: 15),
                    ),
                  ),
                  const SizedBox(width: 10),

                  // Brand & Store Subtitle
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Row(
                          children: [
                            Text(
                              'FastMinute',
                              style: GoogleFonts.inter(
                                fontSize: Responsive.scaledFontSize(context, 15),
                                fontWeight: FontWeight.w900,
                                color: Colors.white,
                                letterSpacing: -0.3,
                              ),
                            ),
                            const SizedBox(width: 5),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                              decoration: BoxDecoration(
                                color: primaryRed,
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: Text(
                                'OPS',
                                style: GoogleFonts.inter(
                                  fontSize: Responsive.scaledFontSize(context, 8),
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white,
                                  letterSpacing: 0.5,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 2),
                        // Interactive Store Hub Selector
                        GestureDetector(
                          onTap: () {
                            if (isStoreManager) {
                              HapticFeedback.lightImpact();
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  backgroundColor: const Color(0xFF1E293B),
                                  content: Row(
                                    children: [
                                      const Icon(Icons.lock_rounded, color: Color(0xFF38BDF8), size: 18),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: Text(
                                          'Store managers are locked to assigned hub: ${currentHub.name} (${currentHub.city})',
                                          style: GoogleFonts.inter(fontWeight: FontWeight.w600, color: Colors.white, fontSize: 12),
                                        ),
                                      ),
                                    ],
                                  ),
                                  behavior: SnackBarBehavior.floating,
                                  duration: const Duration(seconds: 2),
                                ),
                              );
                              return;
                            }
                            _openStoreHubPickerModal(context, activeHubs, currentHub);
                          },
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(
                              color: const Color(0xFF1E293B),
                              borderRadius: BorderRadius.circular(6),
                              border: Border.all(
                                color: isStoreManager ? const Color(0xFF38BDF8).withValues(alpha: 0.5) : const Color(0xFF334155),
                                width: 0.8,
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Container(
                                  width: 5.5,
                                  height: 5.5,
                                  decoration: const BoxDecoration(
                                    color: Color(0xFF10B981),
                                    shape: BoxShape.circle,
                                    boxShadow: [
                                      BoxShadow(color: Color(0xFF10B981), blurRadius: 3, spreadRadius: 0.5),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 5),
                                Text(
                                  isStoreManager ? '${currentHub.city} · Assigned' : '${currentHub.city} · Live',
                                  style: GoogleFonts.inter(
                                    fontSize: Responsive.scaledFontSize(context, 10),
                                    fontWeight: FontWeight.w700,
                                    color: const Color(0xFFE2E8F0),
                                  ),
                                ),
                                const SizedBox(width: 3),
                                Icon(
                                  isStoreManager ? Icons.lock_rounded : Icons.arrow_drop_down_rounded,
                                  size: isStoreManager ? 11 : 14,
                                  color: isStoreManager ? const Color(0xFF38BDF8) : const Color(0xFF94A3B8),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),

                  // Store Operations Modal Trigger (Open/Closed Pill)
                  GestureDetector(
                    onTap: _openOperationsModal,
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 200),
                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                      decoration: BoxDecoration(
                        color: isStoreOpen ? const Color(0xFF064E3B) : const Color(0xFF7F1D1D),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(
                          color: isStoreOpen ? const Color(0xFF10B981) : const Color(0xFFEF4444),
                          width: 1,
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 6,
                            height: 6,
                            decoration: BoxDecoration(
                              color: isStoreOpen ? const Color(0xFF34D399) : const Color(0xFFF87171),
                              shape: BoxShape.circle,
                            ),
                          ),
                          const SizedBox(width: 4),
                          Text(
                            isStoreOpen ? 'OPEN' : 'CLOSED',
                            style: GoogleFonts.inter(
                              fontSize: Responsive.scaledFontSize(context, 10),
                              fontWeight: FontWeight.w900,
                              color: isStoreOpen ? const Color(0xFF34D399) : const Color(0xFFFCA5A5),
                              letterSpacing: 0.3,
                            ),
                          ),
                          const SizedBox(width: 2),
                          Icon(
                            Icons.keyboard_arrow_down_rounded,
                            size: 13,
                            color: isStoreOpen ? const Color(0xFF34D399) : const Color(0xFFFCA5A5),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),

                  // Exit / Logout Button (Compact & Aesthetic Icon Button)
                  GestureDetector(
                    onTap: _handleLogout,
                    child: Container(
                      width: 32,
                      height: 32,
                      decoration: BoxDecoration(
                        color: const Color(0xFF1E293B),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: const Color(0xFF334155)),
                      ),
                      child: const Center(
                        child: Icon(Icons.power_settings_new_rounded, color: Color(0xFFEF4444), size: 16),
                      ),
                    ),
                  ),
                ],
              ),
            ),

            if (!isStoreOpen)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 12),
                color: const Color(0xFFDC2626),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    const Icon(Icons.warning_amber_rounded, color: Colors.white, size: 15),
                    const SizedBox(width: 6),
                    Flexible(
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.center,
                        child: Text(
                          'Store is CLOSED • Customers see Store Closed banner',
                          style: GoogleFonts.inter(
                            fontSize: Responsive.scaledFontSize(context, 11),
                            fontWeight: FontWeight.w800,
                            color: Colors.white,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

            // Main Content Area
            Expanded(
              child: Container(
                color: const Color(0xFFF8FAFC),
                child: IndexedStack(
                  index: _currentIndex,
                  children: _screens,
                ),
              ),
            ),
          ],
        ),
      ),

      // Modern Floating Pill Navigation Dock (Guaranteed Zero Truncation)
      bottomNavigationBar: Container(
        color: Colors.white,
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
        child: SafeArea(
          top: false,
          child: Row(
            children: [
              Expanded(
                child: _buildDockItem(
                  index: 0,
                  label: 'Orders',
                  sub: 'Live & History',
                  icon: Icons.receipt_long_rounded,
                ),
              ),
              const SizedBox(width: 4),
              Expanded(
                child: _buildDockItem(
                  index: 1,
                  label: 'Products',
                  sub: 'Catalog & Stock',
                  icon: Icons.inventory_2_rounded,
                ),
              ),
              const SizedBox(width: 4),
              Expanded(
                child: _buildDockItem(
                  index: 2,
                  label: 'Vendors',
                  sub: 'Bikri & Ledger',
                  icon: Icons.storefront_rounded,
                ),
              ),
              const SizedBox(width: 4),
              Expanded(
                child: _buildDockItem(
                  index: 3,
                  label: 'Riders',
                  sub: 'Fleet & Cash',
                  icon: Icons.two_wheeler_rounded,
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

  Widget _buildDockItem({
    required int index,
    required String label,
    required String sub,
    required IconData icon,
  }) {
    final isSelected = _currentIndex == index;
    return GestureDetector(
      onTap: () {
        HapticFeedback.lightImpact();
        setState(() => _currentIndex = index);
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 3),
        decoration: BoxDecoration(
          color: isSelected ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC),
          borderRadius: BorderRadius.circular(13),
          border: Border.all(
            color: isSelected ? const Color(0xFF0F172A) : const Color(0xFFE2E8F0),
            width: 1.2,
          ),
          boxShadow: isSelected
              ? [
                  BoxShadow(
                    color: const Color(0xFF0F172A).withValues(alpha: 0.18),
                    blurRadius: 8,
                    offset: const Offset(0, 3),
                  ),
                ]
              : null,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(4.5),
              decoration: BoxDecoration(
                color: isSelected ? primaryRed : const Color(0xFFE2E8F0),
                borderRadius: BorderRadius.circular(7),
              ),
              child: Icon(
                icon,
                color: isSelected ? Colors.white : const Color(0xFF475569),
                size: 16,
              ),
            ),
            const SizedBox(height: 3.5),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                label,
                maxLines: 1,
                style: GoogleFonts.inter(
                  fontSize: Responsive.scaledFontSize(context, 11),
                  fontWeight: isSelected ? FontWeight.w900 : FontWeight.w800,
                  color: isSelected ? Colors.white : const Color(0xFF0F172A),
                  letterSpacing: -0.2,
                  height: 1.1,
                ),
              ),
            ),
            const SizedBox(height: 1.5),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                sub,
                maxLines: 1,
                style: GoogleFonts.inter(
                  fontSize: Responsive.scaledFontSize(context, 8.5),
                  fontWeight: FontWeight.w600,
                  color: isSelected ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
                  letterSpacing: -0.1,
                  height: 1.1,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _OperationsBottomSheet extends ConsumerStatefulWidget {
  const _OperationsBottomSheet();

  @override
  ConsumerState<_OperationsBottomSheet> createState() => _OperationsBottomSheetState();
}

class _OperationsBottomSheetState extends ConsumerState<_OperationsBottomSheet> {
  bool _masterOpen = true;
  bool _martOpen = true;
  final Map<String, bool> _outletsOpen = {};

  @override
  void initState() {
    super.initState();
    _loadSettings();
  }

  void _loadSettings() {
    final settings = ref.read(storeSettingsProvider).valueOrNull;
    if (settings != null) {
      _masterOpen = settings.groceryMartOpen || settings.restaurantOpen;
      _martOpen = settings.groceryMartOpen;
    }
  }

  Future<void> _updateMart(bool val) async {
    HapticFeedback.selectionClick();
    setState(() => _martOpen = val);

    final currentHub = ref.read(currentStoreHubProvider);
    final sb = SupabaseService.client;
    if (sb != null) {
      try {
        await sb.from('store_settings').upsert({
          'key': 'store:${currentHub.id}:grocery_mart_open',
          'value': val.toString(),
          'updated_at': DateTime.now().toIso8601String(),
        });
        if (currentHub.id == 'hub-209206') {
          await sb.from('store_settings').upsert({
            'key': 'grocery_mart_open',
            'value': val.toString(),
            'updated_at': DateTime.now().toIso8601String(),
          });
        }
        await sb.from('dark_stores').update({
          'groceryOpen': val,
        }).eq('id', currentHub.id);
      } catch (_) {}
    }

    try {
      await ref.read(dioProvider).patch('/api/admin/settings', data: {
        'storeId': currentHub.id,
        'grocery_mart_open': val.toString(),
      });
    } catch (_) {
      try {
        await ref.read(dioProvider).post('/api/admin/settings', data: {
          'storeId': currentHub.id,
          'grocery_mart_open': val.toString(),
        });
      } catch (_) {}
    }

    if (mounted) ref.invalidate(storeSettingsProvider);
  }

  Future<void> _updateRestaurant(Restaurant rest, bool val) async {
    HapticFeedback.selectionClick();
    setState(() => _outletsOpen[rest.id] = val);

    final sb = SupabaseService.client;
    if (sb != null) {
      try {
        await sb.from('restaurants').update({
          'isOpen': val,
        }).eq('id', rest.id);

        if (val) {
          await sb.from('store_settings').upsert({
            'key': 'restaurant_open',
            'value': 'true',
            'updated_at': DateTime.now().toIso8601String(),
          });
          await sb.from('store_settings').upsert({
            'key': 'cafe_open',
            'value': 'true',
            'updated_at': DateTime.now().toIso8601String(),
          });
        }
      } catch (_) {}
    }

    try {
      await ref.read(dioProvider).patch('/api/restaurants/${rest.id}', data: {
        'isOpen': val,
      });
      if (val) {
        await ref.read(dioProvider).patch('/api/admin/settings', data: {
          'restaurantOpen': true,
          'cafeOpen': true,
        });
      }
    } catch (_) {
      try {
        if (val) {
          await ref.read(dioProvider).post('/api/admin/settings', data: {
            'restaurantOpen': true,
            'cafeOpen': true,
          });
        }
      } catch (_) {}
    }

    if (mounted) {
      ref.invalidate(restaurantsProvider);
      ref.invalidate(storeSettingsProvider);
    }
  }

  Future<void> _updateMaster(bool val) async {
    final user = ref.read(currentUserProvider);
    if (user != null && user.isStoreManager) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Only Super Admin HQ can toggle the emergency master switch across all hubs.'),
          backgroundColor: Color(0xFFDC2626),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }

    HapticFeedback.heavyImpact();
    setState(() {
      _masterOpen = val;
      _martOpen = val;
    });

    final currentHub = ref.read(currentStoreHubProvider);
    final sb = SupabaseService.client;
    if (sb != null) {
      try {
        await sb.from('store_settings').upsert({
          'key': 'store_open',
          'value': val.toString(),
          'updated_at': DateTime.now().toIso8601String(),
        });
        await sb.from('store_settings').upsert({
          'key': 'grocery_mart_open',
          'value': val.toString(),
          'updated_at': DateTime.now().toIso8601String(),
        });
        await sb.from('store_settings').upsert({
          'key': 'store:${currentHub.id}:grocery_mart_open',
          'value': val.toString(),
          'updated_at': DateTime.now().toIso8601String(),
        });
        await sb.from('dark_stores').update({
          'groceryOpen': val,
        }).eq('id', currentHub.id);
      } catch (_) {}
    }

    try {
      await ref.read(dioProvider).patch('/api/admin/settings', data: {
        'storeId': currentHub.id,
        'global_store_open': val.toString(),
        'grocery_mart_open': val.toString(),
      });
    } catch (_) {
      try {
        await ref.read(dioProvider).post('/api/admin/settings', data: {
          'storeId': currentHub.id,
          'global_store_open': val.toString(),
          'grocery_mart_open': val.toString(),
        });
      } catch (_) {}
    }

    if (mounted) {
      ref.invalidate(storeSettingsProvider);
      ref.invalidate(restaurantsProvider);
    }
  }

  @override
  Widget build(BuildContext context) {
    final restaurantsAsync = ref.watch(restaurantsProvider);
    final currentHub = ref.watch(currentStoreHubProvider);
    final user = ref.watch(currentUserProvider);
    final isStoreManager = user?.isStoreManager ?? false;

    return Container(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom + 24,
      ),
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Drag Handle
          Container(
            margin: const EdgeInsets.only(top: 10, bottom: 8),
            width: 40,
            height: 4,
            decoration: BoxDecoration(
              color: const Color(0xFFCBD5E1),
              borderRadius: BorderRadius.circular(2),
            ),
          ),

          // Header
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 12, 12),
            child: Row(
              children: [
                Expanded(
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEFF6FF),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Icon(Icons.storefront_rounded, color: Color(0xFF2563EB), size: 22),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Store & Outlet Operations',
                              style: GoogleFonts.inter(
                                fontSize: Responsive.scaledFontSize(context, 15),
                                fontWeight: FontWeight.w900,
                                color: const Color(0xFF0F172A),
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            Text(
                              'Control live ordering for Mart & Restaurants',
                              style: GoogleFonts.inter(
                                fontSize: Responsive.scaledFontSize(context, 11),
                                color: const Color(0xFF64748B),
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  icon: const Icon(Icons.close_rounded, color: Color(0xFF64748B)),
                  onPressed: () => Navigator.pop(context),
                  visualDensity: VisualDensity.compact,
                ),
              ],
            ),
          ),

          const Divider(height: 1, color: Color(0xFFE2E8F0)),

          Flexible(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // 1. Master Emergency Hub Switch
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: isStoreManager
                          ? const Color(0xFFF1F5F9)
                          : (_masterOpen ? const Color(0xFFF0FDF4) : const Color(0xFFFEF2F2)),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(
                        color: isStoreManager
                            ? const Color(0xFFCBD5E1)
                            : (_masterOpen ? const Color(0xFFBBF7D0) : const Color(0xFFFECACA)),
                        width: 1.2,
                      ),
                    ),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: isStoreManager
                                ? const Color(0xFFE2E8F0)
                                : (_masterOpen ? const Color(0xFFDCFCE7) : const Color(0xFFFEE2E2)),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Icon(
                            isStoreManager
                                ? Icons.lock_rounded
                                : (_masterOpen ? Icons.check_circle_rounded : Icons.cancel_rounded),
                            color: isStoreManager
                                ? const Color(0xFF64748B)
                                : (_masterOpen ? const Color(0xFF16A34A) : const Color(0xFFDC2626)),
                            size: 22,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                            Wrap(
                              crossAxisAlignment: WrapCrossAlignment.center,
                              spacing: 6,
                              runSpacing: 2,
                              children: [
                                Text(
                                  '🚨 Master Hub Switch',
                                  style: GoogleFonts.inter(
                                    fontSize: Responsive.scaledFontSize(context, 13.5),
                                    fontWeight: FontWeight.w900,
                                    color: isStoreManager ? const Color(0xFF64748B) : const Color(0xFF0F172A),
                                  ),
                                ),
                                if (isStoreManager)
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFE2E8F0),
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                    child: Text(
                                      'Super Admin 🔒',
                                      style: GoogleFonts.inter(
                                        fontSize: 9,
                                        fontWeight: FontWeight.w700,
                                        color: const Color(0xFF475569),
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                            const SizedBox(height: 3),
                            Text(
                              isStoreManager
                                  ? 'Platform-wide emergency switch is restricted to Super Admin HQ'
                                  : (_masterOpen
                                      ? 'All customer ordering is active'
                                      : 'Emergency: Entire store & all outlets paused'),
                              style: GoogleFonts.inter(
                                fontSize: Responsive.scaledFontSize(context, 11),
                                fontWeight: FontWeight.w600,
                                color: isStoreManager
                                    ? const Color(0xFF64748B)
                                    : (_masterOpen ? const Color(0xFF15803D) : const Color(0xFFB91C1C)),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Transform.scale(
                        scale: 0.88,
                        child: Switch(
                          value: isStoreManager ? false : _masterOpen,
                          materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          activeThumbColor: const Color(0xFF16A34A),
                          activeTrackColor: const Color(0xFFDCFCE7),
                          inactiveThumbColor: const Color(0xFF94A3B8),
                          inactiveTrackColor: const Color(0xFFE2E8F0),
                          onChanged: isStoreManager ? null : _updateMaster,
                        ),
                      ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 16),

                  // Section Title: Grocery Mart
                  Text(
                    'GROCERY MART & DARKSTORE',
                    style: GoogleFonts.inter(
                      fontSize: Responsive.scaledFontSize(context, 11),
                      fontWeight: FontWeight.w900,
                      color: const Color(0xFF94A3B8),
                      letterSpacing: 0.8,
                    ),
                  ),
                  const SizedBox(height: 8),

                  // 2. FastMinute Grocery Mart
                  _buildOutletTile(
                    title: 'FastMinute Mart (${currentHub.city})',
                    subtitle: 'Kirana, dairy, daily essentials delivery · ${currentHub.name}',
                    icon: Icons.shopping_basket_rounded,
                    iconColor: const Color(0xFF0284C7),
                    bgColor: const Color(0xFFF0F9FF),
                    isOpen: _martOpen,
                    onChanged: _updateMart,
                    onPause: () {
                      Navigator.pop(context);
                      StoreServiceabilitySheet.show(
                        context,
                        targetType: 'HUB',
                        targetId: currentHub.id,
                        storeName: 'FastMinute Mart (${currentHub.city})',
                        currentIsOpen: _martOpen,
                        dio: ref.read(dioProvider),
                        onStatusChanged: (isOpen, pauseUntil) {
                          ref.invalidate(storeSettingsProvider);
                        },
                      );
                    },
                  ),

                  const SizedBox(height: 16),

                  // Section Title: Restaurants
                  Text(
                    'RESTAURANT FOOD OUTLETS',
                    style: GoogleFonts.inter(
                      fontSize: Responsive.scaledFontSize(context, 11),
                      fontWeight: FontWeight.w900,
                      color: const Color(0xFF94A3B8),
                      letterSpacing: 0.8,
                    ),
                  ),
                  const SizedBox(height: 8),

                  // 4. Dynamic Restaurant Outlets
                  restaurantsAsync.when(
                    data: (restaurants) {
                      final hubRestaurants = restaurants.where((r) {
                        if (r.city != null && r.city!.isNotEmpty) {
                          final c = r.city!.toLowerCase().trim();
                          final hc = currentHub.city.toLowerCase().trim();
                          return c.contains(hc) || hc.contains(c);
                        }
                        return currentHub.id == 'hub-209206';
                      }).toList();

                      if (hubRestaurants.isEmpty) {
                        return Padding(
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          child: Text(
                            'No restaurants configured for ${currentHub.name}',
                            style: GoogleFonts.inter(fontSize: Responsive.scaledFontSize(context, 12), color: const Color(0xFF94A3B8)),
                          ),
                        );
                      }
                      return Column(
                        children: hubRestaurants.map((rest) {
                          final isOpen = _outletsOpen[rest.id] ?? rest.isOpen;
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: _buildOutletTile(
                              title: rest.name,
                              subtitle: rest.cuisineTags.isNotEmpty
                                  ? rest.cuisineTags.take(2).join(', ')
                                  : 'Fresh meals & dining',
                              icon: Icons.restaurant_rounded,
                              iconColor: const Color(0xFFE20A22),
                              bgColor: const Color(0xFFFEF2F2),
                              isOpen: isOpen,
                              onChanged: (val) => _updateRestaurant(rest, val),
                              onPause: () {
                                Navigator.pop(context);
                                StoreServiceabilitySheet.show(
                                  context,
                                  targetType: 'RESTAURANT',
                                  targetId: rest.id,
                                  storeName: rest.name,
                                  currentIsOpen: isOpen,
                                  dio: ref.read(dioProvider),
                                  onStatusChanged: (newOpen, pauseUntil) {
                                    ref.invalidate(restaurantsProvider);
                                    ref.invalidate(storeSettingsProvider);
                                  },
                                );
                              },
                            ),
                          );
                        }).toList(),
                      );
                    },
                    loading: () => const Center(
                      child: Padding(
                        padding: EdgeInsets.all(16),
                        child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFFE20A22)),
                      ),
                    ),
                    error: (_, __) => const SizedBox(),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildOutletTile({
    required String title,
    required String subtitle,
    required IconData icon,
    required Color iconColor,
    required Color bgColor,
    required bool isOpen,
    required ValueChanged<bool> onChanged,
    VoidCallback? onPause,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: isOpen ? const Color(0xFFE2E8F0) : const Color(0xFFFECACA),
          width: 1,
        ),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: bgColor,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(icon, color: iconColor, size: 20),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                // Line 1: Outlet title (Full unconstrained width)
                Text(
                  title,
                  style: GoogleFonts.inter(
                    fontSize: Responsive.scaledFontSize(context, 13),
                    fontWeight: FontWeight.w800,
                    color: const Color(0xFF0F172A),
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 3),
                // Line 2: Status pill + Subtitle
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                      decoration: BoxDecoration(
                        color: isOpen ? const Color(0xFFDCFCE7) : const Color(0xFFFEE2E2),
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        isOpen ? 'OPEN' : 'CLOSED',
                        style: GoogleFonts.inter(
                          fontSize: Responsive.scaledFontSize(context, 8.5),
                          fontWeight: FontWeight.w900,
                          color: isOpen ? const Color(0xFF16A34A) : const Color(0xFFDC2626),
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        subtitle,
                        style: GoogleFonts.inter(
                          fontSize: Responsive.scaledFontSize(context, 10.5),
                          color: const Color(0xFF64748B),
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          // Actions: Pause button + Switch
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (onPause != null && isOpen) ...[
                GestureDetector(
                  onTap: onPause,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3.5),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF3C7),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: const Color(0xFFFDE68A)),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.pause_circle_outlined, size: 13, color: Color(0xFFD97706)),
                        const SizedBox(width: 3),
                        Text(
                          'Pause',
                          style: GoogleFonts.inter(
                            fontSize: 9.5,
                            fontWeight: FontWeight.w700,
                            color: const Color(0xFFD97706),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 4),
              ],
              Transform.scale(
                scale: 0.85,
                child: Switch(
                  value: isOpen,
                  materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  activeThumbColor: const Color(0xFF16A34A),
                  activeTrackColor: const Color(0xFFDCFCE7),
                  inactiveThumbColor: const Color(0xFF94A3B8),
                  inactiveTrackColor: const Color(0xFFE2E8F0),
                  onChanged: onChanged,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}