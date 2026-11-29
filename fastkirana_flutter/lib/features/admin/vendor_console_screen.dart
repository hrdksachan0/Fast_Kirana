import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:flutter_bounceable/flutter_bounceable.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:intl/intl.dart';
import 'package:audioplayers/audioplayers.dart';

import '../../core/config/app_config.dart';
import '../../core/network/api_client.dart';
import '../../core/utils/order_item_helper.dart';
import '../../core/theme/responsive.dart';
import '../../core/services/secure_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/store_serviceability_sheet.dart';
import 'widgets/admin_console_skeletons.dart';

class VendorConsoleScreen extends ConsumerStatefulWidget {
  final bool showAppBar;
  final String? initialVendorId;
  final bool isVendorSelf;
  const VendorConsoleScreen({
    super.key,
    this.showAppBar = true,
    this.initialVendorId,
    this.isVendorSelf = false,
  });

  @override
  ConsumerState<VendorConsoleScreen> createState() => _VendorConsoleScreenState();
}

class _VendorConsoleScreenState extends ConsumerState<VendorConsoleScreen> with SingleTickerProviderStateMixin {
  late TabController _tabController;
  bool _isLoadingVendors = true;
  bool _isLoadingDetails = false;
  List<Map<String, dynamic>> _vendors = [];
  String? _selectedVendorId;

  // Selected Vendor Details
  Map<String, dynamic>? _vendorProfile;
  Map<String, dynamic> _kpis = {
    'totalProducts': 0,
    'totalUnitsSold': 0,
    'totalPayableAmount': 0.0,
    'totalPaidInPeriod': 0.0,
    'pendingBalance': 0.0,
    'totalPaidLifetime': 0.0,
    'lowStockCount': 0,
  };
  List<Map<String, dynamic>> _itemizedSales = [];
  List<Map<String, dynamic>> _dailySales = [];
  String _selectedSalesPeriod = 'THIS_MONTH';
  DateTime? _customStartDate;
  DateTime? _customEndDate;
  String _salesViewMode = 'DATE_WISE'; // 'DATE_WISE' or 'PRODUCT_WISE'
  List<Map<String, dynamic>> _products = [];
  List<Map<String, dynamic>> _payouts = [];
  List<Map<String, dynamic>> _lowStockItems = [];
  List<Map<String, dynamic>> _liveOrders = [];
  String _liveOrdersSubTab = 'LIVE'; // 'LIVE' or 'PACKED'
  final Set<String> _pickedVendorItems = <String>{};
  bool _isLoadingLiveOrders = false;
  Timer? _liveOrdersPollingTimer;
  final AudioPlayer _audioPlayer = AudioPlayer();
  bool _isAudioBusy = false;
  bool _isAudioDisposed = false;
  final Set<String> _knownOrderIds = <String>{};
  final bool _isAlarmEnabled = true;

  // Search filter
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';

  // Order quantities for WhatsApp PO (productId -> qty)
  final Map<String, int> _poQuantities = {};

  static const Color slateDark = Color(0xFF0F172A);
  static const Color slateCard = Color(0xFF1E293B);
  static const Color slateMuted = Color(0xFF64748B);
  static const Color slateBorder = Color(0xFFE2E8F0);
  static const Color brandOrange = Color(0xFFEA580C);
  static const Color brandGreen = Color(0xFF10B981);
  static const Color primaryRed = Color(0xFFE20A22);

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _searchController.addListener(() {
      if (mounted) {
        setState(() => _searchQuery = _searchController.text.trim().toLowerCase());
      }
    });
    String? resolvedVendorId = widget.initialVendorId;
    if (resolvedVendorId == null || resolvedVendorId.isEmpty) {
      final curUser = ref.read(authProvider).valueOrNull;
      final curPhone = (curUser?.phone ?? '').replaceAll(RegExp(r'\D'), '');
      if (curPhone.endsWith('8175865613')) {
        resolvedVendorId = 'cmtypsvqm000204jrz78vea5n';
      }
    }

    if (resolvedVendorId != null && resolvedVendorId.isNotEmpty) {
      _selectedVendorId = resolvedVendorId;
      _fetchVendorDetails(resolvedVendorId);
      _fetchLiveOrders(resolvedVendorId);
      if (!widget.isVendorSelf) {
        _fetchVendors();
      } else {
        _isLoadingVendors = false;
      }
    } else {
      _fetchVendors();
    }

