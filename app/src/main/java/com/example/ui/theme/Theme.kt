package com.example.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val DarkColorScheme = darkColorScheme(
    primary = CoralPrimary,
    onPrimary = Color.White,
    primaryContainer = Color(0xFF421222),
    onPrimaryContainer = CoralLight,
    secondary = CyanSecondary,
    onSecondary = Color(0xFF002026),
    secondaryContainer = Color(0xFF093640),
    onSecondaryContainer = CyanSecondary,
    tertiary = GoldTertiary,
    onTertiary = Color(0xFF261A00),
    tertiaryContainer = Color(0xFF3E2D00),
    onTertiaryContainer = GoldSoft,
    background = ObsidianBg,
    onBackground = TextPrimaryDark,
    surface = ObsidianSurface,
    onSurface = TextPrimaryDark,
    surfaceVariant = ObsidianSurfaceElevated,
    onSurfaceVariant = TextSecondaryDark,
    surfaceContainerHigh = ObsidianSurfaceBright,
    outline = ObsidianOutline,
    error = CrimsonError,
    onError = Color.White
)

private val LightColorScheme = lightColorScheme(
    primary = CoralDark,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFFD9E2),
    onPrimaryContainer = Color(0xFF3E0014),
    secondary = CyanDark,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFCFF7FF),
    onSecondaryContainer = Color(0xFF003640),
    tertiary = Color(0xFFC48B00),
    onTertiary = Color.White,
    tertiaryContainer = Color(0xFFFFEEBD),
    onTertiaryContainer = Color(0xFF3B2800),
    background = LightBg,
    onBackground = TextPrimaryLight,
    surface = LightSurface,
    onSurface = TextPrimaryLight,
    surfaceVariant = LightSurfaceElevated,
    onSurfaceVariant = TextSecondaryLight,
    surfaceContainerHigh = Color(0xFFE4E8F2),
    outline = LightOutline,
    error = CrimsonError,
    onError = Color.White
)

@Composable
fun TalentUnboundTheme(
    darkTheme: Boolean = true,
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme

    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography,
        content = content
    )
}
