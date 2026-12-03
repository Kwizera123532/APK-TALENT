package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.GridOn
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.local.CachedPostEntity
import com.example.data.model.PrivateAccount
import com.example.data.model.PublicProfile
import com.example.data.model.SocialPost
import com.example.i18n.AppLanguage
import com.example.i18n.AppStrings
import com.example.ui.components.CreatorAvatar
import com.example.ui.components.CreatorBadgesRow
import com.example.ui.components.PostMediaGraphic
import com.example.ui.components.formatCompactCount
import com.example.ui.theme.CoralPrimary
import com.example.ui.theme.CyanSecondary
import com.example.ui.theme.EmeraldSuccess
import com.example.ui.theme.GoldTertiary

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProfileScreen(
    strings: AppStrings,
    currentLanguage: AppLanguage,
    darkTheme: Boolean,
    myProfile: PublicProfile?,
    privateAccount: PrivateAccount?,
    myPosts: List<SocialPost>,
    savedOfflinePosts: List<CachedPostEntity>,
    allProfiles: List<PublicProfile>,
    userLocation: String = "",
    userInterests: List<String> = emptyList(),
    onSelectLanguage: (AppLanguage) -> Unit,
    onToggleDarkTheme: (Boolean) -> Unit,
    onUpdateProfile: (displayName: String, handle: String, bio: String, category: String, avatarUrl: String?, location: String?) -> Unit,
    onEnable2FA: (pin: String, phone: String?) -> Unit,
    onDisable2FA: () -> Unit,
    onUpdateAlerts: (sms: Boolean, email: Boolean, phone: String?) -> Unit,
    onUnblockUser: (String) -> Unit,
    onSignOut: () -> Unit
) {
    var selectedSubTab by remember { mutableIntStateOf(0) } // 0 = Post Grid, 1 = Offline, 2 = Security & Settings
    var showEditDialog by remember { mutableStateOf(false) }
    var showTwoFactorDialog by remember { mutableStateOf(false) }
    var selectedPostForDetail by remember { mutableStateOf<SocialPost?>(null) }

    BackHandler(enabled = selectedSubTab != 0 || selectedPostForDetail != null) {
        if (selectedPostForDetail != null) {
            selectedPostForDetail = null
        } else {
            selectedSubTab = 0
        }
    }

    val followers = myProfile?.followersCount ?: 0L
    val following = myProfile?.followingCount ?: 0L
    val totalLikes = (myProfile?.totalLikes ?: 0L) + myPosts.sumOf { it.likesCount }
    val postRows = remember(myPosts) { myPosts.chunked(3) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 96.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Modern Creator Profile Header Card
        item {
            Card(
                shape = RoundedCornerShape(26.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(
                        width = 1.dp,
                        brush = Brush.linearGradient(
                            listOf(
                                CoralPrimary.copy(alpha = 0.35f),
                                CyanSecondary.copy(alpha = 0.35f)
                            )
                        ),
                        shape = RoundedCornerShape(26.dp)
                    )
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    // Subtle gradient cover strip
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(74.dp)
                            .background(
                                Brush.linearGradient(
                                    listOf(
                                        CoralPrimary.copy(alpha = 0.28f),
                                        CyanSecondary.copy(alpha = 0.24f),
                                        GoldTertiary.copy(alpha = 0.18f)
                                    )
                                )
                            )
                    ) {
                        Surface(
                            color = Color(0x990B0D14),
                            shape = RoundedCornerShape(50),
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(12.dp)
                        ) {
                            Text(
                                text = myProfile?.category?.takeIf { it.isNotBlank() } ?: "Creator",
                                style = MaterialTheme.typography.labelSmall,
                                color = Color.White,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                            )
                        }
                    }

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 18.dp, end = 18.dp, top = 12.dp, bottom = 18.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        CreatorAvatar(
                            name = myProfile?.displayName ?: "Creator",
                            avatarUrl = myProfile?.avatarUrl,
                            size = 86.dp,
                            isLiveRing = true
                        )
                        Spacer(Modifier.height(10.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center
                        ) {
                            Text(
                                text = myProfile?.displayName ?: "Talent Creator",
                                style = MaterialTheme.typography.headlineSmall,
                                fontWeight = FontWeight.Bold
                            )
                            CreatorBadgesRow(
                                verified = myProfile?.verified == true,
                                monetized = myProfile?.monetized == true
                            )
                        }
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = myProfile?.handle ?: "@creator",
                            style = MaterialTheme.typography.labelLarge,
                            color = CyanSecondary
                        )
                        if (!myProfile?.bio.isNullOrBlank()) {
                            Spacer(Modifier.height(8.dp))
                            Text(
                                text = myProfile?.bio ?: "",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center
                            )
                        }

                        if (userLocation.isNotBlank()) {
                            Spacer(Modifier.height(8.dp))
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.Center
                            ) {
                                Icon(
                                    imageVector = Icons.Default.LocationOn,
                                    contentDescription = null,
                                    tint = CoralPrimary,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(Modifier.width(4.dp))
                                Text(
                                    text = userLocation,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        if (userInterests.isNotEmpty()) {
                            Spacer(Modifier.height(10.dp))
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                userInterests.forEach { interest ->
                                    Surface(
                                        color = MaterialTheme.colorScheme.surfaceVariant,
                                        shape = RoundedCornerShape(50)
                                    ) {
                                        Text(
                                            text = interest,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = CyanSecondary,
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                                        )
                                    }
                                }
                            }
                        }

                        Spacer(Modifier.height(16.dp))

                        // Followers | Following | Total Likes Stats Strip
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            shape = RoundedCornerShape(18.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("profile_stats_bar")
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 14.dp, horizontal = 8.dp),
                                horizontalArrangement = Arrangement.SpaceEvenly,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                ProfileStatColumn(
                                    value = formatCompactCount(followers),
                                    label = strings.followersLabel,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                                VerticalDivider(
                                    modifier = Modifier.height(28.dp),
                                    color = MaterialTheme.colorScheme.outlineVariant
                                )
                                ProfileStatColumn(
                                    value = formatCompactCount(following),
                                    label = strings.followingLabel,
                                    color = CyanSecondary
                                )
                                VerticalDivider(
                                    modifier = Modifier.height(28.dp),
                                    color = MaterialTheme.colorScheme.outlineVariant
                                )
                                ProfileStatColumn(
                                    value = formatCompactCount(totalLikes),
                                    label = strings.totalLikesLabel,
                                    color = CoralPrimary
                                )
                            }
                        }

                        Spacer(Modifier.height(14.dp))
                        OutlinedButton(
                            onClick = { showEditDialog = true },
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                                .testTag("edit_profile_button")
                        ) {
                            Icon(Icons.Default.Edit, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(strings.editProfile, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }

        // Sub-Tab Switcher (Post Grid | Saved Offline | Settings)
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                FilterChip(
                    selected = selectedSubTab == 0,
                    onClick = { selectedSubTab = 0 },
                    leadingIcon = { Icon(Icons.Default.GridOn, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text("Posts (${myPosts.size})") },
                    modifier = Modifier.testTag("profile_posts_tab")
                )
                FilterChip(
                    selected = selectedSubTab == 1,
                    onClick = { selectedSubTab = 1 },
                    leadingIcon = { Icon(Icons.Default.Bookmark, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text("${strings.savedOfflineTitle} (${savedOfflinePosts.size})") }
                )
                FilterChip(
                    selected = selectedSubTab == 2,
                    onClick = { selectedSubTab = 2 },
                    leadingIcon = { Icon(Icons.Default.Settings, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text("Settings") },
                    modifier = Modifier.testTag("profile_settings_tab")
                )
            }
        }

        when (selectedSubTab) {
            0 -> {
                if (myPosts.isEmpty()) {
                    item {
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                            shape = RoundedCornerShape(18.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(24.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.GridOn,
                                    contentDescription = null,
                                    tint = CyanSecondary,
                                    modifier = Modifier.size(32.dp)
                                )
                                Text(
                                    text = if (currentLanguage == AppLanguage.SW) {
                                        "Bado hujachapisha picha au video yoyote."
                                    } else {
                                        "No posts published yet."
                                    },
                                    style = MaterialTheme.typography.titleSmall
                                )
                            }
                        }
                    }
                } else {
                    items(postRows, key = { row -> row.joinToString("_") { it.id } }) { rowPosts ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            rowPosts.forEach { post ->
                                ProfilePostGridTile(
                                    post = post,
                                    onClick = { selectedPostForDetail = post },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            repeat(3 - rowPosts.size) {
                                Spacer(modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }
            }

            1 -> {
                if (savedOfflinePosts.isEmpty()) {
                    item {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.Bookmark, null, tint = CyanSecondary)
                            Spacer(Modifier.width(8.dp))
                            Text("Save any post from the Feed to read it offline anytime.")
                        }
                    }
                } else {
                    items(savedOfflinePosts, key = { it.postId }) { saved ->
                        Card(
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text(saved.authorName, style = MaterialTheme.typography.titleMedium)
                                Text(saved.caption, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }
            }

            2 -> {
                // Security & 2FA
                item {
                    Card(
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Security, null, tint = EmeraldSuccess)
                                Spacer(Modifier.width(8.dp))
                                Text(strings.securityPrivacy, style = MaterialTheme.typography.titleMedium)
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(strings.twoFactorTitle, style = MaterialTheme.typography.bodyLarge)
                                    Text(
                                        text = if (privateAccount?.twoFactorEnabled == true) {
                                            "Active — PIN required at login (tap to disable)"
                                        } else {
                                            "Optional — tap to add an extra security PIN"
                                        },
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Switch(
                                    checked = privateAccount?.twoFactorEnabled == true,
                                    onCheckedChange = { enable ->
                                        if (enable) showTwoFactorDialog = true else onDisable2FA()
                                    }
                                )
                            }
                        }
                    }
                }

                // SMS & Email Alerts
                item {
                    var smsEnabled by remember(privateAccount) { mutableStateOf(privateAccount?.smsAlertsEnabled ?: true) }
                    var emailEnabled by remember(privateAccount) { mutableStateOf(privateAccount?.emailAlertsEnabled ?: true) }
                    var phoneText by remember(privateAccount) { mutableStateOf(privateAccount?.phone ?: "") }

                    Card(
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.NotificationsActive, null, tint = GoldTertiary)
                                Spacer(Modifier.width(8.dp))
                                Text("Email & SMS Alerts", style = MaterialTheme.typography.titleMedium)
                            }
                            Text(
                                text = "Email: ${privateAccount?.email ?: "Google Account Email"}",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            OutlinedTextField(
                                value = phoneText,
                                onValueChange = { phoneText = it },
                                label = { Text("Phone Number (SMS Alerts & Recovery)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Email Activity Alerts")
                                Switch(checked = emailEnabled, onCheckedChange = { emailEnabled = it })
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("SMS Alerts")
                                Switch(checked = smsEnabled, onCheckedChange = { smsEnabled = it })
                            }
                            Button(
                                onClick = { onUpdateAlerts(smsEnabled, emailEnabled, phoneText) },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("Save Alert Preferences")
                            }
                        }
                    }
                }

                // Language & Theme
                item {
                    Card(
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Language, null, tint = CyanSecondary)
                                Spacer(Modifier.width(8.dp))
                                Text("Language / Lugha", style = MaterialTheme.typography.titleMedium)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                AppLanguage.entries.forEach { lang ->
                                    FilterChip(
                                        selected = currentLanguage == lang,
                                        onClick = { onSelectLanguage(lang) },
                                        label = { Text(lang.label) }
                                    )
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Default.DarkMode, null, tint = GoldTertiary)
                                    Spacer(Modifier.width(8.dp))
                                    Text("Dark Creator Studio Theme")
                                }
                                Switch(checked = darkTheme, onCheckedChange = onToggleDarkTheme)
                            }
                        }
                    }
                }

                // Blocked Users
                item {
                    val blocked = privateAccount?.blockedUids ?: emptyList()
                    val profileLookup = allProfiles.associateBy { it.userId }
                    Card(
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text("${strings.blockedUsersTitle} (${blocked.size})", style = MaterialTheme.typography.titleMedium)
                            if (blocked.isEmpty()) {
                                Text("No blocked users.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            } else {
                                blocked.forEach { uid ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(profileLookup[uid]?.displayName ?: uid)
                                        TextButton(onClick = { onUnblockUser(uid) }) { Text("Unblock") }
                                    }
                                }
                            }
                        }
                    }
                }

                // Sign Out Button
                item {
                    Button(
                        onClick = onSignOut,
                        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("sign_out_button")
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Logout, null)
                        Spacer(Modifier.width(8.dp))
                        Text(strings.signOut)
                    }
                }
            }
        }
    }

    if (showEditDialog) {
        EditProfileDialog(
            profile = myProfile,
            initialLocation = userLocation,
            onDismiss = { showEditDialog = false },
            onSave = { name, handle, bio, cat, avatar, location ->
                onUpdateProfile(name, handle, bio, cat, avatar, location)
                showEditDialog = false
            }
        )
    }

    if (showTwoFactorDialog) {
        var pin by remember { mutableStateOf("") }
        var phone by remember { mutableStateOf(privateAccount?.phone ?: "") }
        AlertDialog(
            onDismissRequest = { showTwoFactorDialog = false },
            title = { Text(strings.twoFactorTitle) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = pin,
                        onValueChange = { pin = it.filter { c -> c.isDigit() }.take(6) },
                        label = { Text("4-6 Digit Security PIN") },
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = phone,
                        onValueChange = { phone = it },
                        label = { Text("Recovery Phone (Optional)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (pin.length >= 4) {
                            onEnable2FA(pin, phone)
                            showTwoFactorDialog = false
                        }
                    }
                ) { Text("Activate 2FA") }
            },
            dismissButton = {
                TextButton(onClick = { showTwoFactorDialog = false }) { Text("Cancel") }
            }
        )
    }
    selectedPostForDetail?.let { post ->
        AlertDialog(
            onDismissRequest = { selectedPostForDetail = null },
            title = {
                Text(
                    text = post.category,
                    style = MaterialTheme.typography.titleMedium,
                    color = CyanSecondary
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (!post.mediaUrl.isNullOrBlank() || !post.localDrawableKey.isNullOrBlank()) {
                        PostMediaGraphic(
                            mediaUrl = post.mediaUrl,
                            localDrawableKey = post.localDrawableKey,
                            contentDescription = post.caption,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(200.dp)
                                .clip(RoundedCornerShape(14.dp))
                        )
                    }
                    Text(post.caption, style = MaterialTheme.typography.bodyMedium)
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text("${formatCompactCount(post.viewsCount)} ${strings.viewsLabel}", style = MaterialTheme.typography.labelMedium, color = GoldTertiary)
                        Text("${formatCompactCount(post.likesCount)} ${strings.likesLabel}", style = MaterialTheme.typography.labelMedium, color = CoralPrimary)
                        Text("${formatCompactCount(post.commentsCount)} ${strings.commentsLabel}", style = MaterialTheme.typography.labelMedium, color = CyanSecondary)
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { selectedPostForDetail = null }) {
                    Text("Close")
                }
            }
        )
    }
}

@Composable
private fun ProfilePostGridTile(
    post: SocialPost,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val hasMedia = !post.mediaUrl.isNullOrBlank() || !post.localDrawableKey.isNullOrBlank()
    Box(
        modifier = modifier
            .aspectRatio(0.82f)
            .clip(RoundedCornerShape(14.dp))
            .background(
                if (hasMedia) Color(0xFF101522)
                else Brush.linearGradient(listOf(CoralPrimary.copy(alpha = 0.35f), CyanSecondary.copy(alpha = 0.28f)))
                    .let { Color(0xFF1A2236) }
            )
            .clickable(onClick = onClick)
            .testTag("profile_grid_post_${post.id}")
    ) {
        if (hasMedia) {
            PostMediaGraphic(
                mediaUrl = post.mediaUrl,
                localDrawableKey = post.localDrawableKey,
                contentDescription = post.caption,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.linearGradient(
                            listOf(
                                CoralPrimary.copy(alpha = 0.32f),
                                CyanSecondary.copy(alpha = 0.25f)
                            )
                        )
                    )
                    .padding(10.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = post.caption,
                    style = MaterialTheme.typography.labelSmall,
                    color = Color.White,
                    maxLines = 4,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center
                )
            }
        }

        // Bottom dark scrim for engagement metrics
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(44.dp)
                .align(Alignment.BottomCenter)
                .background(
                    Brush.verticalGradient(listOf(Color.Transparent, Color(0xCC090B12)))
                )
        )

        if (post.mediaType == "VIDEO") {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(6.dp)
                    .size(24.dp)
                    .clip(CircleShape)
                    .background(Color(0x88000000)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Default.PlayArrow,
                    contentDescription = "Video",
                    tint = Color.White,
                    modifier = Modifier.size(16.dp)
                )
            }
        }

        Row(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Icon(
                imageVector = Icons.Default.Visibility,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(12.dp)
            )
            Text(
                text = formatCompactCount(post.viewsCount),
                style = MaterialTheme.typography.labelSmall,
                color = Color.White,
                fontWeight = FontWeight.SemiBold
            )
            Icon(
                imageVector = Icons.Default.Favorite,
                contentDescription = null,
                tint = CoralPrimary,
                modifier = Modifier.size(12.dp)
            )
            Text(
                text = formatCompactCount(post.likesCount),
                style = MaterialTheme.typography.labelSmall,
                color = Color.White,
                fontWeight = FontWeight.SemiBold
            )
        }
    }
}

