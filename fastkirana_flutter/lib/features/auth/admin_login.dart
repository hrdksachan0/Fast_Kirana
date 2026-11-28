import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:convert';
import '../../core/theme/design_system.dart';
import '../../core/routes/page_transitions.dart';
import '../../core/config/app_config.dart';
import '../../core/network/api_client.dart';
import '../../core/services/secure_storage_service.dart';
import '../../data/models/user.dart';
import '../../providers/auth_provider.dart';
import '../admin/admin_dashboard.dart';

class AdminLoginScreen extends ConsumerStatefulWidget {
  const AdminLoginScreen({super.key});

  @override
  ConsumerState<AdminLoginScreen> createState() => _AdminLoginScreenState();
}

class _AdminLoginScreenState extends ConsumerState<AdminLoginScreen> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _otpController = TextEditingController();
  bool _obscurePassword = true;
  bool _isLoading = false;
  bool _requires2fa = false;
  String? _twoFaHint;
  String? _errorMessage;

  static const Color primaryRed = AppDesignSystem.primary;

  Future<void> _handleAdminLogin() async {
    final input = _emailController.text.trim();
    final password = _passwordController.text;

    if (input.isEmpty || password.isEmpty) {
      setState(() => _errorMessage = 'Please enter admin email/phone and password');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final dio = ref.read(dioProvider);
      final email = input.trim();
      final payload = <String, dynamic>{
        'email': email,
        'password': password,
      };
      if (_requires2fa) {
        final otp = _otpController.text.trim();
        if (otp.length != 6) {
          setState(() {
            _isLoading = false;
            _errorMessage = 'Please enter the 6-digit 2FA verification code';
          });
          return;
        }
        payload['twoFactorOtp'] = otp;
      }

      final response = await dio.post('/api/auth/login', data: payload);

      final data = response.data;
      if (response.statusCode == 202 || (data is Map && data['requires2FA'] == true)) {
        setState(() {
          _isLoading = false;
          _requires2fa = true;
          _twoFaHint = (data is Map ? data['channelLabel']?.toString() : null) ?? 'your registered WhatsApp';
          _errorMessage = null;
        });
        return;
      }

      final userData = data['user'] is Map<String, dynamic> ? data['user'] as Map<String, dynamic> : (data is Map<String, dynamic> ? data : <String, dynamic>{});
      final role = (userData['role'] ?? data['role'] ?? '').toString().toUpperCase();
      if (role != 'ADMIN') {
        setState(() {
          _isLoading = false;
          _errorMessage = 'Access denied: Admin role required.';
        });
        return;
      }

      final adminUser = User.fromJson(userData);
      final token = data['token']?.toString() ?? '';

      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('user_data', jsonEncode(adminUser.toJson()));
      await prefs.setString('user_role', 'ADMIN');

      await SecureStorage.write('user_data', jsonEncode(adminUser.toJson()));
      await SecureStorage.write('auth_token', token);
      await SecureStorage.write('user_role', 'ADMIN');

      if (!mounted) return;
      ref.read(authProvider.notifier).setUser(adminUser);
      await ref.read(staffCustomerModeProvider.notifier).setCustomerMode(false);

      HapticFeedback.heavyImpact();
      if (!mounted) return;
      setState(() => _isLoading = false);

      Navigator.of(context).pushAndRemoveUntil(
        FadeSlideRoute(page: const AdminDashboard()),
        (route) => false,
      );
    } catch (e) {
      // Admin login requires online authentication. No offline fallback.
      HapticFeedback.vibrate();
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMessage = 'Invalid admin credentials or network unavailable.';
      });
    }
  }

  void _navigateBackToStore() {
    HapticFeedback.lightImpact();
    Navigator.of(context).pushNamedAndRemoveUntil('/home', (route) => false);
  }

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    _otpController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _navigateBackToStore();
      },
      child: Scaffold(
        backgroundColor: AppDesignSystem.gray50,
        appBar: AppBar(
          backgroundColor: Colors.transparent,
          elevation: 0,
          leading: IconButton(
            icon: const Icon(Icons.arrow_back_rounded, color: AppDesignSystem.gray900),
            onPressed: _navigateBackToStore,
          ),
        ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Container(
              padding: const EdgeInsets.all(28),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(24),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.06),
                    blurRadius: 24,
                    offset: const Offset(0, 8),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // 1. Official Brand Logo
                  Center(
                    child: Container(
                      width: 72,
                      height: 72,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [AppDesignSystem.red500, primaryRed],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(20),
                        boxShadow: [
                          BoxShadow(
                            color: primaryRed.withValues(alpha: 0.3),
                            blurRadius: 16,
                            offset: const Offset(0, 6),
                          ),
                        ],
                      ),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(20),
                        child: Image.asset(
                          AppConfig.appIconAsset,
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) => const Icon(
                            Icons.admin_panel_settings_rounded,
                            size: 36,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 20),

                  // 2. Title
                  Text(
                    'Admin Portal',
                    textAlign: TextAlign.center,
                    style: GoogleFonts.inter(
                      fontSize: Responsive.scaledFontSize(context, 22),
                      fontWeight: FontWeight.w900,
                      color: AppDesignSystem.gray900,
                      letterSpacing: -0.4,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'FastMinute Management & Store Operations',
                    textAlign: TextAlign.center,
                    style: GoogleFonts.inter(
                      fontSize: Responsive.scaledFontSize(context, 12),
                      fontWeight: FontWeight.w500,
                      color: AppDesignSystem.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 28),

                  if (_errorMessage != null) ...[
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: AppDesignSystem.statusCancelled,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: AppDesignSystem.red200),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.error_outline_rounded, color: primaryRed, size: 18),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              _errorMessage!,
                              style: GoogleFonts.inter(
                                fontSize: Responsive.scaledFontSize(context, 11.5),
                                fontWeight: FontWeight.w600,
                                color: AppDesignSystem.statusCancelledText,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                  ],

                  // 3. Email / Phone Input
                  Text(
                    'Admin Email or Phone',
                    style: GoogleFonts.inter(
                      fontSize: Responsive.scaledFontSize(context, 12),
                      fontWeight: FontWeight.w700,
                      color: AppDesignSystem.gray700,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Container(
                    height: 48,
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    decoration: BoxDecoration(
                      color: AppDesignSystem.gray50,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppDesignSystem.border),
                    ),
                    child: TextField(
                      controller: _emailController,
                      keyboardType: TextInputType.emailAddress,
                      style: GoogleFonts.inter(fontSize: Responsive.scaledFontSize(context, 13.5), fontWeight: FontWeight.w600),
                      decoration: const InputDecoration(
                        icon: Icon(Icons.person_outline_rounded, size: 18, color: AppDesignSystem.textTertiary),
                        border: InputBorder.none,
                        hintText: 'Enter admin email or username',
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),

                  // 4. Password Input
                  Text(
                    'Password',
                    style: GoogleFonts.inter(
                      fontSize: Responsive.scaledFontSize(context, 12),
                      fontWeight: FontWeight.w700,
                      color: AppDesignSystem.gray700,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Container(
                    height: 48,
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    decoration: BoxDecoration(
                      color: AppDesignSystem.gray50,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppDesignSystem.border),
                    ),
                    child: TextField(
                      controller: _passwordController,
                      obscureText: _obscurePassword,
                      style: GoogleFonts.inter(fontSize: Responsive.scaledFontSize(context, 13.5), fontWeight: FontWeight.w600),
                      decoration: InputDecoration(
                        icon: const Icon(Icons.lock_outline_rounded, size: 18, color: AppDesignSystem.textTertiary),
                        border: InputBorder.none,
                        hintText: 'Enter admin password',
                        suffixIcon: IconButton(
                          icon: Icon(
                            _obscurePassword ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                            size: 18,
                            color: AppDesignSystem.textTertiary,
                          ),
                          onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),

                  if (_requires2fa) ...[
                    Container(
                      padding: const EdgeInsets.all(12),
                      margin: const EdgeInsets.only(bottom: 12),
                      decoration: BoxDecoration(
                        color: Colors.amber.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: Colors.amber.withValues(alpha: 0.4)),
                      ),
                      child: Text(
                        '2FA Security: Enter the 6-digit code sent to ${_twoFaHint ?? 'WhatsApp'}.',
                        style: GoogleFonts.inter(
                          fontSize: Responsive.scaledFontSize(context, 12),
                          fontWeight: FontWeight.w600,
                          color: AppDesignSystem.gray900,
                        ),
                      ),
                    ),
                    Text(
                      '6-Digit 2FA Code',
                      style: GoogleFonts.inter(
                        fontSize: Responsive.scaledFontSize(context, 12),
                        fontWeight: FontWeight.w700,
                        color: AppDesignSystem.gray700,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Container(
                      height: 48,
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      decoration: BoxDecoration(
                        color: AppDesignSystem.gray50,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: AppDesignSystem.border),
                      ),
                      child: TextField(
                        controller: _otpController,
                        keyboardType: TextInputType.number,
                        maxLength: 6,
                        style: GoogleFonts.inter(fontSize: Responsive.scaledFontSize(context, 15), fontWeight: FontWeight.w700, letterSpacing: 4),
                        decoration: const InputDecoration(
                          counterText: '',
                          icon: Icon(Icons.security_rounded, size: 18, color: AppDesignSystem.textTertiary),
                          border: InputBorder.none,
                          hintText: 'Enter 6-digit 2FA OTP',
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                  ],

                  const SizedBox(height: 8),

                  // 5. Login Button
                  GestureDetector(
                    onTap: _isLoading ? null : _handleAdminLogin,
                    child: Container(
                      height: 48,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [primaryRed, AppDesignSystem.primaryDark],
                          begin: Alignment.centerLeft,
                          end: Alignment.centerRight,
                        ),
                        borderRadius: BorderRadius.circular(12),
                        boxShadow: [
                          BoxShadow(
                            color: primaryRed.withValues(alpha: 0.3),
                            blurRadius: 10,
                            offset: const Offset(0, 4),
                          ),
                        ],
                      ),
                      child: Center(
                        child: _isLoading
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : Text(
                                'Login to Admin Dashboard',
                                style: GoogleFonts.inter(
                                  fontSize: Responsive.scaledFontSize(context, 13.5),
                                  fontWeight: FontWeight.w800,
                                  color: Colors.white,
                                ),
                              ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
    );
  }
}