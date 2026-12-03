package com.example.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.CardGiftcard
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.LiveTv
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.example.R
import com.example.data.model.GiftCatalog
import com.example.data.model.LiveMessage
import com.example.data.model.LiveStream
import com.example.data.model.PrivateAccount
import com.example.data.model.UiState
import com.example.data.model.VirtualGift
import com.example.i18n.AppStrings
import com.example.ui.components.CreatorAvatar
import com.example.ui.components.formatCompactCount
import com.example.ui.theme.CoralPrimary
import com.example.ui.theme.CyanSecondary
import com.example.ui.theme.GoldTertiary

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LiveScreen(
    strings: AppStrings,
    currentUserId: String,
    liveStreamsState: UiState<List<LiveStream>>,
    activeStreamId: String?,
    activeMessages: List<LiveMessage>,
    privateAccount: PrivateAccount?,
    blockedUids: List<String>,
    onSelectStream: (String?) -> Unit,
    onStartLiveStream: (title: String, category: String) -> Unit,
    onEndLiveStream: (String) -> Unit,
    onSendLiveMessage: (String, String) -> Unit,
    onSendGift: (LiveStream, VirtualGift) -> Unit
) {
    val context = LocalContext.current
    var showGoLiveSheet by remember { mutableStateOf(false) }
    var permissionNotice by remember { mutableStateOf<String?>(null) }

    val cameraMicLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val camOk = results[Manifest.permission.CAMERA] == true
        val micOk = results[Manifest.permission.RECORD_AUDIO] == true
        permissionNotice = if (camOk && micOk) null else "Camera/Mic permission denied — studio preview mode active."
        showGoLiveSheet = true
    }

    val streams = remember(liveStreamsState, blockedUids) {
        when (liveStreamsState) {
            is UiState.Success -> liveStreamsState.data.filter { it.hostId !in blockedUids }
            else -> emptyList()
        }
    }

    val activeStream = remember(streams, activeStreamId) {
        streams.firstOrNull { it.id == activeStreamId }
    }

    if (activeStream != null) {
        LiveRoomExperience(
            stream = activeStream,
            messages = activeMessages,
            isHost = activeStream.hostId == currentUserId,
            walletBalanceUsd = privateAccount?.walletBalanceUsd ?: 0.0,
            strings = strings,
            onClose = { onSelectStream(null) },
            onEndBroadcast = {
                onEndLiveStream(activeStream.id)
                onSelectStream(null)
            },
            onSendMessage = { text -> onSendLiveMessage(activeStream.id, text) },
            onSendGift = { gift -> onSendGift(activeStream, gift) }
        )
    } else {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            item {
                // Go Live Hero Card
                Card(
                    shape = RoundedCornerShape(24.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(
                            1.dp,
                            Brush.linearGradient(listOf(CoralPrimary, CyanSecondary)),
                            RoundedCornerShape(24.dp)
                        )
                ) {
                    Row(
                        modifier = Modifier.padding(18.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = strings.goLive,
                                style = MaterialTheme.typography.headlineSmall,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = "Talent Unbound live streaming with instant chat & virtual gifts.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Spacer(Modifier.height(12.dp))
                            Button(
                                onClick = {
                                    val camGranted = ContextCompat.checkSelfPermission(
                                        context,
                                        Manifest.permission.CAMERA
                                    ) == PackageManager.PERMISSION_GRANTED
                                    val micGranted = ContextCompat.checkSelfPermission(
                                        context,
                                        Manifest.permission.RECORD_AUDIO
                                    ) == PackageManager.PERMISSION_GRANTED
                                    if (camGranted && micGranted) {
                                        showGoLiveSheet = true
                                    } else {
                                        cameraMicLauncher.launch(
                                            arrayOf(
                                                Manifest.permission.CAMERA,
                                                Manifest.permission.RECORD_AUDIO
                                            )
                                        )
                                    }
                                },
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.testTag("go_live_button")
                            ) {
                                Icon(Icons.Default.Videocam, contentDescription = null)
                                Spacer(Modifier.width(8.dp))
                                Text(strings.startBroadcast)
                            }
                        }
                    }
                }
            }

            item {
                Text(
                    text = strings.liveNow,
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground
                )
            }

            items(streams, key = { it.id }) { stream ->
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onSelectStream(stream.id) }
                        .testTag("live_room_card_${stream.id}")
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(210.dp)
                    ) {
                        Image(
                            painter = painterResource(id = R.drawable.img_live_stage),
                            contentDescription = stream.title,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(
                                    Brush.verticalGradient(
                                        listOf(Color(0x55000000), Color.Transparent, Color(0xCC0B0D14))
                                    )
                                )
                        )
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Surface(
                                color = if (stream.status == "LIVE") CoralPrimary else Color.DarkGray,
                                shape = RoundedCornerShape(50)
                            ) {
                                Text(
                                    text = stream.status,
                                    color = Color.White,
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                                )
                            }
                            Surface(
                                color = Color(0xAA0B0D14),
                                shape = RoundedCornerShape(50)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(Icons.Default.Visibility, null, tint = Color.White, modifier = Modifier.size(14.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text(
                                        text = formatCompactCount(stream.viewerCount),
                                        color = Color.White,
                                        style = MaterialTheme.typography.labelSmall
                                    )
                                }
                            }
                        }

                        Column(
                            modifier = Modifier
                                .align(Alignment.BottomStart)
                                .padding(14.dp)
                        ) {
                            Text(
                                text = stream.title,
                                style = MaterialTheme.typography.titleMedium,
                                color = Color.White,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "${stream.hostName} (${stream.hostHandle}) • 🎁 $${"%.2f".format(stream.giftsTotalUsd)}",
                                style = MaterialTheme.typography.labelMedium,
                                color = GoldTertiary
                            )
                        }
                    }
                }
            }
        }
    }

    if (showGoLiveSheet) {
        var title by remember { mutableStateOf("") }
        var category by remember { mutableStateOf("Music") }
        ModalBottomSheet(onDismissRequest = { showGoLiveSheet = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(strings.goLive, style = MaterialTheme.typography.headlineSmall)
                if (permissionNotice != null) {
                    Text(
                        text = permissionNotice ?: "",
                        style = MaterialTheme.typography.labelMedium,
                        color = GoldTertiary
                    )
                }
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text(strings.liveTitleHint) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("live_title_input")
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("Music", "Dance", "Gaming", "Talk").forEach { cat ->
                        FilterChip(selected = category == cat, onClick = { category = cat }, label = { Text(cat) })
                    }
                }
                Button(
                    onClick = {
                        if (title.isNotBlank()) {
                            onStartLiveStream(title, category)
                            showGoLiveSheet = false
                        }
                    },
                    enabled = title.isNotBlank(),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(52.dp)
                        .testTag("confirm_start_live_button")
                ) {
                    Icon(Icons.Default.LiveTv, null)
                    Spacer(Modifier.width(8.dp))
                    Text(strings.startBroadcast)
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}

@Composable
private fun LiveRoomExperience(
    stream: LiveStream,
    messages: List<LiveMessage>,
    isHost: Boolean,
    walletBalanceUsd: Double,
    strings: AppStrings,
    onClose: () -> Unit,
    onEndBroadcast: () -> Unit,
    onSendMessage: (String) -> Unit,
    onSendGift: (VirtualGift) -> Unit
) {
    var chatInput by remember { mutableStateOf("") }
    var showGiftTray by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0A0C12))
    ) {
        Image(
            painter = painterResource(id = R.drawable.img_live_stage),
            contentDescription = stream.title,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize()
        )
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        listOf(Color(0x880B0D14), Color.Transparent, Color(0xDD0B0D14))
                    )
                )
        )

        // Top Bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(
                color = Color(0x990B0D14),
                shape = RoundedCornerShape(50)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    CreatorAvatar(name = stream.hostName, avatarUrl = null, size = 32.dp, isLiveRing = true)
                    Spacer(Modifier.width(8.dp))
                    Column {
                        Text(stream.hostName, style = MaterialTheme.typography.labelLarge, color = Color.White)
                        Text(
                            "👁 ${stream.viewerCount} • 🎁 $${"%.2f".format(stream.giftsTotalUsd)}",
                            style = MaterialTheme.typography.labelSmall,
                            color = GoldTertiary
                        )
                    }
                }
            }
            Spacer(Modifier.weight(1f))
            if (isHost && stream.status == "LIVE") {
                Button(
                    onClick = onEndBroadcast,
                    colors = ButtonDefaults.buttonColors(containerColor = CoralPrimary),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                ) {
                    Text(strings.endBroadcast, style = MaterialTheme.typography.labelMedium)
                }
                Spacer(Modifier.width(6.dp))
            }
            IconButton(
                onClick = onClose,
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(Color(0x880B0D14))
            ) {
                Icon(Icons.Default.Close, contentDescription = "Close Live", tint = Color.White)
            }
        }

        // Bottom Chat & Gift Overlay
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(190.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                items(messages, key = { it.id }) { msg ->
                    Surface(
                        color = if (msg.gift) GoldTertiary.copy(alpha = 0.25f) else Color(0x880B0D14),
                        shape = RoundedCornerShape(14.dp)
                    ) {
                        Row(modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)) {
                            Text(
                                text = "${msg.senderName}: ",
                                style = MaterialTheme.typography.labelLarge,
                                color = if (msg.gift) GoldTertiary else CyanSecondary
                            )
                            Text(
                                text = msg.text,
                                style = MaterialTheme.typography.bodyMedium,
                                color = Color.White
                            )
                        }
                    }
                }
            }

            AnimatedVisibility(visible = showGiftTray) {
                Surface(
                    color = Color(0xEE141824),
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(strings.sendGift, style = MaterialTheme.typography.titleMedium, color = Color.White)
                            Text(
                                text = "Wallet: $${"%.2f".format(walletBalanceUsd)}",
                                style = MaterialTheme.typography.labelMedium,
                                color = GoldTertiary
                            )
                        }
                        Spacer(Modifier.height(8.dp))
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            items(GiftCatalog.gifts, key = { it.id }) { gift ->
                                Surface(
                                    color = Color(0xFF1F2638),
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(14.dp))
                                        .clickable { onSendGift(gift) }
                                        .testTag("gift_item_${gift.id}")
                                ) {
                                    Column(
                                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally
                                    ) {
                                        Text(gift.emoji, style = MaterialTheme.typography.headlineSmall)
                                        Text(gift.name, style = MaterialTheme.typography.labelSmall, color = Color.White)
                                        Text("$${"%.2f".format(gift.priceUsd)}", style = MaterialTheme.typography.labelMedium, color = GoldTertiary)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = chatInput,
                    onValueChange = { chatInput = it },
                    placeholder = { Text(strings.sendMessageHint, color = Color(0xFFB7C0D6)) },
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                IconButton(
                    onClick = {
                        if (chatInput.isNotBlank()) {
                            onSendMessage(chatInput)
                            chatInput = ""
                        }
                    },
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .background(CyanSecondary)
                ) {
                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send", tint = Color(0xFF002026))
                }
                IconButton(
                    onClick = { showGiftTray = !showGiftTray },
                    modifier = Modifier
                        .size(48.dp)
                        .clip(CircleShape)
                        .background(GoldTertiary)
                        .testTag("toggle_gift_tray_button")
                ) {
                    Icon(Icons.Default.CardGiftcard, contentDescription = strings.sendGift, tint = Color(0xFF261A00))
                }
            }
        }
    }
}
