package com.example.ui.components

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MonetizationOn
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.example.R
import com.example.ui.theme.CoralPrimary
import com.example.ui.theme.CyanSecondary
import com.example.ui.theme.GoldTertiary

@DrawableRes
fun resolveBundledDrawable(key: String?): Int? = when (key) {
    "img_hero_creator" -> R.drawable.img_hero_creator
    "img_post_dance" -> R.drawable.img_post_dance
    "img_post_music" -> R.drawable.img_post_music
    "img_live_stage" -> R.drawable.img_live_stage
    else -> null
}

fun formatCompactCount(count: Long): String = when {
    count >= 1_000_000L -> "${"%.1f".format(count / 1_000_000.0)}M"
    count >= 1_000L -> "${"%.1f".format(count / 1_000.0)}K"
    else -> count.toString()
}

@Composable
fun CreatorAvatar(
    name: String,
    avatarUrl: String?,
    size: Dp = 44.dp,
    isLiveRing: Boolean = false
) {
    val ringModifier = if (isLiveRing) {
        Modifier
            .size(size + 6.dp)
            .clip(CircleShape)
            .border(2.dp, Brush.linearGradient(listOf(CoralPrimary, GoldTertiary)), CircleShape)
            .padding(3.dp)
    } else {
        Modifier.size(size)
    }

    Box(
        modifier = ringModifier
            .clip(CircleShape)
            .background(
                Brush.linearGradient(listOf(CoralPrimary.copy(alpha = 0.85f), CyanSecondary.copy(alpha = 0.85f)))
            ),
        contentAlignment = Alignment.Center
    ) {
        if (!avatarUrl.isNullOrBlank()) {
            AsyncImage(
                model = avatarUrl,
                contentDescription = "$name avatar",
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxSize()
                    .clip(CircleShape)
            )
        } else {
            Text(
                text = name.trim().firstOrNull()?.uppercase() ?: "T",
                style = MaterialTheme.typography.titleMedium,
                color = Color.White,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
fun CreatorBadgesRow(verified: Boolean, monetized: Boolean) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (verified) {
            Spacer(Modifier.width(4.dp))
            Icon(
                imageVector = Icons.Default.Verified,
                contentDescription = "Verified Creator",
                tint = CyanSecondary,
                modifier = Modifier.size(16.dp)
            )
        }
        if (monetized) {
            Spacer(Modifier.width(4.dp))
            Surface(
                color = GoldTertiary.copy(alpha = 0.18f),
                shape = RoundedCornerShape(6.dp)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Default.MonetizationOn,
                        contentDescription = "Monetized",
                        tint = GoldTertiary,
                        modifier = Modifier.size(12.dp)
                    )
                }
            }
        }
    }
}

@Composable
fun PostMediaGraphic(
    mediaUrl: String?,
    localDrawableKey: String?,
    contentDescription: String,
    modifier: Modifier = Modifier
) {
    val bundled = resolveBundledDrawable(localDrawableKey)
    when {
        !mediaUrl.isNullOrBlank() -> {
            AsyncImage(
                model = mediaUrl,
                contentDescription = contentDescription,
                contentScale = ContentScale.Crop,
                modifier = modifier
            )
        }
        bundled != null -> {
            Image(
                painter = painterResource(id = bundled),
                contentDescription = contentDescription,
                contentScale = ContentScale.Crop,
                modifier = modifier
            )
        }
    }
}
