import 'package:flutter/material.dart';

abstract final class IventoColors {
  static const bg = Color(0xFFF0F0F0);
  static const surface = Color(0xFFFFFFFF);
  static const ink = Color(0xFF1D1D1D);
  static const muted = Color(0xFF5F6368);
  static const green = Color(0xFF34A555);
  static const green2 = Color(0xFF5CDC6F);
  static const green3 = Color(0xFFCCF6C6);
  static const blue = Color(0xFF4186FB);
  static const cyan = Color(0xFF57CBFE);
  static const sky = Color(0xFFC1ECF5);
  static const red = Color(0xFFEA4335);
  static const pink = Color(0xFFF4D4D5);
  static const yellow = Color(0xFFFFD427);
}

const iventoLine = 1.5;

const iventoMono = TextStyle(
  fontFamily: 'JetBrainsMono',
  fontSize: 13,
  fontWeight: FontWeight.w400,
  height: 1.3,
  letterSpacing: 0.4,
  color: IventoColors.ink,
);

TextTheme _textTheme(TextTheme base) {
  return base
      .apply(
        fontFamily: 'Figtree',
        bodyColor: IventoColors.ink,
        displayColor: IventoColors.ink,
      )
      .copyWith(
        displaySmall: const TextStyle(
          fontFamily: 'Figtree',
          fontSize: 40,
          fontWeight: FontWeight.w700,
          height: 1.05,
          letterSpacing: -1.4,
          color: IventoColors.ink,
        ),
        headlineMedium: const TextStyle(
          fontFamily: 'Figtree',
          fontSize: 28,
          fontWeight: FontWeight.w700,
          height: 1.15,
          letterSpacing: -0.6,
          color: IventoColors.ink,
        ),
        titleLarge: const TextStyle(
          fontFamily: 'Figtree',
          fontSize: 20,
          fontWeight: FontWeight.w600,
          height: 1.25,
          color: IventoColors.ink,
        ),
        bodyLarge: const TextStyle(
          fontFamily: 'Figtree',
          fontSize: 16,
          fontWeight: FontWeight.w400,
          height: 1.55,
          color: IventoColors.ink,
        ),
        bodyMedium: const TextStyle(
          fontFamily: 'Figtree',
          fontSize: 15,
          fontWeight: FontWeight.w400,
          height: 1.5,
          color: IventoColors.muted,
        ),
        bodySmall: const TextStyle(
          fontFamily: 'JetBrainsMono',
          fontSize: 12,
          fontWeight: FontWeight.w400,
          height: 1.35,
          color: IventoColors.muted,
        ),
        labelLarge: const TextStyle(
          fontFamily: 'Figtree',
          fontSize: 15,
          fontWeight: FontWeight.w600,
          height: 1.2,
        ),
      );
}

ThemeData iventoTheme() {
  const scheme = ColorScheme(
    brightness: Brightness.light,
    primary: IventoColors.ink,
    onPrimary: IventoColors.surface,
    secondary: IventoColors.green,
    onSecondary: IventoColors.ink,
    error: IventoColors.red,
    onError: IventoColors.surface,
    surface: IventoColors.surface,
    onSurface: IventoColors.ink,
    outline: IventoColors.ink,
  );
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: IventoColors.bg,
    fontFamily: 'Figtree',
  );
  final border = OutlineInputBorder(
    borderRadius: BorderRadius.circular(12),
    borderSide: const BorderSide(color: IventoColors.ink, width: iventoLine),
  );
  return base.copyWith(
    textTheme: _textTheme(base.textTheme),
    appBarTheme: const AppBarTheme(
      backgroundColor: IventoColors.bg,
      foregroundColor: IventoColors.ink,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      shape: Border(
        bottom: BorderSide(color: IventoColors.ink, width: iventoLine),
      ),
      titleTextStyle: TextStyle(
        fontFamily: 'Figtree',
        fontSize: 20,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.4,
        color: IventoColors.ink,
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: IventoColors.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      labelStyle: const TextStyle(
        color: IventoColors.muted,
        fontSize: 14,
        fontWeight: FontWeight.w600,
      ),
      floatingLabelStyle: const TextStyle(
        color: IventoColors.ink,
        fontSize: 14,
        fontWeight: FontWeight.w600,
      ),
      hintStyle: const TextStyle(color: IventoColors.muted),
      border: border,
      enabledBorder: border,
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: IventoColors.blue, width: 3),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: IventoColors.red, width: iventoLine),
      ),
      focusedErrorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: IventoColors.red, width: 3),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: IventoColors.ink,
        foregroundColor: IventoColors.surface,
        minimumSize: const Size(44, 44),
        padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 14),
        shape: const StadiumBorder(),
        elevation: 0,
        textStyle: const TextStyle(
          fontFamily: 'Figtree',
          fontSize: 15,
          fontWeight: FontWeight.w600,
          height: 1.2,
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: IventoColors.ink,
        backgroundColor: Colors.transparent,
        minimumSize: const Size(44, 44),
        padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 14),
        side: const BorderSide(color: IventoColors.ink, width: iventoLine),
        shape: const StadiumBorder(),
        textStyle: const TextStyle(
          fontFamily: 'Figtree',
          fontSize: 15,
          fontWeight: FontWeight.w600,
          height: 1.2,
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: IventoColors.ink,
        textStyle: const TextStyle(
          fontFamily: 'Figtree',
          fontSize: 15,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
    dividerTheme: const DividerThemeData(
      color: IventoColors.ink,
      thickness: iventoLine,
      space: iventoLine,
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(
      color: IventoColors.ink,
    ),
  );
}

class IventoTag extends StatelessWidget {
  const IventoTag(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      decoration: BoxDecoration(
        color: IventoColors.ink,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        text,
        style: iventoMono.copyWith(color: IventoColors.surface),
      ),
    );
  }
}

class IventoPanel extends StatelessWidget {
  const IventoPanel({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: IventoColors.surface,
        borderRadius: BorderRadius.circular(32),
        border: Border.all(color: IventoColors.ink, width: iventoLine),
      ),
      child: child,
    );
  }
}
