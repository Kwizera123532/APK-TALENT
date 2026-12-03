package com.example.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.CreditCard
import androidx.compose.material.icons.filled.MonetizationOn
import androidx.compose.material.icons.filled.Paid
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.model.AdCampaign
import com.example.data.model.ModerationReport
import com.example.data.model.PrivateAccount
import com.example.data.model.PublicProfile
import com.example.data.model.SocialPost
import com.example.data.model.UiState
import com.example.data.model.WalletTransaction
import com.example.i18n.AppStrings
import com.example.ui.components.formatCompactCount
import com.example.ui.theme.CoralPrimary
import com.example.ui.theme.CyanSecondary
import com.example.ui.theme.EmeraldSuccess
import com.example.ui.theme.GoldTertiary

@Composable
fun StudioScreen(
    strings: AppStrings,
    isAdminUser: Boolean,
    myProfile: PublicProfile?,
    privateAccount: PrivateAccount?,
    myPosts: List<SocialPost>,
    allProfiles: List<PublicProfile>,
    campaignsState: UiState<List<AdCampaign>>,
    transactionsState: UiState<List<WalletTransaction>>,
    reportsState: UiState<List<ModerationReport>>,
    onDepositCard: (cardNumber: String, expiry: String, cvv: String, amount: Double, allocateToAds: Boolean) -> Unit,
    onCreateAdCampaign: (title: String, region: String, format: String, budget: Double, postId: String?) -> Unit,
    onToggleCampaign: (AdCampaign) -> Unit,
    onRequestPayout: (amount: Double, method: String) -> Unit,
    onActivateMonetization: () -> Unit,
    onAdminVerifyCreator: (String, Boolean) -> Unit,
    onAdminResolveReport: (String) -> Unit
) {
    var showCardDepositDialog by remember { mutableStateOf(false) }
    var showCreateAdDialog by remember { mutableStateOf(false) }
    var showPayoutDialog by remember { mutableStateOf(false) }
    var showAdminSection by remember { mutableStateOf(false) }

    val campaigns = (campaignsState as? UiState.Success)?.data ?: emptyList()
    val transactions = (transactionsState as? UiState.Success)?.data ?: emptyList()
    val reports = (reportsState as? UiState.Success)?.data ?: emptyList()

    val followers = myProfile?.followersCount ?: 0L
    val views = (myProfile?.totalViews ?: 0L) + myPosts.sumOf { it.viewsCount }
    val likes = (myProfile?.totalLikes ?: 0L) + myPosts.sumOf { it.likesCount }
    val estimatedAdRevenue = (views * 0.004) + (privateAccount?.totalEarningsUsd ?: 0.0)

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Text(
                text = strings.studioTitle,
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onBackground
            )
        }

        // Revenue & Wallet Summary Cards
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                MetricWalletCard(
                    title = strings.earningsTitle,
                    value = "$${"%.2f".format(estimatedAdRevenue)}",
                    subtitle = "Ads + Live Gifts",
                    accent = GoldTertiary,
                    modifier = Modifier.weight(1f)
                )
                MetricWalletCard(
                    title = strings.adCreditTitle,
                    value = "$${"%.2f".format(privateAccount?.adCreditUsd ?: 0.0)}",
                    subtitle = "Wallet: $${"%.2f".format(privateAccount?.walletBalanceUsd ?: 0.0)}",
                    accent = CyanSecondary,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        // Quick Financial Actions (Meta/TikTok Card Deposit, Boost Ad, Payout)
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = { showCardDepositDialog = true },
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .weight(1f)
                        .testTag("deposit_card_button")
                ) {
                    Icon(Icons.Default.CreditCard, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(strings.depositCardBtn, style = MaterialTheme.typography.labelLarge)
                }
                OutlinedButton(
                    onClick = { showCreateAdDialog = true },
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .weight(1f)
                        .testTag("create_ad_button")
                ) {
                    Icon(Icons.Default.Campaign, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(strings.createAdBtn, style = MaterialTheme.typography.labelLarge)
                }
            }
            Spacer(Modifier.height(8.dp))
            OutlinedButton(
                onClick = { showPayoutDialog = true },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("request_payout_button")
            ) {
                Icon(Icons.Default.Paid, null, tint = GoldTertiary)
                Spacer(Modifier.width(8.dp))
                Text("${strings.requestPayoutBtn} ($${"%.2f".format(privateAccount?.totalEarningsUsd ?: 0.0)})")
            }
        }

        // Worldwide Monetization Eligibility Criteria (Facebook/TikTok style)
        item {
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(strings.eligibilityTitle, style = MaterialTheme.typography.titleMedium)
                        Surface(
                            color = if (myProfile?.monetized == true) EmeraldSuccess.copy(alpha = 0.16f) else GoldTertiary.copy(alpha = 0.16f),
                            shape = RoundedCornerShape(50)
                        ) {
                            Text(
                                text = if (myProfile?.monetized == true) "ACTIVE WORLDWIDE" else "IN PROGRESS",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (myProfile?.monetized == true) EmeraldSuccess else GoldTertiary,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                            )
                        }
                    }

                    CriteriaProgressBar(
                        label = "1,000 Followers (${formatCompactCount(followers)} / 1,000)",
                        progress = (followers.toFloat() / 1000f).coerceIn(0.05f, 1f),
                        color = CoralPrimary
                    )
                    CriteriaProgressBar(
                        label = "10,000 Video & Photo Views (${formatCompactCount(views)} / 10,000)",
                        progress = (views.toFloat() / 10000f).coerceIn(0.08f, 1f),
                        color = CyanSecondary
                    )
                    CriteriaProgressBar(
                        label = "Security 2FA & Global Partner Policy",
                        progress = if (privateAccount?.twoFactorEnabled == true) 1f else 0.5f,
                        color = EmeraldSuccess
                    )

                    if (myProfile?.monetized != true) {
                        Button(
                            onClick = onActivateMonetization,
                            colors = ButtonDefaults.buttonColors(containerColor = GoldTertiary, contentColor = Color(0xFF261A00)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Default.MonetizationOn, null)
                            Spacer(Modifier.width(6.dp))
                            Text("Enable Worldwide Ad Monetization")
                        }
                    }
                }
            }
        }

        // 7-Day Audience Analytics Canvas Chart
        item {
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(strings.analyticsTitle, style = MaterialTheme.typography.titleMedium)
                    Text(
                        text = "Views: ${formatCompactCount(views)} • Likes: ${formatCompactCount(likes)} • Posts: ${myPosts.size}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(14.dp))
                    AnalyticsBarChart(
                        values = listOf(
                            0.35f,
                            0.52f,
                            0.48f,
                            0.74f,
                            0.68f,
                            0.89f,
                            (views.coerceAtLeast(100L).toFloat() / 5000f).coerceIn(0.4f, 1f)
                        ),
                        labels = listOf("M", "T", "W", "T", "F", "S", "S"),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(140.dp)
                    )
                }
            }
        }

        // Active Ad Campaigns
        item {
            Text("Ad Campaigns (${campaigns.size})", style = MaterialTheme.typography.titleLarge)
        }
        if (campaigns.isEmpty()) {
            item {
                Text(
                    text = "No active ad boosts yet. Deposit via card and boost any photo or video worldwide.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        } else {
            items(campaigns, key = { it.id }) { ad ->
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(ad.title, style = MaterialTheme.typography.titleMedium)
                            Text(
                                text = "${ad.targetRegion} • ${ad.mediaFormat} • $${"%.2f".format(ad.dailyBudgetUsd)}/day",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                text = "Impressions: ${ad.impressions} • Clicks: ${ad.clicks} • ${ad.status}",
                                style = MaterialTheme.typography.labelSmall,
                                color = if (ad.status == "ACTIVE") EmeraldSuccess else GoldTertiary
                            )
                        }
                        IconButton(onClick = { onToggleCampaign(ad) }) {
                            Icon(
                                imageVector = if (ad.status == "ACTIVE") Icons.Default.Pause else Icons.Default.PlayArrow,
                                contentDescription = "Toggle Campaign"
                            )
                        }
                    }
                }
            }
        }

        // Recent Financial Transactions
        if (transactions.isNotEmpty()) {
            item {
                Text("Transaction Ledger", style = MaterialTheme.typography.titleLarge)
            }
            items(transactions.take(8), key = { it.id }) { tx ->
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(tx.description, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                            Text("${tx.type} • ${tx.status}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Text(
                            text = "$${"%.2f".format(tx.amountUsd)}",
                            style = MaterialTheme.typography.titleMedium,
                            color = if (tx.type == "DEPOSIT" || tx.type == "GIFT_EARNED") EmeraldSuccess else GoldTertiary
                        )
                    }
                }
            }
        }

        // Admin & Moderation Console Toggle
        item {
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { showAdminSection = !showAdminSection }
                    .testTag("admin_dashboard_toggle")
            ) {
                Row(
                    modifier = Modifier.padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Default.AdminPanelSettings, null, tint = CyanSecondary)
                    Spacer(Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(strings.adminDashboardBtn, style = MaterialTheme.typography.titleMedium)
                        Text(
                            text = "${allProfiles.size} creators • ${reports.count { it.status == "OPEN" }} open reports",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }

        if (showAdminSection) {
            item {
                AdminOverviewCard(
                    isAdminUser = isAdminUser,
                    profiles = allProfiles,
                    reports = reports,
                    onVerifyCreator = onAdminVerifyCreator,
                    onResolveReport = onAdminResolveReport
                )
            }
        }
    }

    if (showCardDepositDialog) {
        CardDepositDialog(
            onDismiss = { showCardDepositDialog = false },
            onConfirm = { number, exp, cvv, amt, toAds ->
                onDepositCard(number, exp, cvv, amt, toAds)
                showCardDepositDialog = false
            }
        )
    }

    if (showCreateAdDialog) {
        CreateAdCampaignDialog(
            myPosts = myPosts,
            onDismiss = { showCreateAdDialog = false },
            onConfirm = { title, region, format, budget, postId ->
                onCreateAdCampaign(title, region, format, budget, postId)
                showCreateAdDialog = false
            }
        )
    }

    if (showPayoutDialog) {
        RequestPayoutDialog(
            availableUsd = privateAccount?.totalEarningsUsd ?: 0.0,
            onDismiss = { showPayoutDialog = false },
            onConfirm = { amt, method ->
                onRequestPayout(amt, method)
                showPayoutDialog = false
            }
        )
    }
}

