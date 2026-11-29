import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/network/api_client.dart';
import '../../../core/services/secure_storage_service.dart';
import '../../../data/repositories/auth_repository.dart';
import '../../../providers/auth_provider.dart';

Future<bool> showSessionVerifySheet(
  BuildContext context, {
  required String initialPhone,
  required double grandTotal,
}) async {
  final result = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _SessionVerifySheet(
      initialPhone: initialPhone,
      grandTotal: grandTotal,
    ),
  );
  return result == true;
}

class _SessionVerifySheet extends ConsumerStatefulWidget {
  final String initialPhone;
  final double grandTotal;

  const _SessionVerifySheet({
    required this.initialPhone,
    required this.grandTotal,
  });

  @override
  ConsumerState<_SessionVerifySheet> createState() => _SessionVerifySheetState();
}

class _SessionVerifySheetState extends ConsumerState<_SessionVerifySheet> {
  late final TextEditingController _phoneController;
  final _otpController = TextEditingController();
  bool _isOtpSent = false;
  bool _isLoading = false;
  String? _errorMsg;

  @override
  void initState() {
    super.initState();
    final digits = widget.initialPhone.replaceAll(RegExp(r'\D'), '');
    final last10 = digits.length > 10 ? digits.substring(digits.length - 10) : digits;
    _phoneController = TextEditingController(text: last10);
    if (last10.isEmpty) {
      SharedPreferences.getInstance().then((prefs) {
        final saved = (prefs.getString('user_phone') ?? '').replaceAll(RegExp(r'\D'), '');
        final s10 = saved.length > 10 ? saved.substring(saved.length - 10) : saved;
        if (s10.length == 10 && mounted && _phoneController.text.isEmpty) {
          _phoneController.text = s10;
        }
      });
    }
  }

  @override
  void dispose() {
    _phoneController.dispose();
    _otpController.dispose();
    super.dispose();
  }

  Future<void> _sendOtp() async {
    final digits = _phoneController.text.replaceAll(RegExp(r'\D'), '');
    if (digits.length != 10) {
      setState(() => _errorMsg = 'Please enter a valid 10-digit mobile number');
      return;
    }
    setState(() {
      _isLoading = true;
      _errorMsg = null;
    });
    try {
      final authRepo = AuthRepository(ref.read(dioProvider));
      await authRepo.sendOtp(digits);
      if (!mounted) return;
      setState(() {
        _isOtpSent = true;
        _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMsg = 'Could not send OTP. Please try again.';
      });
    }
  }

  Future<void> _verifyOtp([String? overrideOtp]) async {
    final digits = _phoneController.text.replaceAll(RegExp(r'\D'), '');
    final otp = (overrideOtp ?? _otpController.text).trim();
    if (otp.length != 6) {
      setState(() => _errorMsg = 'Please enter the 6-digit OTP');
      return;
    }
    setState(() {
      _isLoading = true;
      _errorMsg = null;
    });
    try {
      final authRepo = AuthRepository(ref.read(dioProvider));
      final authRes = await authRepo.verifyOtp(digits, otp);
      if (authRes.token != null && authRes.token!.isNotEmpty) {
        await SecureStorage.saveAuthToken(authRes.token!);
        await SecureStorage.write('auth_token', authRes.token!);
      }
      if (authRes.user != null) {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('user_data', jsonEncode(authRes.user!.toJson()));
        await SecureStorage.write('user_data', jsonEncode(authRes.user!.toJson()));
        ref.read(authProvider.notifier).setUser(authRes.user!);
      }
      HapticFeedback.mediumImpact();
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMsg = 'Invalid or expired OTP. Please try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    final totalStr = widget.grandTotal.toStringAsFixed(0);

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: Container(
        decoration: const BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
        padding: EdgeInsets.fromLTRB(
          16,
          10,
          16,
          16 + MediaQuery.of(context).padding.bottom,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: const Color(0xFFCBD5E1),
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
            ),
            const SizedBox(height: 14),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: const Color(0xFF16A34A).withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: const Icon(Icons.verified_user_rounded, color: Color(0xFF16A34A), size: 22),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Quick Verification to Place Order',
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 15.5,
                          fontWeight: FontWeight.w800,
                          color: const Color(0xFF0F172A),
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        'Your session timed out for security. Verify your mobile number to continue your ₹$totalStr order.',
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 12,
                          fontWeight: FontWeight.w500,
                          color: const Color(0xFF64748B),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            if (!_isOtpSent) ...[
              TextField(
                controller: _phoneController,
                keyboardType: TextInputType.phone,
                maxLength: 10,
                style: GoogleFonts.plusJakartaSans(fontSize: 15, fontWeight: FontWeight.w700),
                decoration: InputDecoration(
                  counterText: '',
                  prefixText: '+91 ',
                  prefixStyle: GoogleFonts.plusJakartaSans(fontSize: 15, fontWeight: FontWeight.w800, color: const Color(0xFF64748B)),
                  hintText: '10-digit mobile number',
                  filled: true,
                  fillColor: const Color(0xFFF8FAFC),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
                ),
              ),
            ] else ...[
              TextField(
                controller: _otpController,
                keyboardType: TextInputType.number,
                maxLength: 6,
                autofocus: true,
                textAlign: TextAlign.center,
                style: GoogleFonts.plusJakartaSans(fontSize: 20, fontWeight: FontWeight.w800, letterSpacing: 8),
                decoration: InputDecoration(
                  counterText: '',
                  hintText: '• • • • • •',
                  filled: true,
                  fillColor: const Color(0xFFF8FAFC),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
                ),
                onChanged: (v) {
                  if (v.trim().length == 6 && !_isLoading) {
                    _verifyOtp(v.trim());
                  }
                },
              ),
            ],
            if (_errorMsg != null) ...[
              const SizedBox(height: 8),
              Text(
                _errorMsg!,
                style: GoogleFonts.plusJakartaSans(fontSize: 11.5, fontWeight: FontWeight.w600, color: const Color(0xFFDC2626)),
              ),
            ],
            const SizedBox(height: 14),
            SizedBox(
              height: 48,
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF16A34A),
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
                onPressed: _isLoading ? null : (_isOtpSent ? _verifyOtp : _sendOtp),
                child: _isLoading
                    ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                    : Text(
                        _isOtpSent ? 'Verify & Place ₹$totalStr Order' : 'Send WhatsApp OTP & Continue →',
                        style: GoogleFonts.plusJakartaSans(fontSize: 13.5, fontWeight: FontWeight.w800),
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