    // Auto-refresh live orders every 15s (Kitchen/Store KDS polling)
    _liveOrdersPollingTimer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (mounted && _selectedVendorId != null) {
        _fetchLiveOrders(_selectedVendorId!, silent: true);
      }
    });
  }

  @override
  void dispose() {
    _liveOrdersPollingTimer?.cancel();
    _isAudioDisposed = true;
    try {
      _audioPlayer.dispose().catchError((_) {});
    } catch (_) {}
    _tabController.dispose();
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _triggerOrderAlertSound() async {
    if (!_isAlarmEnabled || _isAudioBusy || _isAudioDisposed || !mounted) return;
    _isAudioBusy = true;
    try {
      HapticFeedback.heavyImpact();
      if (_audioPlayer.state == PlayerState.playing) {
        await _audioPlayer.stop();
      }
      if (_isAudioDisposed || !mounted) return;
      await _audioPlayer.play(
        AssetSource('sounds/order_chime.mp3'),
        volume: 1.0,
      );
    } catch (_) {
      try {
        await SystemSound.play(SystemSoundType.alert);
      } catch (_) {}
    } finally {
      _isAudioBusy = false;
    }
  }

  Future<void> _fetchLiveOrders(String vendorId, {bool silent = false}) async {
    if (!silent) {
      setState(() => _isLoadingLiveOrders = true);
    }
    try {
      final dio = ref.read(dioProvider);
      final res = await dio.get('/api/vendors/$vendorId/live-orders?t=${DateTime.now().millisecondsSinceEpoch}');
      if (res.statusCode == 200 && res.data != null) {
        final list = (res.data['orders'] as List<dynamic>?)
            ?.map((e) => Map<String, dynamic>.from(e))
            .toList() ?? [];

        // Check if there are newly arrived pending orders not seen before
        final hasNewPending = list.any((o) {
          final id = (o['id'] ?? '').toString();
          final st = (o['status'] ?? '').toString().toUpperCase();
          return (st == 'PENDING' || st == 'PLACED') && !_knownOrderIds.contains(id);
        });

        for (final o in list) {
          final id = (o['id'] ?? '').toString();
          if (id.isNotEmpty) _knownOrderIds.add(id);
        }

        if (hasNewPending) {
          _triggerOrderAlertSound();
        }

        if (mounted) {
          setState(() {
            _liveOrders = list;
          });
        }
      }
    } catch (e) {
      debugPrint('[VendorConsole] Error fetching live orders: $e');
    } finally {
      if (mounted && !silent) {
        setState(() => _isLoadingLiveOrders = false);
      }
    }
  }

  String _resolveImgUrl(dynamic rawImg) {
    if (rawImg == null) return '';
    final str = rawImg.toString().trim();
    if (str.isEmpty) return '';
    if (str.startsWith('http://') || str.startsWith('https://') || str.startsWith('data:image')) {
      return str;
    }
    if (str.startsWith('/')) {
      return 'https://www.fastkirana.in$str';
    }
    return '${AppConfig.apiBaseUrl}/$str';
  }

  Future<void> _fetchVendors() async {
    setState(() => _isLoadingVendors = true);
    try {
      final dio = ref.read(dioProvider);
      final res = await dio.get('/api/vendors?t=${DateTime.now().millisecondsSinceEpoch}');
      if (res.statusCode == 200 && res.data != null) {
        final list = (res.data['vendors'] as List<dynamic>?)
            ?.map((e) => Map<String, dynamic>.from(e))
            .toList() ?? [];

        final curUser = ref.read(authProvider).valueOrNull;
        final rawPhone = (curUser?.phone ?? '').replaceAll(RegExp(r'\D'), '');
        final last10 = rawPhone.length >= 10 ? rawPhone.substring(rawPhone.length - 10) : rawPhone;

        String? matchingId;
        if (last10.isNotEmpty) {
          final matched = list.firstWhere(
            (v) => (v['phone'] ?? '').toString().replaceAll(RegExp(r'\D'), '').endsWith(last10),
            orElse: () => <String, dynamic>{},
          );
          if (matched.isNotEmpty) {
            matchingId = matched['id']?.toString();
          }
        }

        final targetId = matchingId ??
            (list.isNotEmpty ? list.first['id']?.toString() : null);

        setState(() {
          _vendors = list;
          _selectedVendorId ??= targetId;
        });

        if (_selectedVendorId != null) {
          await _fetchVendorDetails(_selectedVendorId!);
          await _fetchLiveOrders(_selectedVendorId!);
        }
      }
    } catch (e) {
      debugPrint('[VendorConsole] Error fetching vendors: $e');
    } finally {
      if (mounted) setState(() => _isLoadingVendors = false);
    }
  }

  Future<void> _selectCustomDateRange() async {
    final now = DateTime.now();
    final picked = await showDateRangePicker(
      context: context,
      firstDate: DateTime(2023),
      lastDate: DateTime(now.year + 1),
      initialDateRange: DateTimeRange(
        start: _customStartDate ?? now.subtract(const Duration(days: 7)),
        end: _customEndDate ?? now,
      ),
      builder: (context, child) {
        return Theme(
          data: Theme.of(context).copyWith(
            colorScheme: const ColorScheme.light(
              primary: primaryRed,
              onPrimary: Colors.white,
              surface: Colors.white,
              onSurface: slateDark,
            ),
          ),
          child: child!,
        );
      },
    );

    if (picked != null) {
      setState(() {
        _selectedSalesPeriod = 'CUSTOM';
        _customStartDate = picked.start;
        _customEndDate = picked.end;
      });
      if (_selectedVendorId != null) {
        _fetchVendorDetails(
          _selectedVendorId!,
          startDate: picked.start,
          endDate: picked.end,
        );
      }
    }
  }

  void _onPeriodTap(String periodId) {
    HapticFeedback.lightImpact();
    if (periodId == 'CUSTOM') {
      _selectCustomDateRange();
      return;
    }

    final now = DateTime.now();
    DateTime? start;
    DateTime? end;

    if (periodId == 'TODAY') {
      start = DateTime(now.year, now.month, now.day);
      end = DateTime(now.year, now.month, now.day);
    } else if (periodId == 'YESTERDAY') {
      final y = now.subtract(const Duration(days: 1));
      start = DateTime(y.year, y.month, y.day);
      end = DateTime(y.year, y.month, y.day);
    } else if (periodId == 'WEEK') {
      start = now.subtract(const Duration(days: 7));
      end = now;
    } else if (periodId == 'THIS_MONTH') {
      start = DateTime(now.year, now.month, 1);
      end = now;
    } else if (periodId == 'ALL') {
      start = DateTime(2020, 1, 1);
      end = DateTime(2030, 12, 31);
    }

    setState(() {
      _selectedSalesPeriod = periodId;
    });

    if (_selectedVendorId != null) {
      _fetchVendorDetails(
        _selectedVendorId!,
        startDate: start,
        endDate: end,
      );
    }
  }

  Future<void> _fetchVendorDetails(String vendorId, {DateTime? startDate, DateTime? endDate}) async {
    if (!mounted) return;
    setState(() => _isLoadingDetails = true);
    try {
      final dio = ref.read(dioProvider);
      final params = <String>['t=${DateTime.now().millisecondsSinceEpoch}'];
      if (startDate != null) {
        params.add('startDate=${DateFormat('yyyy-MM-dd').format(startDate)}');
      }
      if (endDate != null) {
        params.add('endDate=${DateFormat('yyyy-MM-dd').format(endDate)}');
      }
      final queryStr = '?${params.join('&')}';
      final res = await dio.get('/api/vendors/$vendorId$queryStr');
      if (res.statusCode == 200 && res.data != null) {
        final data = res.data;
        final vProfile = data['vendor'] != null ? Map<String, dynamic>.from(data['vendor']) : null;
        final kpisMap = data['kpis'] != null ? Map<String, dynamic>.from(data['kpis']) : <String, dynamic>{};
        final salesList = (data['itemizedSales'] as List<dynamic>?)
            ?.map((e) => Map<String, dynamic>.from(e))
            .toList() ?? [];
        final dailyList = (data['dailySales'] as List<dynamic>?)
            ?.map((e) => Map<String, dynamic>.from(e))
            .toList() ?? [];
        final prodsList = (data['products'] as List<dynamic>?)
            ?.map((e) => Map<String, dynamic>.from(e))
            .toList() ?? [];
        final paysList = (data['payouts'] as List<dynamic>?)
            ?.map((e) => Map<String, dynamic>.from(e))
            .toList() ?? [];
        final lowList = (data['lowStockItems'] as List<dynamic>?)
            ?.map((e) => Map<String, dynamic>.from(e))
            .toList() ?? [];

        // Preload default PO quantities
        for (final item in lowList) {
          final id = item['id']?.toString() ?? '';
          final stock = (item['stock'] as num?)?.toInt() ?? 0;
          final minStock = (item['minStock'] as num?)?.toInt() ?? 5;
          _poQuantities[id] = (minStock * 2 - stock).clamp(10, 500);
        }

        if (mounted) {
          setState(() {
            _vendorProfile = vProfile;
            _kpis = kpisMap;
            _itemizedSales = salesList;
            _dailySales = dailyList;
            _products = prodsList;
            _payouts = paysList;
            _lowStockItems = lowList;
          });
        }
      }
    } catch (e) {
      debugPrint('[VendorConsole] Error fetching vendor details: $e');
    } finally {
      if (mounted) setState(() => _isLoadingDetails = false);
    }
  }

  Future<void> _sendWhatsAppPO() async {
    if (_vendorProfile == null) return;
    final phone = (_vendorProfile!['phone'] ?? '').toString().replaceAll(RegExp(r'\D'), '');
    if (phone.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Vendor phone number not found in profile!'), backgroundColor: Colors.red),
      );
      return;
    }

    if (_lowStockItems.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No low stock items to order!'), backgroundColor: Colors.blue),
      );
      return;
    }

    final vendorName = _vendorProfile!['name'] ?? 'Vendor';
    final vendorCode = _vendorProfile!['vendorCode'] ?? 'VND';
    final dateStr = DateFormat('dd MMM yyyy').format(DateTime.now());

    final buffer = StringBuffer();
    buffer.writeln('*PURCHASE ORDER - FASTMINUTE*');
    buffer.writeln('Vendor: *$vendorName* ($vendorCode)');
    buffer.writeln('Date: $dateStr');
    buffer.writeln('Store: FastMinute Dark Store Hub\n');
    buffer.writeln('*Items Required Immediately:*');

    int idx = 1;
    for (final item in _lowStockItems) {
      final id = item['id']?.toString() ?? '';
      final name = item['name'] ?? 'Product';
      final unit = (item['unit'] ?? '').toString().trim();
      final qty = _poQuantities[id] ?? 10;
      final stock = item['stock'] ?? 0;
      final unitLabel = unit.isNotEmpty ? ' ($unit)' : '';
      buffer.writeln('$idx. *$name$unitLabel* - *Qty: $qty* (Current Stock: $stock)');
      idx++;
    }

    buffer.writeln('\nPlease confirm dispatch time and estimated invoice. Thank you!');
    buffer.writeln('— FastMinute Procurement Team');

    final cleanPhone = phone.length == 10 ? '91$phone' : phone;
    final url = Uri.parse('https://wa.me/$cleanPhone?text=${Uri.encodeComponent(buffer.toString())}');

    if (await canLaunchUrl(url)) {
      await launchUrl(url, mode: LaunchMode.externalApplication);
    } else {
      Clipboard.setData(ClipboardData(text: buffer.toString()));
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('WhatsApp PO text copied to clipboard!'), backgroundColor: brandGreen),
        );
      }
    }
  }

  void _openRecordPayoutModal() {
    if (_vendorProfile == null || _selectedVendorId == null) return;

    final amountController = TextEditingController();
    final txnController = TextEditingController();
    final notesController = TextEditingController();
    String method = 'UPI';

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) => Container(
          padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 20),
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Record Vendor Payout',
                        style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w900, color: slateDark),
                      ),
                      Text(
                        'Vendor: ${_vendorProfile!['name']}',
                        style: GoogleFonts.inter(fontSize: 12, color: slateMuted),
                      ),
                    ],
                  ),
                  IconButton(
                    icon: const Icon(Icons.close_rounded, color: slateMuted),
                    onPressed: () => Navigator.pop(ctx),
                  ),
                ],
              ),
              const Divider(height: 20),
              Text('Payout Amount (₹) *', style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: slateDark)),
              const SizedBox(height: 6),
              TextField(
                controller: amountController,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                autofocus: true,
                style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w800, color: slateDark),
                decoration: InputDecoration(
                  prefixText: '₹ ',
                  hintText: 'Enter amount paid',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                ),
              ),
              const SizedBox(height: 14),
              Text('Payment Mode', style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: slateDark)),
              const SizedBox(height: 6),
              Row(
                children: ['UPI', 'BANK_TRANSFER', 'CASH', 'CHEQUE'].map((m) {
                  final isSel = method == m;
                  return Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: Text(m.replaceAll('_', ' '), style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: isSel ? Colors.white : slateDark)),
                      selected: isSel,
                      selectedColor: primaryRed,
                      backgroundColor: const Color(0xFFF1F5F9),
                      onSelected: (_) => setModalState(() => method = m),
                    ),
                  );
                }).toList(),
              ),
              const SizedBox(height: 14),
              Text('UTR / Reference ID', style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: slateDark)),
              const SizedBox(height: 6),
              TextField(
                controller: txnController,
                decoration: InputDecoration(
                  hintText: 'Optional bank ref / UPI txn id',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                ),
              ),
              const SizedBox(height: 14),
              Text('Notes', style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: slateDark)),
              const SizedBox(height: 6),
              TextField(
                controller: notesController,
                decoration: InputDecoration(
                  hintText: 'e.g. Weekly settlement cleared',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                ),
              ),
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                height: 48,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: brandGreen,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: () async {
                    final amt = double.tryParse(amountController.text.trim()) ?? 0.0;
                    if (amt <= 0) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('Please enter a valid amount!'), backgroundColor: Colors.red),
                      );
                      return;
                    }

                    try {
                      final dio = ref.read(dioProvider);
                      final res = await dio.post(
                        '/api/vendors/$_selectedVendorId/payouts',
                        data: {
                          'amount': amt,
                          'paymentMethod': method,
                          'transactionId': txnController.text.trim(),
                          'notes': notesController.text.trim(),
                        },
                      );

                      if (res.statusCode == 200) {
                        if (ctx.mounted) Navigator.pop(ctx);
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text('Recorded payout of ₹$amt!'), backgroundColor: brandGreen),
                          );
                        }
                        if (mounted && _selectedVendorId != null) {
                          _fetchVendorDetails(_selectedVendorId!);
                        }
                      }
                    } catch (e) {
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text('Failed to record payout: $e'), backgroundColor: Colors.red),
                        );
                      }
                    }
                  },
                  child: Text('Confirm Payout', style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w800, color: Colors.white)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _handleVendorSignOut() async {
    final shouldLogout = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text('Sign Out?', style: GoogleFonts.inter(fontWeight: FontWeight.w900, fontSize: 16)),
        content: Text('Are you sure you want to sign out from the Vendor Partner Portal?', style: GoogleFonts.inter(fontSize: 13, color: slateMuted)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text('Cancel', style: GoogleFonts.inter(color: slateMuted, fontWeight: FontWeight.w700)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: primaryRed, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8))),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text('Sign Out', style: GoogleFonts.inter(color: Colors.white, fontWeight: FontWeight.w800)),
          ),
        ],
      ),
    );

    if (shouldLogout == true && mounted) {
      await SecureStorage.delete('user_role');
      await SecureStorage.delete('vendor_id');
      await SecureStorage.delete('vendor_data');
      await SecureStorage.delete('auth_token');
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove('user_role');
      await prefs.remove('vendor_id');
      await prefs.remove('vendor_data');
      await prefs.remove('auth_token');
      if (mounted) {
        Navigator.pushNamedAndRemoveUntil(context, '/vendor/login', (route) => false);
      }
    }
  }

  void _showEditPriceBottomSheet(Map<String, dynamic> prod) {
    HapticFeedback.lightImpact();
    final String prodId = prod['id']?.toString() ?? '';
    final String prodName = prod['name']?.toString() ?? 'Product';
    final String unit = prod['unit']?.toString() ?? '';
    final double rawDirectCost = (prod['costPrice'] ?? prod['cost_price'] ?? prod['cost'] as num?)?.toDouble() ?? 0.0;
    final double initialCost = rawDirectCost > 0 ? rawDirectCost : OrderItemHelper.resolveCostPrice(prod);
    final double initialPrice = (prod['price'] as num?)?.toDouble() ?? 0.0;
    final double initialMrp = (prod['mrp'] as num?)?.toDouble() ?? initialPrice;
    final int initialStock = (prod['stock'] as num?)?.toInt() ?? 0;

    // Parse existing variants
    List<Map<String, dynamic>> workingVariants = [];
    final rawVariants = prod['variants'];
    if (rawVariants is List) {
      workingVariants = rawVariants
          .whereType<Map>()
          .map((m) => Map<String, dynamic>.from(m))
          .toList();
    } else if (rawVariants is String && rawVariants.trim().isNotEmpty) {
      try {
        final decoded = jsonDecode(rawVariants);
        if (decoded is List) {
          workingVariants = decoded
              .whereType<Map>()
              .map((m) => Map<String, dynamic>.from(m))
              .toList();
        }
      } catch (_) {}
    }

    // Preserve each variant's own costPrice; only inherit parent base cost for single-variant items
    for (final v in workingVariants) {
      final vCostRaw = (v['costPrice'] ?? v['cost_price'] ?? v['cp'] ?? v['cost'] as num?)?.toDouble();
      if ((vCostRaw == null || vCostRaw <= 0) && workingVariants.length == 1 && initialCost > 0) {
        v['costPrice'] = initialCost;
      } else if (vCostRaw != null && vCostRaw > 0) {
        v['costPrice'] = vCostRaw;
      }
    }

    int selectedVariantIndex = 0;

    final costCtrl = TextEditingController();
    final sellCtrl = TextEditingController();
    final mrpCtrl = TextEditingController();
    final stockCtrl = TextEditingController();

    if (workingVariants.isNotEmpty) {
      final v0 = workingVariants[0];
      final rawCost0 = (v0['costPrice'] ?? v0['cost_price'] ?? v0['cp'] ?? v0['cost'] as num?)?.toDouble();
      final vCost = (rawCost0 != null && rawCost0 > 0) ? rawCost0 : (workingVariants.length == 1 ? initialCost : 0.0);
      final rawPrice0 = (v0['price'] as num?)?.toDouble();
      final vPrice = (rawPrice0 != null && rawPrice0 > 0) ? rawPrice0 : initialPrice;
      final rawMrp0 = (v0['mrp'] as num?)?.toDouble();
      final vMrp = (rawMrp0 != null && rawMrp0 > 0) ? rawMrp0 : (initialMrp > 0 ? initialMrp : vPrice);
      final vStock = (v0['stock'] as num?)?.toInt() ?? initialStock;

      costCtrl.text = vCost > 0 ? vCost.toStringAsFixed(vCost.truncateToDouble() == vCost ? 0 : 2) : '';
      sellCtrl.text = vPrice > 0 ? vPrice.toStringAsFixed(vPrice.truncateToDouble() == vPrice ? 0 : 2) : '';
      mrpCtrl.text = vMrp > 0 ? vMrp.toStringAsFixed(vMrp.truncateToDouble() == vMrp ? 0 : 2) : '';
      stockCtrl.text = vStock.toString();
    } else {
      costCtrl.text = initialCost > 0 ? initialCost.toStringAsFixed(initialCost.truncateToDouble() == initialCost ? 0 : 2) : '';
      sellCtrl.text = initialPrice > 0 ? initialPrice.toStringAsFixed(initialPrice.truncateToDouble() == initialPrice ? 0 : 2) : '';
      mrpCtrl.text = initialMrp > 0 ? initialMrp.toStringAsFixed(initialMrp.truncateToDouble() == initialMrp ? 0 : 2) : '';
      stockCtrl.text = initialStock.toString();
    }

    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) {
          void syncInputsToCurrentVariant() {
            if (workingVariants.isNotEmpty && selectedVariantIndex < workingVariants.length) {
              final cur = workingVariants[selectedVariantIndex];
              cur['costPrice'] = double.tryParse(costCtrl.text.trim()) ?? 0.0;
              cur['price'] = double.tryParse(sellCtrl.text.trim()) ?? 0.0;
              cur['mrp'] = double.tryParse(mrpCtrl.text.trim()) ?? cur['price'];
              cur['stock'] = int.tryParse(stockCtrl.text.trim()) ?? 0;
            }
          }

          void loadVariantInputs(int idx) {
            if (workingVariants.isNotEmpty && idx < workingVariants.length) {
              final v = workingVariants[idx];
              final rawCost = (v['costPrice'] ?? v['cost_price'] ?? v['cp'] ?? v['cost'] as num?)?.toDouble();
              final vCost = (rawCost != null && rawCost > 0) ? rawCost : (workingVariants.length == 1 ? initialCost : 0.0);
              final rawPrice = (v['price'] as num?)?.toDouble();
              final vPrice = (rawPrice != null && rawPrice > 0) ? rawPrice : initialPrice;
              final rawMrp = (v['mrp'] as num?)?.toDouble();
              final vMrp = (rawMrp != null && rawMrp > 0) ? rawMrp : (vPrice > 0 ? vPrice : initialMrp);
              final vStock = (v['stock'] as num?)?.toInt() ?? 0;

              costCtrl.text = vCost > 0 ? vCost.toStringAsFixed(vCost.truncateToDouble() == vCost ? 0 : 2) : '';
              sellCtrl.text = vPrice > 0 ? vPrice.toStringAsFixed(vPrice.truncateToDouble() == vPrice ? 0 : 2) : '';
              mrpCtrl.text = vMrp > 0 ? vMrp.toStringAsFixed(vMrp.truncateToDouble() == vMrp ? 0 : 2) : '';
              stockCtrl.text = vStock.toString();
            }
          }

          final double costVal = double.tryParse(costCtrl.text.trim()) ?? 0.0;
          final double sellVal = double.tryParse(sellCtrl.text.trim()) ?? 0.0;
          final double mrpVal = double.tryParse(mrpCtrl.text.trim()) ?? sellVal;
          final double profit = sellVal - costVal;
          final double marginPct = sellVal > 0 ? (profit / sellVal) * 100 : 0.0;

          Color marginColor = slateMuted;
          String marginLabel = 'Break-even';
          if (profit > 0) {
            marginColor = brandGreen;
            marginLabel = '+₹${profit.toStringAsFixed(1)} profit (${marginPct.toStringAsFixed(1)}% margin)';
          } else if (profit < 0) {
            marginColor = Colors.red;
            marginLabel = '-₹${(-profit).toStringAsFixed(1)} loss (Cost > Selling price!)';
          }

          final currentVariantName = workingVariants.isNotEmpty && selectedVariantIndex < workingVariants.length
              ? (workingVariants[selectedVariantIndex]['name'] ?? 'Variant')
              : (unit.isNotEmpty ? unit : '');

          return Container(
            padding: EdgeInsets.only(
              bottom: MediaQuery.of(context).viewInsets.bottom + 20,
              left: 20,
              right: 20,
              top: 20,
            ),
            decoration: const BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(
                        color: const Color(0xFFCBD5E1),
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEFF6FF),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: const Icon(Icons.edit_note_rounded, color: Colors.blue, size: 22),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Edit Rates & Stock',
                              style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w900, color: slateDark),
                            ),
                            Text(
                              prodName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: GoogleFonts.inter(fontSize: 12, color: slateMuted),
                            ),
                          ],
                        ),
                      ),
                      if (currentVariantName.isNotEmpty)
                        OrderItemHelper.buildWeightBadge(context, currentVariantName),
                    ],
                  ),

                  // ── Variant-Wise Selection Strip ──
                  if (workingVariants.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.style_outlined, size: 14, color: Color(0xFF2563EB)),
                            const SizedBox(width: 4),
                            Text(
                              'Edit by Variant (${workingVariants.length}):',
                              style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w800, color: slateDark),
                            ),
                          ],
                        ),
                        InkWell(
                          onTap: () async {
                            final nameCtrl = TextEditingController();
                            final newName = await showDialog<String>(
                              context: context,
                              builder: (dCtx) => AlertDialog(
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                                title: Text('Add New Variant', style: GoogleFonts.inter(fontWeight: FontWeight.w800, fontSize: 16)),
                                content: TextField(
                                  controller: nameCtrl,
                                  autofocus: true,
                                  decoration: const InputDecoration(
                                    hintText: 'e.g. 500 gm, 1 kg, Pack of 2',
                                    border: OutlineInputBorder(),
                                  ),
                                ),
                                actions: [
                                  TextButton(onPressed: () => Navigator.pop(dCtx), child: const Text('Cancel')),
                                  ElevatedButton(
                                    style: ElevatedButton.styleFrom(backgroundColor: primaryRed),
                                    onPressed: () => Navigator.pop(dCtx, nameCtrl.text.trim()),
                                    child: const Text('Add', style: TextStyle(color: Colors.white)),
                                  ),
                                ],
                              ),
                            );
                            if (newName != null && newName.isNotEmpty) {
                              setModalState(() {
                                syncInputsToCurrentVariant();
                                workingVariants.add({
                                  'name': newName,
                                  'costPrice': costVal > 0 ? costVal : initialCost,
                                  'price': sellVal > 0 ? sellVal : initialPrice,
                                  'mrp': mrpVal > 0 ? mrpVal : initialMrp,
                                  'stock': 10,
                                });
                                selectedVariantIndex = workingVariants.length - 1;
                                loadVariantInputs(selectedVariantIndex);
                              });
                            }
                          },
                          borderRadius: BorderRadius.circular(6),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
                            decoration: BoxDecoration(
                              color: const Color(0xFFEFF6FF),
                              borderRadius: BorderRadius.circular(6),
                              border: Border.all(color: const Color(0xFFBFDBFE)),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(Icons.add_rounded, size: 14, color: Colors.blue),
                                const SizedBox(width: 2),
                                Text(
                                  '+ Add Variant',
                                  style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w800, color: Colors.blue.shade700),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: List.generate(workingVariants.length, (idx) {
                          final isSel = idx == selectedVariantIndex;
                          final v = workingVariants[idx];
                          final vName = (v['name'] ?? 'Variant ${idx + 1}').toString();
                          final rawVCost = (v['costPrice'] ?? v['cost_price'] ?? v['cp'] ?? v['cost'] as num?)?.toDouble();
                          final vCost = isSel ? costVal : ((rawVCost != null && rawVCost > 0) ? rawVCost : initialCost);
                          final rawVSell = (v['price'] as num?)?.toDouble();
                          final vSell = isSel ? sellVal : ((rawVSell != null && rawVSell > 0) ? rawVSell : initialPrice);

                          return Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: Bounceable(
                              onTap: () {
                                if (selectedVariantIndex == idx) return;
                                HapticFeedback.selectionClick();
                                setModalState(() {
                                  syncInputsToCurrentVariant();
                                  selectedVariantIndex = idx;
                                  loadVariantInputs(idx);
                                });
                              },
                              child: AnimatedContainer(
                                duration: const Duration(milliseconds: 180),
                                padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                                decoration: BoxDecoration(
                                  color: isSel ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9),
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(
                                    color: isSel ? const Color(0xFF0F172A) : const Color(0xFFCBD5E1),
                                    width: isSel ? 1.5 : 1,
                                  ),
                                  boxShadow: isSel
                                      ? [
                                          BoxShadow(
                                            color: Colors.black.withValues(alpha: 0.1),
                                            blurRadius: 6,
                                            offset: const Offset(0, 2),
                                          ),
                                        ]
                                      : null,
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(
                                      vName,
                                      style: GoogleFonts.inter(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w800,
                                        color: isSel ? Colors.white : slateDark,
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                                      decoration: BoxDecoration(
                                        color: isSel ? Colors.white.withValues(alpha: 0.2) : Colors.white,
                                        borderRadius: BorderRadius.circular(4),
                                      ),
                                      child: Text(
                                        '₹${vCost.toStringAsFixed(0)} / ₹${vSell.toStringAsFixed(0)}',
                                        style: GoogleFonts.inter(
                                          fontSize: 9.5,
                                          fontWeight: FontWeight.w800,
                                          color: isSel ? const Color(0xFF93C5FD) : const Color(0xFF2563EB),
                                        ),
                                      ),
                                    ),
                                    if (workingVariants.length > 1 && isSel) ...[
                                      const SizedBox(width: 6),
                                      GestureDetector(
                                        onTap: () {
                                          HapticFeedback.lightImpact();
                                          setModalState(() {
                                            workingVariants.removeAt(idx);
                                            selectedVariantIndex = 0;
                                            loadVariantInputs(0);
                                          });
                                        },
                                        child: const Icon(Icons.close_rounded, size: 14, color: Color(0xFFFCA5A5)),
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                            ),
                          );
                        }),
                      ),
                    ),
                  ] else ...[
                    const SizedBox(height: 10),
                    Align(
                      alignment: Alignment.centerRight,
                      child: InkWell(
                        onTap: () {
                          HapticFeedback.lightImpact();
                          setModalState(() {
                            final defaultName = unit.isNotEmpty ? unit : 'Standard';
                            workingVariants = [
                              {
                                'name': defaultName,
                                'costPrice': costVal > 0 ? costVal : initialCost,
                                'price': sellVal > 0 ? sellVal : initialPrice,
                                'mrp': mrpVal > 0 ? mrpVal : initialMrp,
                                'stock': int.tryParse(stockCtrl.text.trim()) ?? initialStock,
                              }
                            ];
                            selectedVariantIndex = 0;
                          });
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
                          decoration: BoxDecoration(
                            color: const Color(0xFFEFF6FF),
                            borderRadius: BorderRadius.circular(6),
                            border: Border.all(color: const Color(0xFFBFDBFE)),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.add_rounded, size: 14, color: Colors.blue),
                              const SizedBox(width: 2),
                              Text(
                                '+ Add Variants (e.g. 250g, 500g)',
                                style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w800, color: Colors.blue.shade700),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],

                  const SizedBox(height: 14),
                  // Live Margin Card
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    decoration: BoxDecoration(
                      color: profit >= 0 ? const Color(0xFFF0FDF4) : const Color(0xFFFEF2F2),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: profit >= 0 ? const Color(0xFFBBF7D0) : const Color(0xFFFECACA),
                      ),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          profit >= 0 ? Icons.trending_up_rounded : Icons.warning_amber_rounded,
                          color: marginColor,
                          size: 20,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                workingVariants.isNotEmpty
                                    ? 'Margin for $currentVariantName'
                                    : 'Real-Time Margin Calculation',
                                style: GoogleFonts.inter(fontSize: 10.5, fontWeight: FontWeight.w700, color: slateMuted),
                              ),
                              Text(
                                marginLabel,
                                style: GoogleFonts.inter(fontSize: 12.5, fontWeight: FontWeight.w900, color: marginColor),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      // Cost Price Input
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Cost Price (₹)',
                              style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w800, color: Colors.blue.shade800),
                            ),
                            const SizedBox(height: 5),
                            TextField(
                              controller: costCtrl,
                              keyboardType: const TextInputType.numberWithOptions(decimal: true),
                              onChanged: (_) { syncInputsToCurrentVariant(); setModalState(() {}); },
                              decoration: InputDecoration(
                                prefixText: '₹ ',
                                hintText: '0.00',
                                filled: true,
                                fillColor: const Color(0xFFF8FAFC),
                                contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                                border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFCBD5E1))),
                                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFCBD5E1))),
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text('Supplier supply rate', style: GoogleFonts.inter(fontSize: 9.5, color: slateMuted)),
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      // Selling Price Input
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Selling Price (₹)',
                              style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w800, color: slateDark),
                            ),
                            const SizedBox(height: 5),
                            TextField(
                              controller: sellCtrl,
                              keyboardType: const TextInputType.numberWithOptions(decimal: true),
                              onChanged: (_) { syncInputsToCurrentVariant(); setModalState(() {}); },
                              decoration: InputDecoration(
                                prefixText: '₹ ',
                                hintText: '0.00',
                                filled: true,
                                fillColor: const Color(0xFFF8FAFC),
                                contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                                border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFCBD5E1))),
                                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFCBD5E1))),
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text('Customer retail price', style: GoogleFonts.inter(fontSize: 9.5, color: slateMuted)),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      // MRP Input
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Printed MRP (₹)',
                              style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: slateDark),
                            ),
                            const SizedBox(height: 5),
                            TextField(
                              controller: mrpCtrl,
                              keyboardType: const TextInputType.numberWithOptions(decimal: true),
                              onChanged: (_) { syncInputsToCurrentVariant(); setModalState(() {}); },
                              decoration: InputDecoration(
                                prefixText: '₹ ',
                                hintText: '0.00',
                                filled: true,
                                fillColor: const Color(0xFFF8FAFC),
                                contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                                border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFCBD5E1))),
                                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFCBD5E1))),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      // Stock Quantity Input
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Current Stock',
                              style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: slateDark),
                            ),
                            const SizedBox(height: 5),
                            TextField(
                              controller: stockCtrl,
                              keyboardType: TextInputType.number,
                              decoration: InputDecoration(
                                suffixText: 'units',
                                hintText: '0',
                                filled: true,
                                fillColor: const Color(0xFFF8FAFC),
                                contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                                border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFCBD5E1))),
                                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFCBD5E1))),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 20),
                  // Save Button
                  SizedBox(
                    width: double.infinity,
                    height: 48,
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: primaryRed,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        elevation: 0,
                      ),
                      onPressed: isSaving ? null : () async {
                        setModalState(() => isSaving = true);
                        syncInputsToCurrentVariant();
                        try {
                          final dio = ref.read(dioProvider);

                          Map<String, dynamic> patchData;
                          if (workingVariants.isNotEmpty) {
                            // Find lowest price variant or active selected variant as display default
                            final sortedVars = [...workingVariants]
                              ..sort((a, b) => ((a['price'] as num?)?.toDouble() ?? 0).compareTo((b['price'] as num?)?.toDouble() ?? 0));
                            final lowestVar = sortedVars.first;
                            final totalStock = workingVariants.fold<int>(
                              0,
                              (sum, v) => sum + ((v['stock'] as num?)?.toInt() ?? 0),
                            );
                            patchData = {
                              'costPrice': (lowestVar['costPrice'] as num?)?.toDouble() ?? costVal,
                              'price': (lowestVar['price'] as num?)?.toDouble() ?? sellVal,
                              'mrp': (lowestVar['mrp'] as num?)?.toDouble() ?? mrpVal,
                              'stock': totalStock > 0 ? totalStock : (int.tryParse(stockCtrl.text.trim()) ?? initialStock),
                              'variants': workingVariants,
                            };
                          } else {
                            patchData = {
                              'costPrice': costVal,
                              'price': sellVal,
                              'mrp': mrpVal,
                              'stock': int.tryParse(stockCtrl.text.trim()) ?? initialStock,
                            };
                          }

                          // Optimistically update the product object in the UI list immediately
                          prod['costPrice'] = patchData['costPrice'];
                          prod['price'] = patchData['price'];
                          prod['mrp'] = patchData['mrp'];
                          prod['stock'] = patchData['stock'];
                          if (workingVariants.isNotEmpty) {
                            prod['variants'] = List<Map<String, dynamic>>.from(workingVariants);
                          }
                          setState(() {});

                          final res = await dio.patch(
                            '/api/vendors/products/$prodId/prices',
                            data: patchData,
                          );
                          if (res.statusCode == 200) {
                            if (ctx.mounted) Navigator.pop(ctx);
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text('Updated rates for "$prodName"!'),
                                  backgroundColor: brandGreen,
                                ),
                              );
                            }
                            if (_selectedVendorId != null) {
                              _fetchVendorDetails(_selectedVendorId!);
                            }
                          }
                        } catch (e) {
                          setModalState(() => isSaving = false);
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text('Failed to update rates: $e'), backgroundColor: Colors.red),
                            );
                          }
                        }
                      },
                      child: isSaving
                          ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                          : Text('Save Rates', style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w800, color: Colors.white)),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  void _handleBackPress() {
    HapticFeedback.lightImpact();
    ref.read(staffCustomerModeProvider.notifier).setCustomerMode(true);
    Navigator.of(context).pushNamedAndRemoveUntil('/home', (route) => false);
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: !widget.showAppBar,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _handleBackPress();
      },
      child: Scaffold(
        backgroundColor: const Color(0xFFF8FAFC),
        appBar: widget.showAppBar
            ? AppBar(
                backgroundColor: slateDark,
                elevation: 0,
                leading: IconButton(
                  icon: const Icon(Icons.arrow_back_ios_new_rounded, color: Colors.white, size: 16),
                  tooltip: 'Back to Store',
                  onPressed: _handleBackPress,
                ),
                title: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        widget.isVendorSelf ? 'Vendor Portal' : 'Vendor Console',
                        style: GoogleFonts.outfit(fontSize: 16.5, fontWeight: FontWeight.w800, color: Colors.white),
                      ),
                      const SizedBox(width: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
                        decoration: BoxDecoration(
                          color: widget.isVendorSelf ? const Color(0xFF10B981).withValues(alpha: 0.2) : primaryRed.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(
                            color: widget.isVendorSelf ? const Color(0xFF10B981).withValues(alpha: 0.4) : primaryRed.withValues(alpha: 0.4),
                            width: 1,
                          ),
                        ),
                        child: Text(
                          widget.isVendorSelf ? 'LIVE' : 'ADMIN',
                          style: GoogleFonts.inter(
                            fontSize: 9,
                            fontWeight: FontWeight.w900,
                            color: widget.isVendorSelf ? const Color(0xFF34D399) : const Color(0xFFF87171),
                            letterSpacing: 0.5,
                          ),
                        ),
                      ),
                    ],
                  ),
                  Text(
                    widget.isVendorSelf
                        ? (_vendorProfile?['name'] ?? 'Supplier Hub · Live')
                        : 'Live Dispatch, Sales & Inventory',
                    style: GoogleFonts.inter(fontSize: 11, color: const Color(0xFF94A3B8)),
                  ),
                ],
              ),
              actions: [
                if (_selectedVendorId != null && !widget.isVendorSelf)
                  IconButton(
                    icon: const Icon(Icons.shield_outlined, color: Color(0xFFFBBF24)),
                    tooltip: 'Pause / Manage Serviceability',
                    onPressed: () {
                      final vendorName = _vendorProfile?['name'] ?? 'Vendor Outlet';
                      StoreServiceabilitySheet.show(
                        context,
                        targetType: 'RESTAURANT',
                        targetId: _selectedVendorId!,
                        storeName: vendorName,
                        currentIsOpen: true,
                        dio: ref.read(dioProvider),
                        onStatusChanged: (newOpen, pauseUntil) {
                          _fetchVendorDetails(_selectedVendorId!);
                          _fetchLiveOrders(_selectedVendorId!);
                        },
                      );
                    },
                  ),
                IconButton(
                  icon: const Icon(Icons.refresh_rounded, color: Colors.white),
                  tooltip: 'Refresh',
                  onPressed: () {
                    if (widget.isVendorSelf && _selectedVendorId != null) {
                      _fetchVendorDetails(_selectedVendorId!);
                      _fetchLiveOrders(_selectedVendorId!);
                    } else {
                      _fetchVendors();
                    }
                  },
                ),
                if (widget.isVendorSelf)
                  IconButton(
                    icon: const Icon(Icons.logout_rounded, color: Color(0xFFEF4444)),
                    tooltip: 'Sign Out',
                    onPressed: _handleVendorSignOut,
                  ),
              ],
            )
          : null,
      body: ((_isLoadingVendors && !widget.isVendorSelf) || (widget.isVendorSelf && (_isLoadingDetails || _vendorProfile == null)))
          ? const VendorConsoleSkeleton()
          : (!widget.isVendorSelf && _vendors.isEmpty)
              ? _buildEmptyVendorsView()
              : NestedScrollView(
                  headerSliverBuilder: (context, innerBoxIsScrolled) => [
                    // Vendor Selector Header Strip (Scrolls away)
                    SliverToBoxAdapter(
                      child: _buildVendorSelectorStrip(),
                    ),

                    // Financial Summary Banner (Scrolls away)
                    SliverToBoxAdapter(
                      child: _buildFinancialKPIBanner(),
                    ),

                    // Navigation Tabs (Pins cleanly below AppBar) — 3 clean truncation-free tabs
                    SliverPersistentHeader(
                      pinned: true,
                      delegate: _VendorTabBarHeaderDelegate(
                        tabBar: TabBar(
                          controller: _tabController,
                          isScrollable: false,
                          labelPadding: const EdgeInsets.symmetric(horizontal: 4),
                          labelColor: primaryRed,
                          unselectedLabelColor: slateMuted,
                          indicatorColor: primaryRed,
                          indicatorWeight: 3,
                          indicatorSize: TabBarIndicatorSize.label,
                          dividerColor: const Color(0xFFF1F5F9),
                          labelStyle: GoogleFonts.inter(fontSize: 12.5, fontWeight: FontWeight.w800),
                          unselectedLabelStyle: GoogleFonts.inter(fontSize: 12.5, fontWeight: FontWeight.w600),
                          tabs: [
                            Tab(
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Text('🔔 Live'),
                                  if (_liveOrders.where((o) => o['status'] != 'DELIVERED').isNotEmpty) ...[
                                    const SizedBox(width: 5),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
                                      decoration: BoxDecoration(
                                        color: primaryRed,
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Text(
                                        '${_liveOrders.where((o) => o['status'] != 'DELIVERED').length}',
                                        style: const TextStyle(fontSize: 9.5, color: Colors.white, fontWeight: FontWeight.w900),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            const Tab(text: '📊 Sales'),
                            Tab(
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Text('📦 Products'),
                                  if (_lowStockItems.isNotEmpty) ...[
                                    const SizedBox(width: 5),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFD97706),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Text(
                                        '${_lowStockItems.length}',
                                        style: const TextStyle(fontSize: 9.5, color: Colors.white, fontWeight: FontWeight.w900),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                  body: _isLoadingDetails
                      ? const AdminOrdersListSkeleton(itemCount: 3)
                      : TabBarView(
                          controller: _tabController,
                          children: [
                            _buildLiveOrdersTab(),
                            _buildSalesTab(),
                            _buildProductsTab(),
                          ],
                        ),
                ),
      ),
    );
  }

  Widget _buildEmptyVendorsView() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: const BoxDecoration(color: Color(0xFFF1F5F9), shape: BoxShape.circle),
              child: const Icon(Icons.store_mall_directory_rounded, size: 48, color: slateMuted),
            ),
            const SizedBox(height: 16),
            Text('No Vendors Registered Yet', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w800, color: slateDark)),
            const SizedBox(height: 6),
            Text('Vendors mapped in backend will appear here with sales and attached products.', textAlign: TextAlign.center, style: GoogleFonts.inter(fontSize: 12, color: slateMuted)),
            const SizedBox(height: 20),
            ElevatedButton.icon(
              style: ElevatedButton.styleFrom(backgroundColor: primaryRed, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))),
              icon: const Icon(Icons.refresh_rounded, size: 16),
              label: const Text('Refresh'),
              onPressed: _fetchVendors,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildVendorSelectorStrip() {
    if (widget.isVendorSelf) {
      final name = _vendorProfile?['name'] ?? _vendorProfile?['companyName'] ?? 'Supplier Partner';
      final phone = _vendorProfile?['phone'] ?? '';
      final code = _vendorProfile?['vendorCode'] ?? '';
      return Container(
        color: slateDark,
        padding: const EdgeInsets.fromLTRB(14, 6, 14, 10),
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: slateCard,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: const Color(0xFF334155)),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.2),
                blurRadius: 8,
                offset: const Offset(0, 3),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Container(
                    width: 38,
                    height: 38,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [Color(0xFFDC2626), Color(0xFF991B1B)],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Center(
                      child: Icon(Icons.storefront_rounded, color: Colors.white, size: 20),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Wrap(
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: 6,
                          runSpacing: 3,
                          children: [
                            Text(
                              name,
                              style: GoogleFonts.outfit(
                                fontSize: Responsive.scaledFontSize(context, 16),
                                fontWeight: FontWeight.w800,
                                color: Colors.white,
                                letterSpacing: -0.2,
                              ),
                              maxLines: 2,
                              softWrap: true,
                            ),
                            if (code.isNotEmpty)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 5.5, vertical: 2),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF0F172A),
                                  borderRadius: BorderRadius.circular(5),
                                  border: Border.all(color: const Color(0xFF475569), width: 0.8),
                                ),
                                child: Text(
                                  code,
                                  style: GoogleFonts.jetBrainsMono(
                                    fontSize: 9.5,
                                    color: const Color(0xFF94A3B8),
                                    fontWeight: FontWeight.w700,
                                    letterSpacing: 0.4,
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Bounceable(
                    onTap: () {
                      HapticFeedback.lightImpact();
                      final vendorName = _vendorProfile?['name'] ?? 'Supplier Partner';
                      StoreServiceabilitySheet.show(
                        context,
                        targetType: 'RESTAURANT',
                        targetId: _selectedVendorId ?? widget.initialVendorId ?? '',
                        storeName: vendorName,
                        currentIsOpen: true,
                        dio: ref.read(dioProvider),
                        onStatusChanged: (newOpen, pauseUntil) {
                          if (_selectedVendorId != null) {
                            _fetchVendorDetails(_selectedVendorId!);
                            _fetchLiveOrders(_selectedVendorId!);
                          }
                        },
                      );
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEF3C7).withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: const Color(0xFFF59E0B).withValues(alpha: 0.35)),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.shield_outlined, size: 13, color: Color(0xFFFBBF24)),
                          const SizedBox(width: 4),
                          Text(
                            'Pause',
                            style: GoogleFonts.inter(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: const Color(0xFFFBBF24),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Container(
                height: 1,
                color: const Color(0xFF334155).withValues(alpha: 0.5),
              ),
              const SizedBox(height: 7),
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: brandGreen.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(5),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.verified_rounded, size: 11, color: brandGreen),
                        const SizedBox(width: 4),
                        Text(
                          'Verified Partner',
                          style: GoogleFonts.inter(
                            fontSize: 10,
                            color: brandGreen,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (phone.isNotEmpty) ...[
                    const SizedBox(width: 8),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.phone_rounded, size: 11, color: Color(0xFF94A3B8)),
                        const SizedBox(width: 4),
                        Text(
                          phone,
                          style: GoogleFonts.inter(
                            fontSize: 10.5,
                            color: const Color(0xFFCBD5E1),
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      );
    }

    return Container(
      color: slateDark,
      padding: const EdgeInsets.fromLTRB(14, 8, 14, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            physics: const BouncingScrollPhysics(),
            child: Row(
              children: _vendors.map((v) {
                final id = v['id']?.toString() ?? '';
                final isSelected = id == _selectedVendorId;
                final name = v['name'] ?? 'Vendor';
                final code = v['vendorCode'] ?? 'VND';

                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: Bounceable(
                    onTap: () {
                      if (_selectedVendorId == id) return;
                      HapticFeedback.selectionClick();
                      setState(() => _selectedVendorId = id);
                      _fetchVendorDetails(id);
                      _fetchLiveOrders(id);
                    },
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 200),
                      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
                      decoration: BoxDecoration(
                        gradient: isSelected
                            ? const LinearGradient(
                                colors: [Color(0xFFE20A22), Color(0xFFFF3B30)],
                                begin: Alignment.topLeft,
                                end: Alignment.bottomRight,
                              )
                            : null,
                        color: isSelected ? null : const Color(0xFF1E293B),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: isSelected ? Colors.transparent : const Color(0xFF334155),
                          width: 1.2,
                        ),
                        boxShadow: isSelected
                            ? [
                                BoxShadow(
                                  color: const Color(0xFFE20A22).withValues(alpha: 0.35),
                                  blurRadius: 10,
                                  offset: const Offset(0, 3),
                                ),
                              ]
                            : null,
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.storefront_rounded,
                            size: 14,
                            color: isSelected ? Colors.white : const Color(0xFF94A3B8),
                          ),
                          const SizedBox(width: 7),
                          Text(
                            name,
                            style: GoogleFonts.inter(
                              fontSize: 12.5,
                              fontWeight: isSelected ? FontWeight.w900 : FontWeight.w700,
                              color: isSelected ? Colors.white : const Color(0xFFCBD5E1),
                            ),
                          ),
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 5.5, vertical: 1.5),
                            decoration: BoxDecoration(
                              color: isSelected
                                  ? Colors.white.withValues(alpha: 0.22)
                                  : const Color(0xFF0F172A),
                              borderRadius: BorderRadius.circular(5),
                            ),
                            child: Text(
                              code,
                              style: GoogleFonts.inter(
                                fontSize: 9.5,
                                fontWeight: FontWeight.w800,
                                color: isSelected ? Colors.white : const Color(0xFF94A3B8),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              }).toList(),
            ),
          ),
          if (_vendorProfile != null) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                if ((_vendorProfile!['phone'] ?? '').isNotEmpty) ...[
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
                    decoration: BoxDecoration(
                      color: const Color(0xFF1E293B),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: const Color(0xFF334155), width: 0.8),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.phone_rounded, size: 12, color: Color(0xFF38BDF8)),
                        const SizedBox(width: 5),
                        Text(
                          _vendorProfile!['phone'],
                          style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w600, color: const Color(0xFFE2E8F0)),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                ],
                if ((_vendorProfile!['companyName'] ?? _vendorProfile!['category'] ?? '').isNotEmpty) ...[
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
                    decoration: BoxDecoration(
                      color: const Color(0xFF1E293B),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: const Color(0xFF334155), width: 0.8),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.storefront_rounded, size: 12, color: Color(0xFFFBBF24)),
                        const SizedBox(width: 5),
                        Text(
                          _vendorProfile!['companyName'] ?? _vendorProfile!['category'] ?? 'Supplier',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w600, color: const Color(0xFFE2E8F0)),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildFinancialKPIBanner() {
    final units = (_kpis['totalUnitsSold'] as num?)?.toInt() ?? 0;
    final payable = (_kpis['totalPayableAmount'] as num?)?.toDouble() ?? 0.0;
    final productsCount = (_kpis['totalProducts'] as num?)?.toInt() ?? _products.length;

    return Container(
      margin: const EdgeInsets.fromLTRB(12, 8, 12, 6),
      child: Row(
        children: [
          Expanded(
            child: _buildKPITile(
              label: 'ITEMS',
              value: '$productsCount',
              icon: Icons.layers_rounded,
              bgColor: const Color(0xFFEFF6FF),
              borderColor: const Color(0xFFBFDBFE),
              textColor: const Color(0xFF1D4ED8),
              iconColor: const Color(0xFF2563EB),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: _buildKPITile(
              label: 'SOLD',
              value: '$units',
              icon: Icons.shopping_bag_rounded,
              bgColor: const Color(0xFFECFDF5),
              borderColor: const Color(0xFFA7F3D0),
              textColor: const Color(0xFF047857),
              iconColor: const Color(0xFF059669),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: GestureDetector(
              onTap: () => _openToolSheet('💵 Payouts & Settlements', _buildPayoutsTab()),
              child: _buildKPITile(
                label: 'PAYABLE',
                value: '₹${payable.toStringAsFixed(0)}',
                icon: Icons.payments_rounded,
                bgColor: const Color(0xFFFFF7ED),
                borderColor: const Color(0xFFFED7AA),
                textColor: const Color(0xFFC2410C),
                iconColor: const Color(0xFFEA580C),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildKPITile({
    required String label,
    required String value,
    required IconData icon,
    required Color bgColor,
    required Color borderColor,
    required Color textColor,
    required Color iconColor,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: bgColor,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: borderColor, width: 1),
      ),
      child: Row(
        children: [
          Icon(icon, size: 16, color: iconColor),
          const SizedBox(width: 6),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  label,
                  style: GoogleFonts.inter(
                    fontSize: 8.5,
                    fontWeight: FontWeight.w800,
                    color: slateMuted,
                    letterSpacing: 0.4,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                Text(
                  value,
                  style: GoogleFonts.inter(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w900,
                    color: textColor,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  void _openToolSheet(String title, Widget child) {
    HapticFeedback.lightImpact();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        height: MediaQuery.of(context).size.height * 0.85,
        decoration: const BoxDecoration(
          color: Color(0xFFF8FAFC),
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 14, 12, 10),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      title,
                      style: GoogleFonts.inter(fontSize: 15, fontWeight: FontWeight.w900, color: slateDark),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close_rounded, color: slateMuted),
                    onPressed: () => Navigator.pop(ctx),
                  ),
                ],
              ),
            ),
            const Divider(height: 1, color: Color(0xFFE2E8F0)),
            Expanded(child: child),
          ],
        ),
      ),
    );
  }

  // ── Tab 1: Sales (Bikri) with Date Filter & Date-Wise / Product-Wise Views ──
  Widget _buildSalesTab() {
    final periods = [
      {'id': 'TODAY', 'label': 'Today'},
      {'id': 'YESTERDAY', 'label': 'Yesterday'},
      {'id': 'WEEK', 'label': 'Last 7 Days'},
      {'id': 'THIS_MONTH', 'label': 'This Month'},
      {'id': 'CUSTOM', 'label': 'Custom 📅'},
      {'id': 'ALL', 'label': 'All Time'},
    ];

    // Filtered product-wise items
    final filteredProducts = _itemizedSales.where((it) {
      if (_searchQuery.isEmpty) return true;
      final name = (it['name'] ?? '').toString().toLowerCase();
      final barcode = (it['barcode'] ?? '').toString().toLowerCase();
      final unit = (it['unit'] ?? '').toString().toLowerCase();
      return name.contains(_searchQuery) || barcode.contains(_searchQuery) || unit.contains(_searchQuery);
    }).toList();

    // Filtered daily items
    final filteredDaily = _dailySales.where((day) {
      if (_searchQuery.isEmpty) return true;
      final dateStr = (day['date'] ?? '').toString().toLowerCase();
      if (dateStr.contains(_searchQuery)) return true;
      final items = (day['items'] as List<dynamic>?) ?? [];
      return items.any((it) {
        final name = (it['name'] ?? '').toString().toLowerCase();
        final unit = (it['unit'] ?? '').toString().toLowerCase();
        return name.contains(_searchQuery) || unit.contains(_searchQuery);
      });
    }).toList();

    final totalUnitsSold = (_kpis['totalUnitsSold'] as num?)?.toInt() ?? 0;
    final totalPayable = (_kpis['totalPayableAmount'] as num?)?.toDouble() ?? 0.0;

    return Column(
      children: [
        // 1. Date Filter Chips Bar
        Container(
          height: 38,
          margin: const EdgeInsets.only(top: 6, bottom: 4),
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            itemCount: periods.length,
            separatorBuilder: (_, __) => const SizedBox(width: 6),
            itemBuilder: (context, index) {
              final p = periods[index];
              final id = p['id']!;
              final isSelected = _selectedSalesPeriod == id;

              return Bounceable(
                onTap: () => _onPeriodTap(id),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                  decoration: BoxDecoration(
                    color: isSelected ? primaryRed : Colors.white,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(
                      color: isSelected ? primaryRed : const Color(0xFFE2E8F0),
                      width: 1.1,
                    ),
                    boxShadow: isSelected
                        ? [
                            BoxShadow(
                              color: primaryRed.withValues(alpha: 0.25),
                              blurRadius: 6,
                              offset: const Offset(0, 2),
                            ),
                          ]
                        : null,
                  ),
                  child: Center(
                    child: Text(
                      p['label']!,
                      style: GoogleFonts.inter(
                        fontSize: 11.5,
                        fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
                        color: isSelected ? Colors.white : slateDark,
                      ),
                    ),
                  ),
                ),
              );
            },
          ),
        ),

        // 2. Custom Date Range Banner (if CUSTOM is selected)
        if (_selectedSalesPeriod == 'CUSTOM' && _customStartDate != null && _customEndDate != null)
          Container(
            margin: const EdgeInsets.fromLTRB(14, 2, 14, 6),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(
              color: const Color(0xFFEFF6FF),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: const Color(0xFFBFDBFE)),
            ),
            child: Row(
              children: [
                const Icon(Icons.date_range_rounded, size: 14, color: Color(0xFF2563EB)),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '${DateFormat('dd MMM yyyy').format(_customStartDate!)} - ${DateFormat('dd MMM yyyy').format(_customEndDate!)}',
                    style: GoogleFonts.inter(fontSize: 11.5, fontWeight: FontWeight.w700, color: const Color(0xFF1E40AF)),
                  ),
                ),
                Bounceable(
                  onTap: _selectCustomDateRange,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: const Color(0xFF2563EB),
                      borderRadius: BorderRadius.circular(5),
                    ),
                    child: Text(
                      'Change',
                      style: GoogleFonts.inter(fontSize: 10.5, fontWeight: FontWeight.w800, color: Colors.white),
                    ),
                  ),
                ),
              ],
            ),
          ),

        // 3. Mini KPI Strip & View Mode Switcher
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 2, 14, 8),
          child: Row(
            children: [
              // Period Stats Chip
              Expanded(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF8FAFC),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.local_shipping_outlined, size: 13, color: brandGreen),
                          const SizedBox(width: 4),
                          Text(
                            '$totalUnitsSold pcs sold',
                            style: GoogleFonts.inter(fontSize: 11.5, fontWeight: FontWeight.w800, color: slateDark),
                          ),
                        ],
                      ),
                      Text(
                        '₹${totalPayable.toStringAsFixed(0)}',
                        style: GoogleFonts.inter(fontSize: 12.5, fontWeight: FontWeight.w900, color: primaryRed),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 8),

              // View Mode Toggle (Date-Wise vs Product-Wise)
              Container(
                padding: const EdgeInsets.all(2.5),
                decoration: BoxDecoration(
                  color: const Color(0xFFE2E8F0),
                  borderRadius: BorderRadius.circular(9),
                ),
                child: Row(
                  children: [
                    Bounceable(
                      onTap: () {
                        if (_salesViewMode != 'DATE_WISE') {
                          HapticFeedback.selectionClick();
                          setState(() => _salesViewMode = 'DATE_WISE');
                        }
                      },
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                        decoration: BoxDecoration(
                          color: _salesViewMode == 'DATE_WISE' ? Colors.white : Colors.transparent,
                          borderRadius: BorderRadius.circular(7),
                          boxShadow: _salesViewMode == 'DATE_WISE'
                              ? [
                                  BoxShadow(
                                    color: Colors.black.withValues(alpha: 0.05),
                                    blurRadius: 4,
                                    offset: const Offset(0, 1),
                                  ),
                                ]
                              : null,
                        ),
                        child: Row(
                          children: [
                            Icon(
                              Icons.calendar_today_rounded,
                              size: 11,
                              color: _salesViewMode == 'DATE_WISE' ? primaryRed : slateMuted,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              'Rozana',
                              style: GoogleFonts.inter(
                                fontSize: 10.5,
                                fontWeight: _salesViewMode == 'DATE_WISE' ? FontWeight.w800 : FontWeight.w600,
                                color: _salesViewMode == 'DATE_WISE' ? slateDark : slateMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    Bounceable(
                      onTap: () {
                        if (_salesViewMode != 'PRODUCT_WISE') {
                          HapticFeedback.selectionClick();
                          setState(() => _salesViewMode = 'PRODUCT_WISE');
                        }
                      },
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                        decoration: BoxDecoration(
                          color: _salesViewMode == 'PRODUCT_WISE' ? Colors.white : Colors.transparent,
                          borderRadius: BorderRadius.circular(7),
                          boxShadow: _salesViewMode == 'PRODUCT_WISE'
                              ? [
                                  BoxShadow(
                                    color: Colors.black.withValues(alpha: 0.05),
                                    blurRadius: 4,
                                    offset: const Offset(0, 1),
                                  ),
                                ]
                              : null,
                        ),
                        child: Row(
                          children: [
                            Icon(
                              Icons.inventory_2_outlined,
                              size: 11,
                              color: _salesViewMode == 'PRODUCT_WISE' ? primaryRed : slateMuted,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              'Items',
                              style: GoogleFonts.inter(
                                fontSize: 10.5,
                                fontWeight: _salesViewMode == 'PRODUCT_WISE' ? FontWeight.w800 : FontWeight.w600,
                                color: _salesViewMode == 'PRODUCT_WISE' ? slateDark : slateMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),

        // 4. Tab Body: Date-Wise or Product-Wise
        Expanded(
          child: _salesViewMode == 'DATE_WISE'
              ? _buildDateWiseSalesList(filteredDaily)
              : _buildProductWiseSalesList(filteredProducts),
        ),
      ],
    );
  }

  Widget _buildDateWiseSalesList(List<Map<String, dynamic>> dailyList) {
    if (dailyList.isEmpty) {
      return SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 40, horizontal: 20),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.all(16),
                decoration: const BoxDecoration(color: Color(0xFFF1F5F9), shape: BoxShape.circle),
                child: const Icon(Icons.event_busy_rounded, color: slateMuted, size: 32),
              ),
              const SizedBox(height: 12),
              Text(
                'No sales recorded in this period',
                style: GoogleFonts.inter(color: slateDark, fontSize: 13.5, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 4),
              Text(
                'Try selecting another period like "All Time" or "Last 7 Days"',
                style: GoogleFonts.inter(color: slateMuted, fontSize: 11),
              ),
            ],
          ),
        ),
      );
    }

    return ListView.separated(
      physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
      padding: const EdgeInsets.fromLTRB(14, 2, 14, 80),
      itemCount: dailyList.length,
      separatorBuilder: (_, __) => const SizedBox(height: 10),
      itemBuilder: (context, index) {
        final day = dailyList[index];
        final rawDate = day['date']?.toString() ?? '';
        final totalUnits = (day['totalUnits'] as num?)?.toInt() ?? 0;
        final totalPayable = (day['totalPayable'] as num?)?.toDouble() ?? 0.0;
        final items = (day['items'] as List<dynamic>?)
                ?.map((e) => Map<String, dynamic>.from(e))
                .toList() ??
            [];

        String formattedDate = rawDate;
        String dayBadge = '';
        try {
          final dt = DateTime.parse(rawDate);
          final now = DateTime.now();
          final today = DateTime(now.year, now.month, now.day);
          final checkDt = DateTime(dt.year, dt.month, dt.day);
          if (checkDt == today) {
            dayBadge = 'TODAY';
            formattedDate = DateFormat('dd MMM yyyy').format(dt);
          } else if (checkDt == today.subtract(const Duration(days: 1))) {
            dayBadge = 'YESTERDAY';
            formattedDate = DateFormat('dd MMM yyyy').format(dt);
          } else {
            formattedDate = DateFormat('EEE, dd MMM yyyy').format(dt);
          }
        } catch (_) {}

        return Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: slateBorder),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.02),
                blurRadius: 6,
                offset: const Offset(0, 2),
              ),
            ],
          ),
          child: Theme(
            data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
            child: ExpansionTile(
              initiallyExpanded: index == 0,
              tilePadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
              childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
              leading: Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: dayBadge == 'TODAY'
                      ? primaryRed.withValues(alpha: 0.1)
                      : const Color(0xFFF1F5F9),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Center(
                  child: Icon(
                    dayBadge == 'TODAY' ? Icons.today_rounded : Icons.calendar_today_rounded,
                    size: 18,
                    color: dayBadge == 'TODAY' ? primaryRed : slateDark,
                  ),
                ),
              ),
              title: Row(
                children: [
                  Text(
                    formattedDate,
                    style: GoogleFonts.inter(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                      color: slateDark,
                    ),
                  ),
                  if (dayBadge.isNotEmpty) ...[
                    const SizedBox(width: 6),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                      decoration: BoxDecoration(
                        color: dayBadge == 'TODAY' ? primaryRed : const Color(0xFF475569),
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        dayBadge,
                        style: GoogleFonts.inter(
                          fontSize: 8.5,
                          fontWeight: FontWeight.w900,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
              subtitle: Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
                      decoration: BoxDecoration(
                        color: const Color(0xFFDCFCE7),
                        borderRadius: BorderRadius.circular(5),
                      ),
                      child: Text(
                        '$totalUnits units sold',
                        style: GoogleFonts.inter(
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          color: const Color(0xFF15803D),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      '${items.length} items',
                      style: GoogleFonts.inter(fontSize: 10, color: slateMuted, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
              trailing: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    '₹${totalPayable.toStringAsFixed(0)}',
                    style: GoogleFonts.inter(
                      fontSize: 14,
                      fontWeight: FontWeight.w900,
                      color: slateDark,
                    ),
                  ),
                  Text(
                    'Vendor Payable',
                    style: GoogleFonts.inter(fontSize: 8.5, color: slateMuted, fontWeight: FontWeight.w600),
                  ),
                ],
              ),
              children: [
                const Divider(height: 1, color: Color(0xFFF1F5F9)),
                const SizedBox(height: 8),
                ...items.map((it) {
                  final name = it['name'] ?? 'Item';
                  final unit = (it['unit'] ?? '').toString().trim();
                  final cost = (it['unitCostPrice'] as num?)?.toDouble() ?? 0.0;
                  final sold = (it['unitsSold'] as num?)?.toInt() ?? 0;
                  final payable = (it['totalPayable'] as num?)?.toDouble() ?? 0.0;

                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        Container(
                          width: 6,
                          height: 6,
                          decoration: const BoxDecoration(
                            color: brandGreen,
                            shape: BoxShape.circle,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                name,
                                style: GoogleFonts.inter(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  color: slateDark,
                                ),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                              if (unit.isNotEmpty)
                                Text(
                                  unit,
                                  style: GoogleFonts.inter(fontSize: 10, color: slateMuted),
                                ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            if (cost <= 0)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFFEF3C7),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: Text(
                                  '$sold pcs · Not Mentioned',
                                  style: GoogleFonts.inter(
                                    fontSize: 9.5,
                                    color: const Color(0xFFB45309),
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              )
                            else ...[
                              Text(
                                '₹${payable.toStringAsFixed(0)}',
                                style: GoogleFonts.inter(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w800,
                                  color: slateDark,
                                ),
                              ),
                              Text(
                                '$sold pcs @ ₹${cost.toStringAsFixed(0)}',
                                style: GoogleFonts.inter(
                                  fontSize: 9.5,
                                  color: slateMuted,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                  );
                }),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildProductWiseSalesList(List<Map<String, dynamic>> filtered) {
    if (filtered.isEmpty) {
      return SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
        child: Padding(
          padding: const EdgeInsets.only(top: 80),
          child: Center(
            child: Text('No product sales recorded in period', style: GoogleFonts.inter(color: slateMuted, fontSize: 13)),
          ),
        ),
      );
    }

    return ListView.separated(
      physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
      padding: const EdgeInsets.fromLTRB(14, 4, 14, 80),
      itemCount: filtered.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (context, index) {
        final item = filtered[index];
        final name = item['name'] ?? 'Product';
        final units = (item['unitsSold'] as num?)?.toInt() ?? 0;
        final cost = (item['unitCostPrice'] as num?)?.toDouble() ?? 0.0;
        final total = (item['totalPayable'] as num?)?.toDouble() ?? 0.0;
        final stock = (item['currentStock'] as num?)?.toInt() ?? 0;
        final imgUrl = _resolveImgUrl(item['imageUrl']);
        final weightVariant = OrderItemHelper.resolveWeightOrVariant(item, name);

        return Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: slateBorder),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              // Photo Thumbnail
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFE2E8F0)),
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(9),
                  child: imgUrl.isNotEmpty
                      ? CachedNetworkImage(
                          imageUrl: imgUrl,
                          fit: BoxFit.contain,
                          errorWidget: (_, __, ___) => const Icon(Icons.inventory_2_outlined, color: slateMuted, size: 22),
                        )
                      : const Icon(Icons.inventory_2_outlined, color: slateMuted, size: 22),
                ),
              ),
              const SizedBox(width: 10),

              // Title, Unit Badge & Stock
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      name,
                      style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w800, color: slateDark),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 3),
                    Row(
                      children: [
                        if (weightVariant.isNotEmpty) ...[
                          OrderItemHelper.buildWeightBadge(context, weightVariant),
                          const SizedBox(width: 6),
                        ],
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                          decoration: BoxDecoration(
                            color: stock <= 5 ? const Color(0xFFFEE2E2) : const Color(0xFFF1F5F9),
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            'Stock: $stock',
                            style: GoogleFonts.inter(
                              fontSize: 9.5,
                              fontWeight: FontWeight.w700,
                              color: stock <= 5 ? Colors.red : slateMuted,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),

              // Units Sold & Cost Price Payable
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2.5),
                    decoration: BoxDecoration(
                      color: units > 0 ? const Color(0xFFDCFCE7) : const Color(0xFFF1F5F9),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      '$units SOLD',
                      style: GoogleFonts.inter(
                        fontSize: 11,
                        fontWeight: FontWeight.w900,
                        color: units > 0 ? const Color(0xFF15803D) : slateMuted,
                      ),
                    ),
                  ),
                  const SizedBox(height: 3),
                  if (cost <= 0)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEF3C7),
                        borderRadius: BorderRadius.circular(5),
                      ),
                      child: Text(
                        'Not Mentioned',
                        style: GoogleFonts.inter(
                          fontSize: 9.5,
                          fontWeight: FontWeight.w800,
                          color: const Color(0xFFB45309),
                        ),
                      ),
                    )
                  else ...[
                    Text(
                      '₹${total.toStringAsFixed(0)}',
                      style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w900, color: slateDark),
                    ),
                    Text(
                      '@ ₹${cost.toStringAsFixed(0)}/unit',
                      style: GoogleFonts.inter(fontSize: 9.5, color: slateMuted),
                    ),
                  ],
                ],
              ),
            ],
          ),
        );
      },
    );
  }

  // ── Tab 2: Attached Products (Catalog) ──
  Widget _buildProductsTab() {
    final filtered = _products.where((p) {
      if (_searchQuery.isEmpty) return true;
      final name = (p['name'] ?? '').toString().toLowerCase();
      final barcode = (p['barcode'] ?? '').toString().toLowerCase();
      final unit = (p['unit'] ?? '').toString().toLowerCase();
      return name.contains(_searchQuery) || barcode.contains(_searchQuery) || unit.contains(_searchQuery);
    }).toList();

    // Put low stock items at the top so staff sees what needs restock immediately
    filtered.sort((a, b) {
      final sa = (a['stock'] as num?)?.toInt() ?? 0;
      final sb = (b['stock'] as num?)?.toInt() ?? 0;
      final lowA = sa <= 5 ? 0 : 1;
      final lowB = sb <= 5 ? 0 : 1;
      return lowA.compareTo(lowB);
    });

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 8, 14, 6),
          child: Container(
            height: 40,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFFE2E8F0)),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.02),
                  blurRadius: 4,
                  offset: const Offset(0, 1),
                ),
              ],
            ),
            child: TextField(
              controller: _searchController,
              style: GoogleFonts.inter(fontSize: 12.5, color: slateDark, fontWeight: FontWeight.w600),
              decoration: InputDecoration(
                hintText: 'Search catalog by name, weight or barcode...',
                hintStyle: GoogleFonts.inter(fontSize: 12, color: slateMuted),
                prefixIcon: const Icon(Icons.search_rounded, size: 18, color: slateMuted),
                suffixIcon: _searchQuery.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear_rounded, size: 16, color: slateMuted),
                        onPressed: () {
                          _searchController.clear();
                          setState(() => _searchQuery = '');
                        },
                      )
                    : null,
                border: InputBorder.none,
                isDense: true,
                contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              ),
            ),
          ),
        ),
        if (_lowStockItems.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 0, 14, 6),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: const Color(0xFFFEF3C7),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFFFDE68A)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.warning_amber_rounded, size: 16, color: Color(0xFFD97706)),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      '${_lowStockItems.length} low stock items pinned at top',
                      style: GoogleFonts.inter(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: const Color(0xFFB45309),
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  GestureDetector(
                    onTap: () => _openToolSheet('📱 WhatsApp Reorder PO', _buildReorderTab()),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: const Color(0xFFD97706),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        'Reorder PO',
                        style: GoogleFonts.inter(
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        Expanded(
          child: filtered.isEmpty
              ? SingleChildScrollView(
                  physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                  child: Padding(
                    padding: const EdgeInsets.only(top: 80),
                    child: Center(
                      child: Text('No attached products found for this vendor', style: GoogleFonts.inter(color: slateMuted, fontSize: 13)),
                    ),
                  ),
                )
              : ListView.separated(
                  physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                  padding: const EdgeInsets.fromLTRB(14, 4, 14, 80),
      itemCount: filtered.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (context, index) {
        final prod = filtered[index];
        final name = prod['name'] ?? 'Product';
        final barcode = prod['barcode'] ?? '';
        final cost = OrderItemHelper.resolveCostPrice(prod);
        final price = (prod['price'] as num?)?.toDouble() ?? 0.0;
        final mrp = (prod['mrp'] as num?)?.toDouble() ?? price;
        final stock = (prod['stock'] as num?)?.toInt() ?? 0;
        final imgUrl = _resolveImgUrl(prod['imageUrl']);
        final weightVariant = OrderItemHelper.resolveWeightOrVariant(prod, name);

        List<Map<String, dynamic>> cardVariants = [];
        final rawV = prod['variants'];
        if (rawV is List) {
          cardVariants = rawV.whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList();
        } else if (rawV is String && rawV.trim().isNotEmpty) {
          try {
            final dec = jsonDecode(rawV);
            if (dec is List) {
              cardVariants = dec.whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList();
            }
          } catch (_) {}
        }

        final margin = (price > 0 && cost > 0) ? (((price - cost) / price) * 100).round() : null;

        return GestureDetector(
          onTap: () => _showEditPriceBottomSheet(prod),
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: slateBorder),
            ),
            child: Row(
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: const Color(0xFFF8FAFC),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(9),
                    child: imgUrl.isNotEmpty
                        ? CachedNetworkImage(
                            imageUrl: imgUrl,
                            fit: BoxFit.contain,
                            errorWidget: (_, __, ___) => const Icon(Icons.inventory_2_outlined, color: slateMuted, size: 22),
                          )
                        : const Icon(Icons.inventory_2_outlined, color: slateMuted, size: 22),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        name,
                        style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w800, color: slateDark),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 3),
                      Row(
                        children: [
                          if (weightVariant.isNotEmpty) ...[
                            OrderItemHelper.buildWeightBadge(context, weightVariant),
                            const SizedBox(width: 6),
                          ],
                          if (barcode.isNotEmpty)
                            Text('Code: $barcode', style: GoogleFonts.jetBrainsMono(fontSize: 9.5, color: slateMuted)),
                        ],
                      ),
                      if (cardVariants.length > 1) ...[
                        const SizedBox(height: 4),
                        Wrap(
                          spacing: 4,
                          runSpacing: 3,
                          children: cardVariants.map((v) {
                            final vName = (v['name'] ?? '').toString();
                            final vCost = (v['costPrice'] ?? v['cost_price'] ?? v['cp'] ?? v['cost'] as num?)?.toDouble() ?? 0.0;
                            final vSell = (v['price'] as num?)?.toDouble() ?? 0.0;
                            return Container(
                              padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                              decoration: BoxDecoration(
                                color: const Color(0xFFEFF6FF),
                                borderRadius: BorderRadius.circular(5),
                                border: Border.all(color: const Color(0xFFBFDBFE)),
                              ),
                              child: Text(
                                vCost > 0
                                    ? '$vName: ₹${vCost.toStringAsFixed(0)}/₹${vSell.toStringAsFixed(0)}'
                                    : '$vName: Not Mentioned / ₹${vSell.toStringAsFixed(0)}',
                                style: GoogleFonts.inter(
                                  fontSize: 9,
                                  fontWeight: FontWeight.w700,
                                  color: vCost > 0 ? const Color(0xFF1D4ED8) : const Color(0xFFB45309),
                                ),
                              ),
                            );
                          }).toList(),
                        ),
                      ],
                      const SizedBox(height: 4),
                      Wrap(
                        spacing: 8,
                        runSpacing: 3,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          cost > 0
                              ? Text('Cost: ₹${cost.toStringAsFixed(0)}', style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w800, color: Colors.blue.shade700))
                              : Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFFEF3C7),
                                    borderRadius: BorderRadius.circular(4),
                                  ),
                                  child: Text(
                                    'Cost: Not Mentioned',
                                    style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w800, color: const Color(0xFFB45309)),
                                  ),
                                ),
                          Text('Sell: ₹${price.toStringAsFixed(0)}', style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w800, color: slateDark)),
                          if (mrp > price)
                            Text('₹${mrp.toStringAsFixed(0)}', style: GoogleFonts.inter(fontSize: 9.5, color: slateMuted, decoration: TextDecoration.lineThrough)),
                          if (margin != null)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                              decoration: BoxDecoration(
                                color: margin >= 15 ? const Color(0xFFDCFCE7) : const Color(0xFFFEF3C7),
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: Text(
                                '$margin% margin',
                                style: GoogleFonts.inter(
                                  fontSize: 9.5,
                                  fontWeight: FontWeight.w800,
                                  color: margin >= 15 ? const Color(0xFF15803D) : brandOrange,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: stock <= 5 ? const Color(0xFFFEE2E2) : const Color(0xFFDCFCE7),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        '$stock units',
                        style: GoogleFonts.inter(
                          fontSize: 11,
                          fontWeight: FontWeight.w900,
                          color: stock <= 5 ? Colors.red.shade700 : const Color(0xFF15803D),
                        ),
                      ),
                    ),
                    const SizedBox(height: 5),
                    InkWell(
                      onTap: () => _showEditPriceBottomSheet(prod),
                      borderRadius: BorderRadius.circular(6),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEFF6FF),
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: const Color(0xFFBFDBFE)),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.edit_note_rounded, size: 14, color: Colors.blue),
                            const SizedBox(width: 2),
                            Text(
                              '₹ Edit',
                              style: GoogleFonts.inter(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w800,
                                color: Colors.blue.shade800,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    ),
        ),
      ],
    );
  }

  // ── Tab 3: Reorder / Low Stock (WhatsApp PO) ──
  Widget _buildReorderTab() {
    if (_lowStockItems.isEmpty) {
      return SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const SizedBox(height: 40),
              const Icon(Icons.check_circle_outline_rounded, size: 48, color: brandGreen),
              const SizedBox(height: 12),
              Text('All Products Well Stocked!', style: GoogleFonts.inter(fontSize: 15, fontWeight: FontWeight.w800, color: slateDark)),
              const SizedBox(height: 4),
              Text('No low-stock replenishment alerts for this vendor.', style: GoogleFonts.inter(fontSize: 12, color: slateMuted)),
            ],
          ),
        ),
      );
    }

    double totalEstCost = 0.0;
    for (final item in _lowStockItems) {
      final id = item['id']?.toString() ?? '';
      final qty = _poQuantities[id] ?? 10;
      final cost = OrderItemHelper.resolveCostPrice(item);
      totalEstCost += qty * cost;
    }

    return Column(
      children: [
        // Action PO Header
        Container(
          margin: const EdgeInsets.fromLTRB(14, 4, 14, 8),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: const Color(0xFFFEF2F2),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: const Color(0xFFFECACA)),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${_lowStockItems.length} Low Stock Alert Items',
                    style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w800, color: primaryRed),
                  ),
                  Text(
                    'Est. PO Value: ₹${totalEstCost.toStringAsFixed(0)}',
                    style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w700, color: slateDark),
                  ),
                ],
              ),
              ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: brandGreen,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                icon: const Icon(Icons.send_rounded, size: 14, color: Colors.white),
                label: Text('Send WhatsApp PO', style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w800, color: Colors.white)),
                onPressed: _sendWhatsAppPO,
              ),
            ],
          ),
        ),

        // Items list
        Expanded(
          child: ListView.separated(
            physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
            padding: const EdgeInsets.fromLTRB(14, 0, 14, 80),
            itemCount: _lowStockItems.length,
            separatorBuilder: (_, __) => const SizedBox(height: 8),
            itemBuilder: (context, index) {
              final item = _lowStockItems[index];
              final id = item['id']?.toString() ?? '';
              final name = item['name'] ?? 'Product';
              final stock = item['stock'] ?? 0;
              final cost = OrderItemHelper.resolveCostPrice(item);
              final currentQty = _poQuantities[id] ?? 10;
              final weightVariant = OrderItemHelper.resolveWeightOrVariant(item, name);

              return Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: slateBorder),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(name, style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w800, color: slateDark)),
                          const SizedBox(height: 3),
                          Row(
                            children: [
                              if (weightVariant.isNotEmpty) ...[
                                OrderItemHelper.buildWeightBadge(context, weightVariant),
                                const SizedBox(width: 6),
                              ],
                              Text('Stock: $stock left', style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w800, color: Colors.red)),
                              const SizedBox(width: 8),
                              cost > 0
                                  ? Text('@ ₹${cost.toStringAsFixed(0)} cost', style: GoogleFonts.inter(fontSize: 10, color: slateMuted))
                                  : Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFFEF3C7),
                                        borderRadius: BorderRadius.circular(4),
                                      ),
                                      child: Text(
                                        'Not Mentioned',
                                        style: GoogleFonts.inter(fontSize: 9, fontWeight: FontWeight.w800, color: const Color(0xFFB45309)),
                                      ),
                                    ),
                            ],
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    // Quantity adjuster
                    Row(
                      children: [
                        IconButton(
                          icon: const Icon(Icons.remove_circle_outline_rounded, size: 20, color: slateMuted),
                          onPressed: () {
                            if (currentQty > 5) {
                              setState(() => _poQuantities[id] = currentQty - 5);
                            }
                          },
                        ),
                        Container(
                          width: 44,
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF8FAFC),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: slateBorder),
                          ),
                          child: Text(
                            '$currentQty',
                            textAlign: TextAlign.center,
                            style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w900, color: slateDark),
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.add_circle_outline_rounded, size: 20, color: brandGreen),
                          onPressed: () {
                            setState(() => _poQuantities[id] = currentQty + 5);
                          },
                        ),
                      ],
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  // ── Tab 4: Payouts History ──
  Widget _buildPayoutsTab() {
    return Column(
      children: [
        // Action Bar: Record Payout
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 4, 14, 8),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Settlement History', style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w800, color: slateDark)),
              ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: brandGreen,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                icon: const Icon(Icons.add_rounded, size: 16, color: Colors.white),
                label: Text('Record Payout', style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w800, color: Colors.white)),
                onPressed: _openRecordPayoutModal,
              ),
            ],
          ),
        ),

        Expanded(
          child: _payouts.isEmpty
              ? SingleChildScrollView(
                  physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                  child: Padding(
                    padding: const EdgeInsets.only(top: 80),
                    child: Center(
                      child: Text('No payouts recorded yet for this vendor', style: GoogleFonts.inter(color: slateMuted, fontSize: 13)),
                    ),
                  ),
                )
              : ListView.separated(
                  physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                  padding: const EdgeInsets.fromLTRB(14, 0, 14, 80),
                  itemCount: _payouts.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (context, index) {
                    final pay = _payouts[index];
                    final amt = (pay['amount'] as num?)?.toDouble() ?? 0.0;
                    final method = pay['paymentMethod'] ?? 'UPI';
                    final txn = pay['transactionId'] ?? '';
                    final notes = pay['notes'] ?? '';
                    final dateStr = pay['paidAt'] != null
                        ? DateFormat('dd MMM yyyy, hh:mm a').format(DateTime.tryParse(pay['paidAt']) ?? DateTime.now())
                        : 'Settled';

                    return Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: slateBorder),
                      ),
                      child: Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(8),
                            decoration: BoxDecoration(
                              color: const Color(0xFFDCFCE7),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: const Icon(Icons.check_circle_rounded, color: Color(0xFF15803D), size: 20),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '₹${amt.toStringAsFixed(0)}',
                                  style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w900, color: slateDark),
                                ),
                                const SizedBox(height: 2),
                                Text(dateStr, style: GoogleFonts.inter(fontSize: 10.5, color: slateMuted)),
                                if (txn.isNotEmpty)
                                  Text('Ref: $txn', style: GoogleFonts.jetBrainsMono(fontSize: 10, color: slateMuted)),
                                if (notes.isNotEmpty)
                                  Text(notes, style: GoogleFonts.inter(fontSize: 10.5, color: slateDark, fontStyle: FontStyle.italic)),
                              ],
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: const Color(0xFFF1F5F9),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              method.toString().replaceAll('_', ' '),
                              style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w800, color: slateDark),
                            ),
                          ),
                        ],
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  Future<void> _markOrderPacked(Map<String, dynamic> ord) async {
    final orderId = ord['orderId']?.toString() ?? ord['id']?.toString() ?? '';
    if (orderId.isEmpty) return;
    HapticFeedback.mediumImpact();
    setState(() {
      ord['status'] = 'PACKED';
    });
    try {
      await ref.read(dioProvider).patch(
        '/api/orders/$orderId',
        data: {'status': 'PACKED'},
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Order #${ord['readableId'] ?? orderId} marked PACKED!',
              style: GoogleFonts.inter(fontWeight: FontWeight.w700),
            ),
            backgroundColor: brandGreen,
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Failed to mark packed: $e'),
            backgroundColor: primaryRed,
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    }
  }

  // ── Tab 0: Live Orders & Packed (2 Sub-Tabs) ──
  Widget _buildLiveOrdersTab() {
    final liveList = _liveOrders.where((o) {
      final st = (o['status'] ?? 'PENDING').toString().toUpperCase();
      return st != 'PACKED' && st != 'SHIPPED' && st != 'DELIVERED' && st != 'CANCELLED';
    }).toList();
    final packedList = _liveOrders.where((o) {
      final st = (o['status'] ?? 'PENDING').toString().toUpperCase();
      return st == 'PACKED' || st == 'SHIPPED' || st == 'DELIVERED';
    }).toList();

    final sourceList = _liveOrdersSubTab == 'LIVE' ? liveList : packedList;
    final activeOrders = sourceList.where((ord) {
      if (_searchQuery.isEmpty) return true;
      final readableId = (ord['readableId'] ?? ord['orderId'] ?? '').toString().toLowerCase();
      final status = (ord['status'] ?? '').toString().toLowerCase();
      final items = (ord['items'] as List<dynamic>?) ?? [];
      final matchesItem = items.any((it) => (it['name'] ?? '').toString().toLowerCase().contains(_searchQuery));
      return readableId.contains(_searchQuery) || status.contains(_searchQuery) || matchesItem;
    }).toList();

    return Column(
      children: [
        // 2 Sub-Tabs: Live Orders vs Packed
        Container(
          margin: const EdgeInsets.fromLTRB(14, 6, 14, 8),
          padding: const EdgeInsets.all(3),
          decoration: BoxDecoration(
            color: const Color(0xFFE2E8F0),
            borderRadius: BorderRadius.circular(11),
          ),
          child: Row(
            children: [
              Expanded(
                child: GestureDetector(
                  onTap: () => setState(() => _liveOrdersSubTab = 'LIVE'),
                  child: Container(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    decoration: BoxDecoration(
                      color: _liveOrdersSubTab == 'LIVE' ? Colors.white : Colors.transparent,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Center(
                      child: Text(
                        '🔔 Live Orders (${liveList.length})',
                        style: GoogleFonts.inter(
                          fontSize: 12,
                          fontWeight: _liveOrdersSubTab == 'LIVE' ? FontWeight.w800 : FontWeight.w600,
                          color: _liveOrdersSubTab == 'LIVE' ? slateDark : slateMuted,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              Expanded(
                child: GestureDetector(
                  onTap: () => setState(() => _liveOrdersSubTab = 'PACKED'),
                  child: Container(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    decoration: BoxDecoration(
                      color: _liveOrdersSubTab == 'PACKED' ? Colors.white : Colors.transparent,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Center(
                      child: Text(
                        '📦 Packed (${packedList.length})',
                        style: GoogleFonts.inter(
                          fontSize: 12,
                          fontWeight: _liveOrdersSubTab == 'PACKED' ? FontWeight.w800 : FontWeight.w600,
                          color: _liveOrdersSubTab == 'PACKED' ? slateDark : slateMuted,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),

        Expanded(
          child: _isLoadingLiveOrders && _liveOrders.isEmpty
              ? const Center(child: CircularProgressIndicator(color: primaryRed))
              : activeOrders.isEmpty
                  ? SingleChildScrollView(
                      physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const SizedBox(height: 40),
                            Container(
                              padding: const EdgeInsets.all(20),
                              decoration: const BoxDecoration(
                                color: Color(0xFFEFF6FF),
                                shape: BoxShape.circle,
                              ),
                              child: const Icon(Icons.notifications_active_outlined, size: 40, color: Color(0xFF2563EB)),
                            ),
                            const SizedBox(height: 14),
                            Text(
                              'No Active Live Orders Right Now',
                              style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.w800, color: slateDark),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              'When dark store orders contain products attached to this vendor, they will appear here in real-time with instant alerts and pack sizes.',
                              textAlign: TextAlign.center,
                              style: GoogleFonts.inter(fontSize: 12, color: slateMuted, height: 1.4),
                            ),
                          ],
                        ),
                      ),
                    )
                  : RefreshIndicator(
                      color: primaryRed,
                      onRefresh: () async {
                        if (_selectedVendorId != null) {
                          await _fetchLiveOrders(_selectedVendorId!);
                        }
                      },
                      child: ListView.separated(
                        physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
                        padding: const EdgeInsets.fromLTRB(14, 4, 14, 90),
                        itemCount: activeOrders.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 12),
                        itemBuilder: (context, index) {
                          final ord = activeOrders[index];
                          final orderId = ord['orderId']?.toString() ?? '';
                          final readableId = ord['readableId']?.toString() ?? (orderId.length > 6 ? orderId.substring(0, 6) : orderId);
                          final status = (ord['status'] ?? 'PENDING').toString();
                          final isDelivered = ord['isDelivered'] == true || status == 'DELIVERED';
                          final totalVal = (ord['totalVendorValue'] as num?)?.toDouble() ?? 0.0;
                          final items = (ord['items'] as List<dynamic>?) ?? [];

                          Color statusBg;
                          Color statusFg;
                          IconData statusIcon;
                          if (isDelivered) {
                            statusBg = const Color(0xFFDCFCE7);
                            statusFg = const Color(0xFF15803D);
                            statusIcon = Icons.check_circle_rounded;
                          } else if (status == 'CONFIRMED' || status == 'PENDING') {
                            statusBg = const Color(0xFFDBEAFE);
                            statusFg = const Color(0xFF1D4ED8);
                            statusIcon = Icons.timelapse_rounded;
                          } else if (status == 'PACKED') {
                            statusBg = const Color(0xFFFFEDD5);
                            statusFg = const Color(0xFFC2410C);
                            statusIcon = Icons.inventory_rounded;
                          } else {
                            statusBg = const Color(0xFFF3E8FF);
                            statusFg = const Color(0xFF7E22CE);
                            statusIcon = Icons.info_outline_rounded;
                          }

                          return Container(
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(18),
                              border: Border.all(
                                color: isDelivered ? const Color(0xFFE2E8F0) : const Color(0xFFBFDBFE),
                                width: isDelivered ? 1.0 : 1.4,
                              ),
                              boxShadow: [
                                BoxShadow(
                                  color: Colors.black.withValues(alpha: 0.03),
                                  blurRadius: 10,
                                  offset: const Offset(0, 3),
                                ),
                              ],
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                // Order Header Strip
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                  decoration: const BoxDecoration(
                                    color: Color(0xFFF8FAFC),
                                    borderRadius: BorderRadius.vertical(top: Radius.circular(17)),
                                    border: Border(bottom: BorderSide(color: Color(0xFFE2E8F0))),
                                  ),
                                  child: Row(
                                    children: [
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                                        decoration: BoxDecoration(
                                          color: slateDark,
                                          borderRadius: BorderRadius.circular(8),
                                        ),
                                        child: Text(
                                          '#$readableId',
                                          style: GoogleFonts.jetBrainsMono(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w900,
                                            color: Colors.white,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3.5),
                                        decoration: BoxDecoration(
                                          color: const Color(0xFFEFF6FF),
                                          borderRadius: BorderRadius.circular(7),
                                          border: Border.all(color: const Color(0xFFBFDBFE)),
                                        ),
                                        child: Text(
                                          '${items.fold<int>(0, (s, it) => s + ((it['quantity'] as num?)?.toInt() ?? 1))} UNITS • ${items.length} ITEMS',
                                          style: GoogleFonts.inter(
                                            fontSize: 9.5,
                                            fontWeight: FontWeight.w800,
                                            color: const Color(0xFF1D4ED8),
                                          ),
                                        ),
                                      ),
                                      const Spacer(),
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                                        decoration: BoxDecoration(
                                          color: statusBg,
                                          borderRadius: BorderRadius.circular(8),
                                        ),
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Icon(statusIcon, size: 11, color: statusFg),
                                            const SizedBox(width: 4),
                                            Text(
                                              status,
                                              style: GoogleFonts.inter(
                                                fontSize: 10.5,
                                                fontWeight: FontWeight.w900,
                                                color: statusFg,
                                                letterSpacing: 0.2,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),

                                // Items List (Packing Station / View Cart Style)
                                Padding(
                                  padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
                                  child: Column(
                                    children: items.asMap().entries.map((entry) {
                                      final itemIdx = entry.key;
                                      final it = entry.value;
                                      final name = (it['name'] ?? 'Product').toString();
                                      final qty = (it['quantity'] as num?)?.toInt() ?? 1;
                                      final cost = OrderItemHelper.resolveCostPrice(it);
                                      final itemTotal = (it['totalCost'] as num?)?.toDouble() ?? (cost * qty);
                                      final imgUrl = _resolveImgUrl(it['imageUrl']);
                                      final weightVariant = OrderItemHelper.resolveWeightOrVariant(it, name);
                                      final pickKey = '${ord['orderId'] ?? ord['id']}_$itemIdx';
                                      final isPicked = _pickedVendorItems.contains(pickKey);

                                      return GestureDetector(
                                        onTap: () {
                                          HapticFeedback.selectionClick();
                                          setState(() {
                                            if (isPicked) {
                                              _pickedVendorItems.remove(pickKey);
                                            } else {
                                              _pickedVendorItems.add(pickKey);
                                            }
                                          });
                                        },
                                        child: Container(
                                          margin: const EdgeInsets.only(bottom: 8),
                                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
                                          decoration: BoxDecoration(
                                            color: isPicked ? const Color(0xFFF0FDF4) : Colors.white,
                                            borderRadius: BorderRadius.circular(13),
                                            border: Border.all(
                                              color: isPicked
                                                  ? const Color(0xFF86EFAC)
                                                  : (qty > 1 ? const Color(0xFFFED7AA) : const Color(0xFFE2E8F0)),
                                              width: qty > 1 ? 1.3 : 1.0,
                                            ),
                                          ),
                                          child: Row(
                                            crossAxisAlignment: CrossAxisAlignment.center,
                                            children: [
                                              // Pick Checkbox
                                              SizedBox(
                                                width: 22,
                                                height: 22,
                                                child: Checkbox(
                                                  value: isPicked,
                                                  activeColor: brandGreen,
                                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
                                                  materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                                  onChanged: (_) {
                                                    HapticFeedback.selectionClick();
                                                    setState(() {
                                                      if (isPicked) {
                                                        _pickedVendorItems.remove(pickKey);
                                                      } else {
                                                        _pickedVendorItems.add(pickKey);
                                                      }
                                                    });
                                                  },
                                                ),
                                              ),
                                              const SizedBox(width: 8),

                                              // Product Image
                                              ClipRRect(
                                                borderRadius: BorderRadius.circular(9),
                                                child: Container(
                                                  width: 40,
                                                  height: 40,
                                                  decoration: BoxDecoration(
                                                    color: const Color(0xFFF8FAFC),
                                                    borderRadius: BorderRadius.circular(9),
                                                    border: Border.all(color: const Color(0xFFE2E8F0)),
                                                  ),
                                                  child: imgUrl.isNotEmpty
                                                      ? CachedNetworkImage(
                                                          imageUrl: imgUrl,
                                                          fit: BoxFit.contain,
                                                          errorWidget: (_, __, ___) => const Icon(Icons.image_not_supported_rounded, size: 17, color: slateMuted),
                                                        )
                                                      : const Icon(Icons.shopping_bag_outlined, size: 18, color: slateMuted),
                                                ),
                                              ),
                                              const SizedBox(width: 9),

                                              // Prominent Quantity Box (3x QTY / 1x)
                                              Container(
                                                padding: EdgeInsets.symmetric(horizontal: 8, vertical: qty > 1 ? 4 : 5),
                                                decoration: BoxDecoration(
                                                  color: qty > 1 ? const Color(0xFFFFF7ED) : const Color(0xFFF8FAFC),
                                                  borderRadius: BorderRadius.circular(9),
                                                  border: Border.all(
                                                    color: qty > 1 ? const Color(0xFFEA580C) : const Color(0xFFCBD5E1),
                                                    width: 1.2,
                                                  ),
                                                ),
                                                child: Column(
                                                  mainAxisSize: MainAxisSize.min,
                                                  children: [
                                                    Text(
                                                      '${qty}x',
                                                      style: GoogleFonts.inter(
                                                        fontSize: 13,
                                                        fontWeight: FontWeight.w900,
                                                        color: qty > 1 ? const Color(0xFFC2410C) : slateDark,
                                                        height: 1.1,
                                                      ),
                                                    ),
                                                    if (qty > 1)
                                                      Text(
                                                        'QTY',
                                                        style: GoogleFonts.inter(
                                                          fontSize: 8,
                                                          fontWeight: FontWeight.w900,
                                                          color: const Color(0xFFC2410C),
                                                          height: 1.0,
                                                        ),
                                                      ),
                                                  ],
                                                ),
                                              ),
                                              const SizedBox(width: 9),

                                              // Title, PICK X PIECES & Weight Badge
                                              Expanded(
                                                child: Column(
                                                  crossAxisAlignment: CrossAxisAlignment.start,
                                                  children: [
                                                    Text(
                                                      name,
                                                      style: GoogleFonts.inter(
                                                        fontSize: 12.5,
                                                        fontWeight: FontWeight.w800,
                                                        color: slateDark,
                                                        decoration: isPicked ? TextDecoration.lineThrough : null,
                                                      ),
                                                      maxLines: 2,
                                                      overflow: TextOverflow.ellipsis,
                                                    ),
                                                    const SizedBox(height: 4),
                                                    Wrap(
                                                      spacing: 5,
                                                      runSpacing: 3,
                                                      crossAxisAlignment: WrapCrossAlignment.center,
                                                      children: [
                                                        if (qty > 1)
                                                          Container(
                                                            padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
                                                            decoration: BoxDecoration(
                                                              color: const Color(0xFFFFF7ED),
                                                              borderRadius: BorderRadius.circular(5),
                                                              border: Border.all(color: const Color(0xFFFED7AA)),
                                                            ),
                                                            child: Text(
                                                              '⚠ PICK $qty PIECES',
                                                              style: GoogleFonts.inter(
                                                                fontSize: 8.5,
                                                                fontWeight: FontWeight.w900,
                                                                color: const Color(0xFFC2410C),
                                                              ),
                                                            ),
                                                          ),
                                                        if (weightVariant.isNotEmpty)
                                                          OrderItemHelper.buildWeightBadge(context, weightVariant),
                                                      ],
                                                    ),
                                                    if (cost > 0) ...[
                                                      const SizedBox(height: 3),
                                                      Text(
                                                        '₹${cost.toStringAsFixed(0)} each',
                                                        style: GoogleFonts.inter(fontSize: 10, color: slateMuted, fontWeight: FontWeight.w600),
                                                      ),
                                                    ],
                                                  ],
                                                ),
                                              ),
                                              const SizedBox(width: 6),

                                              // Total Cost
                                              cost > 0
                                                  ? Container(
                                                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
                                                      decoration: BoxDecoration(
                                                        color: const Color(0xFFF8FAFC),
                                                        borderRadius: BorderRadius.circular(7),
                                                        border: Border.all(color: const Color(0xFFE2E8F0)),
                                                      ),
                                                      child: Text(
                                                        '₹${itemTotal.toStringAsFixed(0)}',
                                                        style: GoogleFonts.inter(
                                                          fontSize: 12.5,
                                                          fontWeight: FontWeight.w900,
                                                          color: slateDark,
                                                        ),
                                                      ),
                                                    )
                                                  : Text(
                                                      'N/A',
                                                      style: GoogleFonts.inter(
                                                        fontSize: 10.5,
                                                        fontWeight: FontWeight.w800,
                                                        color: const Color(0xFFB45309),
                                                      ),
                                                    ),
                                            ],
                                          ),
                                        ),
                                      );
                                    }).toList(),
                                  ),
                                ),

                                const Divider(height: 1, color: Color(0xFFE2E8F0)),

                                // Footer: Vendor Payout Value and Action Buttons
                                Padding(
                                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                  child: Row(
                                    children: [
                                      Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            'Supplier Payout Value',
                                            style: GoogleFonts.inter(fontSize: 10.5, color: slateMuted, fontWeight: FontWeight.w600),
                                          ),
                                          Text(
                                            '₹${totalVal.toStringAsFixed(0)}',
                                            style: GoogleFonts.inter(
                                              fontSize: 17,
                                              fontWeight: FontWeight.w900,
                                              color: const Color(0xFF15803D),
                                            ),
                                          ),
                                        ],
                                      ),
                                      const Spacer(),
                                      if ((ord['status'] ?? '').toString().toUpperCase() != 'PACKED' &&
                                          (ord['status'] ?? '').toString().toUpperCase() != 'SHIPPED' &&
                                          (ord['status'] ?? '').toString().toUpperCase() != 'DELIVERED')
                                        Bounceable(
                                          onTap: () => _markOrderPacked(ord),
                                          child: Container(
                                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                                            decoration: BoxDecoration(
                                              color: slateDark,
                                              borderRadius: BorderRadius.circular(10),
                                            ),
                                            child: Row(
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                const Icon(Icons.check_circle_outline_rounded, size: 15, color: Colors.white),
                                                const SizedBox(width: 6),
                                                Text(
                                                  'Mark Packed',
                                                  style: GoogleFonts.inter(
                                                    fontSize: 12,
                                                    fontWeight: FontWeight.w800,
                                                    color: Colors.white,
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
                    ),
        ),
      ],
    );
  }
}

class _VendorTabBarHeaderDelegate extends SliverPersistentHeaderDelegate {
  final TabBar tabBar;

  _VendorTabBarHeaderDelegate({required this.tabBar});

  @override
  double get minExtent => tabBar.preferredSize.height;

  @override
  double get maxExtent => tabBar.preferredSize.height;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) {
    return Container(
      color: Colors.white,
      child: tabBar,
    );
  }

  @override
  bool shouldRebuild(_VendorTabBarHeaderDelegate oldDelegate) {
    return tabBar != oldDelegate.tabBar;
  }
}
