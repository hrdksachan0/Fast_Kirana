import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/network/api_client.dart';
import '../../core/services/admin_authorization.dart';
import '../../core/services/supabase_service.dart';
import '../../core/theme/design_system.dart';
import '../../providers/auth_provider.dart';
import '../../providers/store_hub_provider.dart';
import '../../providers/store_settings_provider.dart';
import '../../widgets/app_confirmation_dialog.dart';
import '../../widgets/store_serviceability_sheet.dart';

class AdminSettingsScreen extends ConsumerStatefulWidget {
  const AdminSettingsScreen({super.key});

  @override
  ConsumerState<AdminSettingsScreen> createState() => _AdminSettingsScreenState();
}

class _AdminSettingsScreenState extends ConsumerState<AdminSettingsScreen> {
  bool _isSaving = false;
  bool? _localGroceryOpen;
  bool? _localCodEnabled;
  bool? _localAutoAssign;
  String? _localOpenTime;
  String? _localCloseTime;

  Future<void> _updateSetting(String key, String value) async {
    HapticFeedback.selectionClick();
    setState(() => _isSaving = true);
    final currentHub = ref.read(currentStoreHubProvider);
    final sb = SupabaseService.client;

    try {
      if (sb != null) {
        await sb.from('store_settings').upsert({
          'key': 'store:${currentHub.id}:$key',
          'value': value,
          'updated_at': DateTime.now().toIso8601String(),
        });
        if (currentHub.id == 'hub-209206') {
          await sb.from('store_settings').upsert({
            'key': key,
            'value': value,
            'updated_at': DateTime.now().toIso8601String(),
          });
        }
      }
      await ref.read(dioProvider).patch(
        '/api/admin/settings',
        data: {
          'storeId': currentHub.id,
          key: value,
        },
        options: AdminAuthorization.withStaffAuth(Options()),
      );
      ref.invalidate(storeSettingsProvider);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Failed to update setting: $e'),
            backgroundColor: AppDesignSystem.danger,
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  Future<void> _pickTime({required bool isOpenTime, required String current}) async {
    final parts = current.split(':');
    final initial = TimeOfDay(
      hour: int.tryParse(parts.isNotEmpty ? parts[0] : '8') ?? 8,
      minute: int.tryParse(parts.length > 1 ? parts[1] : '0') ?? 0,
    );
    final picked = await showTimePicker(context: context, initialTime: initial);
    if (picked == null) return;
    final formatted =
        '${picked.hour.toString().padLeft(2, '0')}:${picked.minute.toString().padLeft(2, '0')}';
    setState(() {
      if (isOpenTime) {
        _localOpenTime = formatted;
      } else {
        _localCloseTime = formatted;
      }
    });
    await _updateSetting(isOpenTime ? 'open_time' : 'close_time', formatted);
  }

  Future<void> _openWebAdmin() async {
    final uri = Uri.parse('https://fastminute.in/admin/settings');
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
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

  @override
  Widget build(BuildContext context) {
    final currentHub = ref.watch(currentStoreHubProvider);
    final settingsAsync = ref.watch(storeSettingsProvider);
    final settings = settingsAsync.valueOrNull;
    final raw = settings?.raw ?? const <String, dynamic>{};

    final groceryOpen = _localGroceryOpen ?? (settings?.groceryMartOpen ?? true);
    final codEnabled = _localCodEnabled ?? (raw['cod_enabled']?.toString() != 'false');
    final autoAssign = _localAutoAssign ?? (raw['auto_assign_orders']?.toString() == 'true');
    final openTime = _localOpenTime ?? (raw['open_time']?.toString() ?? '07:00');
    final closeTime = _localCloseTime ?? (raw['close_time']?.toString() ?? '23:00');

    return Scaffold(
      backgroundColor: AppDesignSystem.background,
      appBar: AppBar(
        backgroundColor: AppDesignSystem.background,
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Store Settings',
              style: GoogleFonts.inter(
                fontSize: Responsive.scaledFontSize(context, 18),
                fontWeight: FontWeight.w800,
                color: AppDesignSystem.textPrimary,
              ),
            ),
            Text(
              '${currentHub.name} (${currentHub.city})',
              style: GoogleFonts.inter(
                fontSize: Responsive.scaledFontSize(context, 11),
                fontWeight: FontWeight.w600,
                color: AppDesignSystem.textSecondary,
              ),
            ),
          ],
        ),
        actions: [
          if (_isSaving)
            const Padding(
              padding: EdgeInsets.only(right: 16),
              child: Center(
                child: SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
            ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _sectionLabel(context, 'STORE SERVICEABILITY'),
            const SizedBox(height: 10),
            Container(
              decoration: BoxDecoration(
                color: AppDesignSystem.surface,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppDesignSystem.borderLight),
                boxShadow: AppDesignSystem.shadowSm,
              ),
              child: Column(
                children: [
                  _switchTile(
                    context,
                    'Grocery Mart Open',
                    groceryOpen ? 'Accepting customer orders live' : 'Store is currently closed',
                    groceryOpen,
                    (v) {
                      setState(() => _localGroceryOpen = v);
                      _updateSetting('grocery_mart_open', v.toString());
                    },
                  ),
                  _divider(),
                  ListTile(
                    leading: Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEF3C7),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Icon(Icons.pause_circle_outline_rounded, color: Color(0xFFD97706)),
                    ),
                    title: Text(
                      'Timed Pause / Close Today',
                      style: GoogleFonts.inter(
                        fontSize: Responsive.scaledFontSize(context, 14),
                        fontWeight: FontWeight.w700,
                        color: AppDesignSystem.textPrimary,
                      ),
                    ),
                    subtitle: Text(
                      'Pause for 15m, 30m, 1hr or close with reason',
                      style: GoogleFonts.inter(
                        fontSize: Responsive.scaledFontSize(context, 12),
                        color: AppDesignSystem.textSecondary,
                      ),
                    ),
                    trailing: const Icon(Icons.chevron_right_rounded, color: AppDesignSystem.slate400),
                    onTap: () {
                      StoreServiceabilitySheet.show(
                        context,
                        targetType: 'HUB',
                        targetId: currentHub.id,
                        storeName: 'FastMinute Mart (${currentHub.city})',
                        currentIsOpen: groceryOpen,
                        dio: ref.read(dioProvider),
                        onStatusChanged: (isOpen, _) {
                          setState(() => _localGroceryOpen = isOpen);
                          ref.invalidate(storeSettingsProvider);
                        },
                      );
                    },
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),
            _sectionLabel(context, 'OPERATIONS & PAYMENTS'),
            const SizedBox(height: 10),
            Container(
              decoration: BoxDecoration(
                color: AppDesignSystem.surface,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppDesignSystem.borderLight),
                boxShadow: AppDesignSystem.shadowSm,
              ),
              child: Column(
                children: [
                  _switchTile(
                    context,
                    'Cash on Delivery (COD)',
                    'Allow customers to pay cash on delivery',
                    codEnabled,
                    (v) {
                      setState(() => _localCodEnabled = v);
                      _updateSetting('cod_enabled', v.toString());
                    },
                  ),
                  _divider(),
                  _switchTile(
                    context,
                    'Auto-assign orders',
                    'Assign orders to nearest available rider',
                    autoAssign,
                    (v) {
                      setState(() => _localAutoAssign = v);
                      _updateSetting('auto_assign_orders', v.toString());
                    },
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),
            _sectionLabel(context, 'OPERATING HOURS'),
            const SizedBox(height: 10),
            Container(
              decoration: BoxDecoration(
                color: AppDesignSystem.surface,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppDesignSystem.borderLight),
                boxShadow: AppDesignSystem.shadowSm,
              ),
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.wb_sunny_outlined, color: Color(0xFF0284C7)),
                    title: Text('Opening Time', style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w700)),
                    trailing: Text(openTime, style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w800, color: AppDesignSystem.primary)),
                    onTap: () => _pickTime(isOpenTime: true, current: openTime),
                  ),
                  _divider(),
                  ListTile(
                    leading: const Icon(Icons.nightlight_round_outlined, color: Color(0xFF6366F1)),
                    title: Text('Closing Time', style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w700)),
                    trailing: Text(closeTime, style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w800, color: AppDesignSystem.primary)),
                    onTap: () => _pickTime(isOpenTime: false, current: closeTime),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),
            InkWell(
              onTap: _openWebAdmin,
              borderRadius: BorderRadius.circular(14),
              child: Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFFEFF6FF),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: const Color(0xFFBFDBFE)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.open_in_new_rounded, color: Color(0xFF2563EB)),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Advanced Store Config',
                            style: GoogleFonts.inter(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                              color: const Color(0xFF1E40AF),
                            ),
                          ),
                          Text(
                            'Delivery radius, surge, fees & tax on Web Admin',
                            style: GoogleFonts.inter(
                              fontSize: 11,
                              color: AppDesignSystem.slate600,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Icon(Icons.arrow_forward_rounded, color: Color(0xFF3B82F6), size: 18),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 24),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                color: AppDesignSystem.danger.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppDesignSystem.danger.withValues(alpha: 0.15)),
              ),
              child: TextButton.icon(
                onPressed: _handleLogout,
                icon: const Icon(Icons.logout_rounded, color: AppDesignSystem.danger),
                label: Text(
                  'Logout Admin',
                  style: GoogleFonts.inter(
                    fontSize: Responsive.scaledFontSize(context, 15),
                    fontWeight: FontWeight.w700,
                    color: AppDesignSystem.danger,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _sectionLabel(BuildContext context, String text) {
    return Text(
      text,
      style: GoogleFonts.inter(
        fontSize: Responsive.scaledFontSize(context, 11.5),
        fontWeight: FontWeight.w800,
        color: AppDesignSystem.textSecondary,
        letterSpacing: 0.5,
      ),
    );
  }

  Widget _switchTile(BuildContext context, String title, String subtitle, bool value, Function(bool) onChanged) {
    return SwitchListTile(
      value: value,
      onChanged: (v) => onChanged(v),
      activeThumbColor: AppDesignSystem.primary,
      title: Text(
        title,
        style: GoogleFonts.inter(
          fontSize: Responsive.scaledFontSize(context, 14),
          fontWeight: FontWeight.w700,
          color: AppDesignSystem.textPrimary,
        ),
      ),
      subtitle: Text(
        subtitle,
        style: GoogleFonts.inter(
          fontSize: Responsive.scaledFontSize(context, 12),
          color: AppDesignSystem.textSecondary,
        ),
      ),
    );
  }

  Widget _divider() {
    return const Divider(height: 1, indent: 16, endIndent: 16, color: AppDesignSystem.divider);
  }
}
