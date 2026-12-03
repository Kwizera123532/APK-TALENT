package com.example.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.PlayCircleFilled
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.local.CachedPostEntity
import com.example.data.model.LiveStream
import com.example.data.model.PostComment
import com.example.data.model.PublicProfile
import com.example.data.model.SocialPost
import com.example.data.model.UiState
import com.example.i18n.AppStrings
import com.example.ui.components.CreatorAvatar
import com.example.ui.components.CreatorBadgesRow
import com.example.ui.components.PostMediaGraphic
import com.example.ui.components.formatCompactCount
import com.example.ui.theme.CoralPrimary
import com.example.ui.theme.CyanSecondary
import com.example.ui.theme.GoldTertiary

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FeedScreen(
    strings: AppStrings,
    currentUserId: String,
    isOnline: Boolean,
    postsState: UiState<List<SocialPost>>,
    cachedOfflinePosts: List<CachedPostEntity>,
    liveStreams: List<LiveStream>,
    profiles: List<PublicProfile>,
    blockedUids: List<String>,
    activeComments: List<PostComment>,
    onSelectPostForComments: (String?) -> Unit,
    onCreatePost: (caption: String, mediaType: String, mediaUrl: String?, category: String, monetizedAd: Boolean) -> Unit,
    onLikePost: (SocialPost) -> Unit,
    onSharePost: (SocialPost) -> Unit,
    onAddComment: (SocialPost, String) -> Unit,
    onSaveOffline: (SocialPost) -> Unit,
    onFollowCreator: (String) -> Unit,
    onBlockUser: (String) -> Unit,
    onReportPost: (String, String) -> Unit,
    onOpenLiveRoom: (String) -> Unit
) {
    val context = LocalContext.current
    var reelsMode by remember { mutableStateOf(false) }
    var showCreateSheet by remember { mutableStateOf(false) }
    var commentTargetPost by remember { mutableStateOf<SocialPost?>(null) }
    var reportTargetPost by remember { mutableStateOf<SocialPost?>(null) }

    val profileById = remember(profiles) { profiles.associateBy { it.userId } }
    val activeLives = remember(liveStreams, blockedUids) {
        liveStreams.filter { it.status == "LIVE" && it.hostId !in blockedUids }
    }

    val posts: List<SocialPost> = remember(postsState, cachedOfflinePosts, isOnline, blockedUids) {
        val raw = when (postsState) {
            is UiState.Success -> postsState.data
            else -> if (!isOnline) {
                cachedOfflinePosts.map {
                    SocialPost(
                        id = it.postId,
                        authorId = it.authorId,
                        authorName = it.authorName,
                        authorHandle = it.authorHandle,
                        caption = it.caption,
                        mediaType = it.mediaType,
                        mediaUrl = it.mediaUrl,
                        localDrawableKey = it.localDrawableKey,
                        category = it.category,
                        likesCount = it.likesCount,
                        commentsCount = it.commentsCount,
                        viewsCount = it.viewsCount,
                        sharesCount = it.sharesCount
                    )
                }
            } else emptyList()
        }
        raw.filter { it.authorId !in blockedUids }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Top Mode Switcher: Social Feed vs For You Reels
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                FilterChip(
                    selected = !reelsMode,
                    onClick = { reelsMode = false },
                    label = { Text(strings.feedModeSocial) },
                    modifier = Modifier.testTag("feed_mode_social_chip")
                )
                FilterChip(
                    selected = reelsMode,
                    onClick = { reelsMode = true },
                    label = { Text(strings.feedModeReels) },
                    modifier = Modifier.testTag("feed_mode_reels_chip")
                )
                Spacer(Modifier.weight(1f))
                Button(
                    onClick = { showCreateSheet = true },
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                    shape = RoundedCornerShape(50),
                    modifier = Modifier.testTag("create_post_top_button")
                ) {
                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(strings.publishPost, style = MaterialTheme.typography.labelLarge)
                }
            }

            if (postsState is UiState.Loading && posts.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            } else if (reelsMode && posts.isNotEmpty()) {
                val pagerState = rememberPagerState(pageCount = { posts.size })
                VerticalPager(
                    state = pagerState,
                    modifier = Modifier.fillMaxSize()
                ) { page ->
                    val post = posts[page]
                    val authorProfile = profileById[post.authorId]
                    TalentReelPage(
                        post = post,
                        authorVerified = authorProfile?.verified == true,
                        authorMonetized = authorProfile?.monetized == true || post.monetizedAd,
                        strings = strings,
                        isOwnPost = post.authorId == currentUserId,
                        onLike = { onLikePost(post) },
                        onComment = {
                            commentTargetPost = post
                            onSelectPostForComments(post.id)
                        },
                        onShare = {
                            onSharePost(post)
                            sharePostIntent(context, post)
                        },
                        onFollow = { onFollowCreator(post.authorId) }
                    )
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = 88.dp)
                ) {
                    // Live Now Strip
                    if (activeLives.isNotEmpty()) {
                        item {
                            Column(modifier = Modifier.padding(vertical = 6.dp)) {
                                Text(
                                    text = strings.liveNow,
                                    style = MaterialTheme.typography.titleMedium,
                                    color = MaterialTheme.colorScheme.onBackground,
                                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)
                                )
                                LazyRow(
                                    contentPadding = PaddingValues(horizontal = 16.dp),
                                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                                ) {
                                    items(activeLives, key = { it.id }) { stream ->
                                        Column(
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                            modifier = Modifier
                                                .width(76.dp)
                                                .clip(RoundedCornerShape(14.dp))
                                                .clickable { onOpenLiveRoom(stream.id) }
                                                .padding(4.dp)
                                        ) {
                                            Box(contentAlignment = Alignment.BottomCenter) {
                                                CreatorAvatar(
                                                    name = stream.hostName,
                                                    avatarUrl = profileById[stream.hostId]?.avatarUrl,
                                                    size = 56.dp,
                                                    isLiveRing = true
                                                )
                                                Surface(
                                                    color = CoralPrimary,
                                                    shape = RoundedCornerShape(6.dp)
                                                ) {
                                                    Text(
                                                        text = "LIVE",
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = Color.White,
                                                        fontWeight = FontWeight.Bold,
                                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp)
                                                    )
                                                }
                                            }
                                            Spacer(Modifier.height(4.dp))
                                            Text(
                                                text = stream.hostName,
                                                style = MaterialTheme.typography.labelSmall,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Quick Post Composer Card
                    item {
                        Card(
                            shape = RoundedCornerShape(20.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 8.dp)
                                .clickable { showCreateSheet = true }
                                .testTag("quick_composer_card")
                        ) {
                            Row(
                                modifier = Modifier.padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                CreatorAvatar(
                                    name = profileById[currentUserId]?.displayName ?: "Me",
                                    avatarUrl = profileById[currentUserId]?.avatarUrl,
                                    size = 40.dp
                                )
                                Spacer(Modifier.width(12.dp))
                                Text(
                                    text = strings.postPlaceholder,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.weight(1f)
                                )
                                Icon(
                                    imageVector = Icons.Default.PhotoLibrary,
                                    contentDescription = strings.pickPhotoOrVideo,
                                    tint = CyanSecondary
                                )
                            }
                        }
                    }

                    items(posts, key = { it.id }) { post ->
                        val authorProfile = profileById[post.authorId]
                        SocialPostCard(
                            post = post,
                            authorProfile = authorProfile,
                            strings = strings,
                            isOwnPost = post.authorId == currentUserId,
                            onLike = { onLikePost(post) },
                            onComment = {
                                commentTargetPost = post
                                onSelectPostForComments(post.id)
                            },
                            onShare = {
                                onSharePost(post)
                                sharePostIntent(context, post)
                            },
                            onSaveOffline = { onSaveOffline(post) },
                            onFollow = { onFollowCreator(post.authorId) },
                            onBlock = { onBlockUser(post.authorId) },
                            onReport = { reportTargetPost = post }
                        )
                    }
                }
            }
        }

        if (!reelsMode) {
            FloatingActionButton(
                onClick = { showCreateSheet = true },
                containerColor = MaterialTheme.colorScheme.primary,
                contentColor = Color.White,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(16.dp)
                    .testTag("create_post_fab")
            ) {
                Icon(Icons.Default.Add, contentDescription = strings.createPost)
            }
        }
    }

    if (showCreateSheet) {
        CreatePostModalSheet(
            strings = strings,
            onDismiss = { showCreateSheet = false },
            onPublish = { caption, mediaType, uriString, category, monetizedAd ->
                onCreatePost(caption, mediaType, uriString, category, monetizedAd)
                showCreateSheet = false
            }
        )
    }

    commentTargetPost?.let { target ->
        ModalBottomSheet(
            onDismissRequest = {
                commentTargetPost = null
                onSelectPostForComments(null)
            }
        ) {
            CommentsSheetContent(
                post = target,
                comments = activeComments,
                strings = strings,
                onSendComment = { text -> onAddComment(target, text) }
            )
        }
    }

    reportTargetPost?.let { target ->
        var reason by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { reportTargetPost = null },
            title = { Text(strings.reportContent) },
            text = {
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("Reason") },
                    modifier = Modifier.fillMaxWidth()
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (reason.trim().length >= 3) {
                            onReportPost(target.id, reason)
                            reportTargetPost = null
                        }
                    }
                ) { Text("Submit") }
            },
            dismissButton = {
                TextButton(onClick = { reportTargetPost = null }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun SocialPostCard(
    post: SocialPost,
    authorProfile: PublicProfile?,
    strings: AppStrings,
    isOwnPost: Boolean,
    onLike: () -> Unit,
    onComment: () -> Unit,
    onShare: () -> Unit,
    onSaveOffline: () -> Unit,
    onFollow: () -> Unit,
    onBlock: () -> Unit,
    onReport: () -> Unit
) {
    var menuExpanded by remember { mutableStateOf(false) }

    Card(
        shape = RoundedCornerShape(22.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp)
            .testTag("post_card_${post.id}")
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CreatorAvatar(
                    name = post.authorName,
                    avatarUrl = authorProfile?.avatarUrl ?: post.authorAvatar,
                    size = 42.dp
                )
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = post.authorName,
                            style = MaterialTheme.typography.titleMedium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        CreatorBadgesRow(
                            verified = authorProfile?.verified == true,
                            monetized = authorProfile?.monetized == true || post.monetizedAd
                        )
                    }
                    Text(
                        text = "${post.authorHandle} • ${post.category}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                if (!isOwnPost) {
                    TextButton(onClick = onFollow) {
                        Text(strings.follow, color = MaterialTheme.colorScheme.secondary)
                    }
                }

                Box {
                    IconButton(onClick = { menuExpanded = true }) {
                        Icon(Icons.Default.MoreVert, contentDescription = "Options")
                    }
                    DropdownMenu(expanded = menuExpanded, onDismissRequest = { menuExpanded = false }) {
                        DropdownMenuItem(
                            text = { Text(strings.saveOffline) },
                            leadingIcon = { Icon(Icons.Default.Bookmark, null) },
                            onClick = {
                                menuExpanded = false
                                onSaveOffline()
                            }
                        )
                        if (!isOwnPost) {
                            DropdownMenuItem(
                                text = { Text(strings.blockUser) },
                                leadingIcon = { Icon(Icons.Default.Block, null) },
                                onClick = {
                                    menuExpanded = false
                                    onBlock()
                                }
                            )
                            DropdownMenuItem(
                                text = { Text(strings.reportContent) },
                                leadingIcon = { Icon(Icons.Default.Flag, null) },
                                onClick = {
                                    menuExpanded = false
                                    onReport()
                                }
                            )
                        }
                    }
                }
            }

            if (post.sponsored || post.boosted || post.monetizedAd) {
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (post.sponsored || post.boosted) {
                        Surface(
                            color = GoldTertiary.copy(alpha = 0.16f),
                            shape = RoundedCornerShape(8.dp)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Default.Campaign, null, tint = GoldTertiary, modifier = Modifier.size(14.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(strings.sponsoredLabel, style = MaterialTheme.typography.labelSmall, color = GoldTertiary)
                            }
                        }
                    }
                    if (post.monetizedAd) {
                        Surface(
                            color = CyanSecondary.copy(alpha = 0.14f),
                            shape = RoundedCornerShape(8.dp)
                        ) {
                            Text(
                                text = strings.monetizedAdLabel,
                                style = MaterialTheme.typography.labelSmall,
                                color = CyanSecondary,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(10.dp))
            Text(
                text = post.caption,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface
            )

            if (!post.mediaUrl.isNullOrBlank() || !post.localDrawableKey.isNullOrBlank()) {
                Spacer(Modifier.height(12.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(230.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                ) {
                    PostMediaGraphic(
                        mediaUrl = post.mediaUrl,
                        localDrawableKey = post.localDrawableKey,
                        contentDescription = post.caption,
                        modifier = Modifier.fillMaxSize()
                    )
                    if (post.mediaType == "VIDEO") {
                        Box(
                            modifier = Modifier
                                .align(Alignment.Center)
                                .size(54.dp)
                                .clip(CircleShape)
                                .background(Color(0x880B0D14)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Default.PlayCircleFilled,
                                contentDescription = "Video",
                                tint = Color.White,
                                modifier = Modifier.size(38.dp)
                            )
                        }
                    }
                    Surface(
                        color = Color(0xAA0B0D14),
                        shape = RoundedCornerShape(50),
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .padding(10.dp)
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.Visibility, null, tint = Color.White, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(
                                text = "${formatCompactCount(post.viewsCount)} ${strings.viewsLabel}",
                                style = MaterialTheme.typography.labelSmall,
                                color = Color.White
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(10.dp))
            // Action row (48dp minimum touch targets)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton(
                    onClick = onLike,
                    modifier = Modifier.testTag("like_button_${post.id}")
                ) {
                    Icon(Icons.Default.FavoriteBorder, contentDescription = strings.likesLabel, tint = CoralPrimary)
                    Spacer(Modifier.width(6.dp))
                    Text(formatCompactCount(post.likesCount), color = MaterialTheme.colorScheme.onSurface)
                }
                TextButton(
                    onClick = onComment,
                    modifier = Modifier.testTag("comment_button_${post.id}")
                ) {
                    Icon(Icons.Default.ChatBubbleOutline, contentDescription = strings.commentsLabel, tint = CyanSecondary)
                    Spacer(Modifier.width(6.dp))
                    Text(formatCompactCount(post.commentsCount), color = MaterialTheme.colorScheme.onSurface)
                }
                TextButton(
                    onClick = onShare,
                    modifier = Modifier.testTag("share_button_${post.id}")
                ) {
                    Icon(Icons.Default.Share, contentDescription = strings.shareLabel, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.width(6.dp))
                    Text(formatCompactCount(post.sharesCount), color = MaterialTheme.colorScheme.onSurface)
                }
            }
        }
    }
}

@Composable
private fun TalentReelPage(
    post: SocialPost,
    authorVerified: Boolean,
    authorMonetized: Boolean,
    strings: AppStrings,
    isOwnPost: Boolean,
    onLike: () -> Unit,
    onComment: () -> Unit,
    onShare: () -> Unit,
    onFollow: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 12.dp, vertical = 8.dp)
            .clip(RoundedCornerShape(26.dp))
            .background(Color(0xFF0E121D))
    ) {
        if (!post.mediaUrl.isNullOrBlank() || !post.localDrawableKey.isNullOrBlank()) {
            PostMediaGraphic(
                mediaUrl = post.mediaUrl,
                localDrawableKey = post.localDrawableKey,
                contentDescription = post.caption,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Image(
                painter = painterResource(id = R.drawable.img_hero_creator),
                contentDescription = post.caption,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        }

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        listOf(Color(0x33000000), Color.Transparent, Color(0xCC0B0D14))
                    )
                )
        )

        // Right-side Reels action rail
        Column(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            IconButton(
                onClick = onLike,
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(Color(0x66000000))
            ) {
                Icon(Icons.Default.Favorite, contentDescription = strings.likesLabel, tint = CoralPrimary)
            }
            Text(formatCompactCount(post.likesCount), color = Color.White, style = MaterialTheme.typography.labelMedium)

            IconButton(
                onClick = onComment,
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(Color(0x66000000))
            ) {
                Icon(Icons.Default.ChatBubbleOutline, contentDescription = strings.commentsLabel, tint = Color.White)
            }
            Text(formatCompactCount(post.commentsCount), color = Color.White, style = MaterialTheme.typography.labelMedium)

            IconButton(
                onClick = onShare,
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(Color(0x66000000))
            ) {
                Icon(Icons.Default.Share, contentDescription = strings.shareLabel, tint = CyanSecondary)
            }
            Text(formatCompactCount(post.sharesCount), color = Color.White, style = MaterialTheme.typography.labelMedium)
        }

        // Bottom-left creator & caption
        Column(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(start = 16.dp, end = 80.dp, bottom = 20.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = post.authorHandle,
                    style = MaterialTheme.typography.titleMedium,
                    color = Color.White,
                    fontWeight = FontWeight.Bold
                )
                CreatorBadgesRow(verified = authorVerified, monetized = authorMonetized)
                if (!isOwnPost) {
                    Spacer(Modifier.width(10.dp))
                    OutlinedButton(
                        onClick = onFollow,
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White)
                    ) {
                        Text(strings.follow, style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
            Spacer(Modifier.height(6.dp))
            Text(
                text = post.caption,
                style = MaterialTheme.typography.bodyMedium,
                color = Color(0xFFE9EEF8),
                maxLines = 3,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = "👁 ${formatCompactCount(post.viewsCount)} ${strings.viewsLabel} • ${strings.monetizedAdLabel}",
                style = MaterialTheme.typography.labelSmall,
                color = GoldTertiary
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CreatePostModalSheet(
    strings: AppStrings,
    onDismiss: () -> Unit,
    onPublish: (caption: String, mediaType: String, mediaUrl: String?, category: String, monetizedAd: Boolean) -> Unit
) {
    var caption by remember { mutableStateOf("") }
    var mediaType by remember { mutableStateOf("PHOTO") }
    var category by remember { mutableStateOf("Music") }
    var pickedUri by remember { mutableStateOf<Uri?>(null) }
    var monetizedAd by remember { mutableStateOf(true) }

    val mediaPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) pickedUri = uri
    }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(strings.createPost, style = MaterialTheme.typography.headlineSmall)

            OutlinedTextField(
                value = caption,
                onValueChange = { caption = it },
                label = { Text(strings.postPlaceholder) },
                minLines = 3,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("create_post_caption_input")
            )

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("PHOTO", "VIDEO", "TEXT").forEach { type ->
                    FilterChip(
                        selected = mediaType == type,
                        onClick = { mediaType = type },
                        label = { Text(type) }
                    )
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("Music", "Dance", "Comedy", "Sports", "Tech").forEach { cat ->
                    FilterChip(
                        selected = category == cat,
                        onClick = { category = cat },
                        label = { Text(cat) }
                    )
                }
            }

            if (mediaType != "TEXT") {
                OutlinedButton(
                    onClick = {
                        mediaPicker.launch(
                            PickVisualMediaRequest(
                                if (mediaType == "VIDEO") {
                                    ActivityResultContracts.PickVisualMedia.VideoOnly
                                } else {
                                    ActivityResultContracts.PickVisualMedia.ImageOnly
                                }
                            )
                        )
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.PhotoLibrary, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(if (pickedUri != null) "Media Selected ✓" else strings.pickPhotoOrVideo)
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = monetizedAd, onCheckedChange = { monetizedAd = it })
                Text(strings.monetizedAdLabel, style = MaterialTheme.typography.bodyMedium)
            }

            Button(
                onClick = {
                    if (caption.isNotBlank()) {
                        onPublish(caption, mediaType, pickedUri?.toString(), category, monetizedAd)
                    }
                },
                enabled = caption.isNotBlank(),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
                    .testTag("publish_post_confirm_button")
            ) {
                Text(strings.publishPost)
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
private fun CommentsSheetContent(
    post: SocialPost,
    comments: List<PostComment>,
    strings: AppStrings,
    onSendComment: (String) -> Unit
) {
    var commentText by remember { mutableStateOf("") }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 10.dp)
    ) {
        Text("${strings.commentsLabel} (${comments.size})", style = MaterialTheme.typography.titleLarge)
        Spacer(Modifier.height(10.dp))
        LazyColumn(
            modifier = Modifier
                .fillMaxWidth()
                .height(260.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(comments, key = { it.id }) { comment ->
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(10.dp)) {
                        Text(comment.authorName, style = MaterialTheme.typography.labelLarge, color = CyanSecondary)
                        Text(comment.text, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = commentText,
                onValueChange = { commentText = it },
                placeholder = { Text(strings.sendMessageHint) },
                modifier = Modifier.weight(1f)
            )
            Spacer(Modifier.width(8.dp))
            IconButton(
                onClick = {
                    if (commentText.isNotBlank()) {
                        onSendComment(commentText)
                        commentText = ""
                    }
                },
                modifier = Modifier.size(48.dp)
            ) {
                Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send Comment", tint = CoralPrimary)
            }
        }
        Spacer(Modifier.height(16.dp))
    }
}

private fun sharePostIntent(context: android.content.Context, post: SocialPost) {
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, "${post.authorName} (${post.authorHandle}) on Talent Unbound:\n${post.caption}")
    }
    context.startActivity(Intent.createChooser(intent, "Share via"))
}