@Composable
private fun ProfileStatColumn(value: String, label: String, color: Color) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.headlineSmall, color = color, fontWeight = FontWeight.Bold)
        Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun EditProfileDialog(
    profile: PublicProfile?,
    initialLocation: String,
    onDismiss: () -> Unit,
    onSave: (name: String, handle: String, bio: String, category: String, avatarUrl: String?, location: String?) -> Unit
) {
    var name by remember { mutableStateOf(profile?.displayName ?: "") }
    var handle by remember { mutableStateOf(profile?.handle ?: "@creator") }
    var bio by remember { mutableStateOf(profile?.bio ?: "") }
    var category by remember { mutableStateOf(profile?.category ?: "Creator") }
    var location by remember { mutableStateOf(initialLocation) }
    var avatarUrl by remember { mutableStateOf(profile?.avatarUrl) }

    val avatarPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) avatarUrl = uri.toString()
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Edit Creator Profile") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = {
                        avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(if (avatarUrl != null) "Change Profile Photo ✓" else "Pick Profile Photo")
                }
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Display Name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = handle,
                    onValueChange = { handle = it },
                    label = { Text("@handle") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = bio,
                    onValueChange = { bio = it },
                    label = { Text("Bio") },
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = category,
                    onValueChange = { category = it },
                    label = { Text("Category (Music, Dance, Tech...)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = location,
                    onValueChange = { location = it },
                    label = { Text("Country & Location") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (name.isNotBlank() && handle.isNotBlank()) {
                        onSave(name, handle, bio, category, avatarUrl, location.trim().takeIf { it.isNotEmpty() })
                    }
                }
            ) { Text("Save") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