@Composable
private fun MetricWalletCard(
    title: String,
    value: String,
    subtitle: String,
    accent: Color,
    modifier: Modifier = Modifier
) {
    Card(
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = modifier
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(title, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(6.dp))
            Text(value, style = MaterialTheme.typography.headlineMedium, color = accent)
            Spacer(Modifier.height(4.dp))
            Text(subtitle, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun CriteriaProgressBar(label: String, progress: Float, color: Color) {
    Column {
        Text(label, style = MaterialTheme.typography.labelMedium)
        Spacer(Modifier.height(4.dp))
        LinearProgressIndicator(
            progress = { progress },
            color = color,
            trackColor = MaterialTheme.colorScheme.surfaceVariant,
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
        )
    }
}

@Composable
private fun AnalyticsBarChart(values: List<Float>, labels: List<String>, modifier: Modifier = Modifier) {
    Column(modifier = modifier) {
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
        ) {
            val count = values.size.coerceAtLeast(1)
            val slotWidth = size.width / count
            val barWidth = slotWidth * 0.52f
            values.forEachIndexed { idx, ratio ->
                val barHeight = size.height * ratio.coerceIn(0.08f, 1f)
                val x = idx * slotWidth + (slotWidth - barWidth) / 2f
                val y = size.height - barHeight
                drawRoundRect(
                    brush = Brush.verticalGradient(listOf(CyanSecondary, CoralPrimary)),
                    topLeft = Offset(x, y),
                    size = Size(barWidth, barHeight),
                    cornerRadius = CornerRadius(12f, 12f)
                )
            }
        }
        Spacer(Modifier.height(6.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceAround
        ) {
            labels.forEach { label ->
                Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun AdminOverviewCard(
    isAdminUser: Boolean,
    profiles: List<PublicProfile>,
    reports: List<ModerationReport>,
    onVerifyCreator: (String, Boolean) -> Unit,
    onResolveReport: (String) -> Unit
) {
    Card(
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = if (isAdminUser) "Admin Controls Active (sebastien@grseirefugeesports.org)" else "Platform Transparency Summary",
                style = MaterialTheme.typography.titleMedium,
                color = CyanSecondary
            )
            if (isAdminUser) {
                profiles.take(5).forEach { p ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("${p.displayName} (${p.handle})", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                        TextButton(onClick = { onVerifyCreator(p.userId, !p.verified) }) {
                            Icon(Icons.Default.Verified, null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (p.verified) "Verified" else "Verify")
                        }
                    }
                }
                reports.filter { it.status == "OPEN" }.forEach { rep ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("${rep.targetType}: ${rep.reason}", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                        TextButton(onClick = { onResolveReport(rep.id) }) {
                            Icon(Icons.Default.CheckCircle, null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Resolve")
                        }
                    }
                }
            } else {
                Text(
                    text = "Sign in as the designated admin (sebastien@grseirefugeesports.org) to verify creators and resolve moderation reports.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

@Composable
private fun CardDepositDialog(
    onDismiss: () -> Unit,
    onConfirm: (cardNumber: String, expiry: String, cvv: String, amount: Double, allocateToAds: Boolean) -> Unit
) {
    var cardNumber by remember { mutableStateOf("") }
    var expiry by remember { mutableStateOf("") }
    var cvv by remember { mutableStateOf("") }
    var amountText by remember { mutableStateOf("25") }
    var allocateToAds by remember { mutableStateOf(true) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Deposit via Card (Visa / Mastercard)") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = cardNumber,
                    onValueChange = { cardNumber = it.filter { c -> c.isDigit() || c == ' ' }.take(19) },
                    label = { Text("Card Number") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("card_number_input")
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = expiry,
                        onValueChange = { expiry = it.take(5) },
                        label = { Text("MM/YY") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = cvv,
                        onValueChange = { cvv = it.filter { c -> c.isDigit() }.take(4) },
                        label = { Text("CVV") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                }
                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it.filter { c -> c.isDigit() || c == '.' } },
                    label = { Text("Amount (USD)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(if (allocateToAds) "Add to Ad Credit" else "Add to Gift Wallet", style = MaterialTheme.typography.bodyMedium)
                    Switch(checked = allocateToAds, onCheckedChange = { allocateToAds = it })
                }
                Text(
                    text = "Only the card's last 4 digits and brand are retained for your receipt.",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val amt = amountText.toDoubleOrNull() ?: 0.0
                    onConfirm(cardNumber, expiry, cvv, amt, allocateToAds)
                }
            ) { Text("Deposit") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
private fun CreateAdCampaignDialog(
    myPosts: List<SocialPost>,
    onDismiss: () -> Unit,
    onConfirm: (title: String, region: String, format: String, budget: Double, postId: String?) -> Unit
) {
    var title by remember { mutableStateOf("") }
    var region by remember { mutableStateOf("Worldwide") }
    var format by remember { mutableStateOf("BOTH") }
    var budgetText by remember { mutableStateOf("10") }
    val selectedPostId = myPosts.firstOrNull()?.id

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Launch Worldwide Ad Campaign") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Campaign Title") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("Worldwide", "Africa", "Europe", "Americas").forEach { r ->
                        FilterChip(selected = region == r, onClick = { region = r }, label = { Text(r) })
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("VIDEO", "PHOTO", "BOTH").forEach { f ->
                        FilterChip(selected = format == f, onClick = { format = f }, label = { Text(f) })
                    }
                }
                OutlinedTextField(
                    value = budgetText,
                    onValueChange = { budgetText = it.filter { c -> c.isDigit() || c == '.' } },
                    label = { Text("Daily Budget (USD)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val budget = budgetText.toDoubleOrNull() ?: 10.0
                    if (title.isNotBlank()) {
                        onConfirm(title, region, format, budget, selectedPostId)
                    }
                }
            ) { Text("Launch Ad") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
private fun RequestPayoutDialog(
    availableUsd: Double,
    onDismiss: () -> Unit,
    onConfirm: (amount: Double, method: String) -> Unit
) {
    var amountText by remember { mutableStateOf("%.2f".format(availableUsd.coerceAtLeast(0.0))) }
    var method by remember { mutableStateOf("Mobile Money") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Withdraw Creator Earnings") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Available: $${"%.2f".format(availableUsd)}", style = MaterialTheme.typography.titleMedium, color = GoldTertiary)
                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it.filter { c -> c.isDigit() || c == '.' } },
                    label = { Text("Amount (USD)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("Mobile Money", "Bank Transfer", "Visa Direct").forEach { m ->
                        FilterChip(selected = method == m, onClick = { method = m }, label = { Text(m) })
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val amt = amountText.toDoubleOrNull() ?: 0.0
                    if (amt > 0.0) onConfirm(amt, method)
                },
                enabled = availableUsd > 0.0
            ) { Text("Withdraw") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
