package com.example

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.LiveTv
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.MonetizationOn
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.LiveTv
import androidx.compose.material.icons.outlined.MonetizationOn
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.credentials.CredentialManager
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.example.data.local.TalentLocalDatabase
import com.example.data.local.UserPreferences
import com.example.data.model.AppNotification
import com.example.data.model.UiState
import com.example.data.remote.TalentRepository
import com.example.i18n.stringsFor
import com.example.ui.TalentViewModel
import com.example.ui.auth.AuthScreen
import com.example.ui.auth.CreateAccountOnboardingScreen
import com.example.ui.auth.signOutUser
import com.example.ui.screens.ChatScreen
import com.example.ui.screens.FeedScreen
import com.example.ui.screens.LiveScreen
import com.example.ui.screens.ProfileScreen
import com.example.ui.screens.StudioScreen
import com.example.ui.theme.AmberWarning
import com.example.ui.theme.CoralPrimary
import com.example.ui.theme.CyanSecondary
import com.example.ui.theme.TalentUnboundTheme
import com.example.util.NotificationHelper
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        NotificationHelper.ensureChannel(this)
        setContent {
            AppRoot()
        }
    }
}

@Composable
fun AppRoot() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val prefs = remember(context) { UserPreferences(context) }
    val currentLanguage by prefs.languageFlow.collectAsStateWithLifecycle(initialValue = com.example.i18n.AppLanguage.SW)
    val darkTheme by prefs.darkThemeFlow.collectAsStateWithLifecycle(initialValue = true)

    val firebaseReady = remember(context) {
        FirebaseApp.getApps(context).isNotEmpty() || FirebaseApp.initializeApp(context) != null
    }
    if (!firebaseReady) {
        TalentUnboundTheme(darkTheme = darkTheme) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(MaterialTheme.colorScheme.background)
                    .padding(24.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = "Talent Unbound",
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.Bold,
                        color = CoralPrimary
                    )
                    Text(
                        text = "Firebase config (google-services.json) is missing in this build. Add GOOGLE_SERVICES_JSON in GitHub Actions Secrets or include app/google-services.json before building the APK.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
        return
    }

    var currentUser by remember { mutableStateOf(Firebase.auth.currentUser) }
    var openOnboardingWizard by remember { mutableStateOf(false) }

    DisposableEffect(Unit) {
        val listener = FirebaseAuth.AuthStateListener { auth ->
            currentUser = auth.currentUser
        }
        Firebase.auth.addAuthStateListener(listener)
        onDispose { Firebase.auth.removeAuthStateListener(listener) }
    }

    TalentUnboundTheme(darkTheme = darkTheme) {
        val user = currentUser
        if (user == null) {
            AuthScreen(
                currentLanguage = currentLanguage,
                onSelectLanguage = { lang -> scope.launch { prefs.setLanguage(lang) } },
                onCreateAccountRequest = { openOnboardingWizard = true },
                onAuthSuccess = { currentUser = Firebase.auth.currentUser }
            )
        } else {
            val uid = user.uid
            key(uid) {
                AuthenticatedApp(
                    currentUserId = uid,
                    currentUserEmail = user.email,
                    currentUserName = user.displayName,
                    currentUserPhoto = user.photoUrl?.toString(),
                    forceOnboarding = openOnboardingWizard,
                    onOnboardingShown = { openOnboardingWizard = false }
                )
            }
        }
    }
}

private data class NavTabItem(
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val tag: String
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AuthenticatedApp(
    currentUserId: String,
    currentUserEmail: String?,
    currentUserName: String?,
    currentUserPhoto: String?,
    forceOnboarding: Boolean = false,
    onOnboardingShown: () -> Unit = {}
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val credentialManager = remember(context) { CredentialManager.create(context) }

    val viewModel: TalentViewModel = viewModel(
        key = currentUserId,
        factory = viewModelFactory {
            initializer {
                val app = checkNotNull(this[APPLICATION_KEY]) {
                    "APPLICATION_KEY missing from CreationExtras"
                }
                val databaseId = app.getString(R.string.firestore_database_id)
                val db = FirebaseFirestore.getInstance(databaseId)
                val localDb = TalentLocalDatabase.getInstance(app)
                val dao = localDb.offlineDao()
                val repo = TalentRepository(db = db, offlineDao = dao)
                val prefs = UserPreferences(app)
                TalentViewModel(
                    appContext = app,
                    repository = repo,
                    offlineDao = dao,
                    preferences = prefs,
                    currentUserId = currentUserId,
                    currentUserEmail = currentUserEmail,
                    currentUserName = currentUserName,
                    currentUserPhoto = currentUserPhoto
                )
            }
        }
    )

    val language by viewModel.language.collectAsStateWithLifecycle()
    val darkTheme by viewModel.darkTheme.collectAsStateWithLifecycle()
    val onboardingDone by viewModel.onboardingDone.collectAsStateWithLifecycle()
    val userLocation by viewModel.userLocation.collectAsStateWithLifecycle()
    val userInterests by viewModel.userInterests.collectAsStateWithLifecycle()
    val handleCheckStatus by viewModel.handleCheckStatus.collectAsStateWithLifecycle()
    val isOnline by viewModel.isOnline.collectAsStateWithLifecycle()
    val statusMessage by viewModel.statusMessage.collectAsStateWithLifecycle()
    val twoFactorUnlocked by viewModel.twoFactorUnlocked.collectAsStateWithLifecycle()

    LaunchedEffect(forceOnboarding) {
        if (forceOnboarding) {
            viewModel.reopenOnboarding()
            onOnboardingShown()
        }
    }

    val postsState by viewModel.postsState.collectAsStateWithLifecycle()
    val profilesState by viewModel.profilesState.collectAsStateWithLifecycle()
    val privateAccountState by viewModel.privateAccountState.collectAsStateWithLifecycle()
    val notificationsState by viewModel.notificationsState.collectAsStateWithLifecycle()
    val transactionsState by viewModel.transactionsState.collectAsStateWithLifecycle()
    val liveStreamsState by viewModel.liveStreamsState.collectAsStateWithLifecycle()
    val conversationsState by viewModel.conversationsState.collectAsStateWithLifecycle()
    val adCampaignsState by viewModel.adCampaignsState.collectAsStateWithLifecycle()
    val reportsState by viewModel.reportsState.collectAsStateWithLifecycle()

    val activeComments by viewModel.activeComments.collectAsStateWithLifecycle()
    val activeLiveMessages by viewModel.activeLiveMessages.collectAsStateWithLifecycle()
    val activeChatMessages by viewModel.activeChatMessages.collectAsStateWithLifecycle()
    val savedOfflinePosts by viewModel.savedOfflinePosts.collectAsStateWithLifecycle()
    val cachedOfflinePosts by viewModel.cachedOfflinePosts.collectAsStateWithLifecycle()

    val strings = stringsFor(language)
    val snackbarHostState = remember { SnackbarHostState() }

    var selectedTab by rememberSaveable { mutableIntStateOf(0) }
    var activeLiveId by rememberSaveable { mutableStateOf<String?>(null) }
    var activeConvId by rememberSaveable { mutableStateOf<String?>(null) }
    var showNotificationsSheet by remember { mutableStateOf(false) }

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { }

    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    LaunchedEffect(statusMessage) {
        val msg = statusMessage
        if (msg != null) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearStatusMessage()
        }
    }

    val allProfiles = (profilesState as? UiState.Success)?.data ?: emptyList()
    val myProfile = remember(allProfiles, currentUserId) {
        allProfiles.firstOrNull { it.userId == currentUserId }
    }
    val privateAccount = (privateAccountState as? UiState.Success)?.data
    val blockedUids = privateAccount?.blockedUids ?: emptyList()
    val notifications = (notificationsState as? UiState.Success)?.data ?: emptyList()
    val unreadNotifications = notifications.count { !it.read }
    val allPosts = (postsState as? UiState.Success)?.data ?: emptyList()
    val myPosts = remember(allPosts, currentUserId) {
        allPosts.filter { it.authorId == currentUserId }
    }
    val liveStreams = (liveStreamsState as? UiState.Success)?.data ?: emptyList()

    if (!twoFactorUnlocked && privateAccount?.twoFactorEnabled == true) {
        TwoFactorChallengeScreen(
            onVerifyPin = { pin -> viewModel.verifyTwoFactorPin(pin, privateAccount.twoFactorPinHash) }
        )
        return
    }

    when (onboardingDone) {
        null -> {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(MaterialTheme.colorScheme.background),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator()
            }
            return
        }
        false -> {
            CreateAccountOnboardingScreen(
                language = language,
                initialName = myProfile?.displayName ?: currentUserName.orEmpty(),
                initialEmail = currentUserEmail.orEmpty(),
                initialPhotoUrl = myProfile?.avatarUrl ?: currentUserPhoto,
                handleCheckStatus = handleCheckStatus,
                onCheckHandle = viewModel::checkHandleAvailability,
                onClearHandleCheck = viewModel::clearHandleCheck,
                onCompleteAccount = viewModel::completeAccountOnboarding,
                onSkip = viewModel::skipOnboarding
            )
            return
        }
        true -> Unit
    }

    val navItems = listOf(
        NavTabItem(strings.tabFeed, Icons.Filled.Home, Icons.Outlined.Home, "nav_feed"),
        NavTabItem(strings.tabLive, Icons.Filled.LiveTv, Icons.Outlined.LiveTv, "nav_live"),
        NavTabItem(strings.tabChat, Icons.AutoMirrored.Filled.Chat, Icons.AutoMirrored.Outlined.Chat, "nav_chat"),
        NavTabItem(strings.tabStudio, Icons.Filled.MonetizationOn, Icons.Outlined.MonetizationOn, "nav_studio"),
        NavTabItem(strings.tabProfile, Icons.Filled.Person, Icons.Outlined.Person, "nav_profile")
    )

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val useRail = maxWidth >= 600.dp

        Scaffold(
            contentWindowInsets = WindowInsets.safeDrawing,
            snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
            topBar = {
                TopAppBar(
                    title = {
                        Column {
                            Text(
                                text = strings.appName,
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = MaterialTheme.colorScheme.surface
                    ),
                    actions = {
                        IconButton(
                            onClick = { showNotificationsSheet = true },
                            modifier = Modifier.testTag("notifications_bell_button")
                        ) {
                            BadgedBox(
                                badge = {
                                    if (unreadNotifications > 0) {
                                        Badge(containerColor = CoralPrimary) {
                                            Text(unreadNotifications.coerceAtMost(99).toString(), color = Color.White)
                                        }
                                    }
                                }
                            ) {
                                Icon(Icons.Default.Notifications, contentDescription = strings.notificationsTitle)
                            }
                        }
                    }
                )
            },
            bottomBar = {
                if (!useRail) {
                    NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                        navItems.forEachIndexed { index, item ->
                            NavigationBarItem(
                                selected = selectedTab == index,
                                onClick = { selectedTab = index },
                                icon = {
                                    Icon(
                                        imageVector = if (selectedTab == index) item.selectedIcon else item.unselectedIcon,
                                        contentDescription = item.label
                                    )
                                },
                                label = { Text(item.label, maxLines = 1) },
                                modifier = Modifier.testTag(item.tag)
                            )
                        }
                    }
                }
            }
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                if (useRail) {
                    NavigationRail(
                        containerColor = MaterialTheme.colorScheme.surface,
                        modifier = Modifier.fillMaxHeight()
                    ) {
                        Spacer(Modifier.height(12.dp))
                        navItems.forEachIndexed { index, item ->
                            NavigationRailItem(
                                selected = selectedTab == index,
                                onClick = { selectedTab = index },
                                icon = {
                                    Icon(
                                        imageVector = if (selectedTab == index) item.selectedIcon else item.unselectedIcon,
                                        contentDescription = item.label
                                    )
                                },
                                label = { Text(item.label, maxLines = 1) },
                                modifier = Modifier.testTag(item.tag)
                            )
                        }
                    }
                }

                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight(),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    AnimatedVisibility(visible = !isOnline) {
                        Surface(
                            color = AmberWarning.copy(alpha = 0.2f),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Default.WifiOff, contentDescription = null, tint = AmberWarning, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    text = strings.offlineBanner,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = AmberWarning
                                )
                            }
                        }
                    }

                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .widthIn(max = 760.dp)
                            .fillMaxWidth()
                    ) {
                        when (selectedTab) {
                            0 -> FeedScreen(
                                strings = strings,
                                currentUserId = currentUserId,
                                isOnline = isOnline,
                                postsState = postsState,
                                cachedOfflinePosts = cachedOfflinePosts,
                                liveStreams = liveStreams,
                                profiles = allProfiles,
                                blockedUids = blockedUids,
                                activeComments = activeComments,
                                onSelectPostForComments = viewModel::selectPostForComments,
                                onCreatePost = { caption, mediaType, mediaUrl, category, monetizedAd ->
                                    viewModel.createPost(myProfile, caption, mediaType, mediaUrl, category, monetizedAd)
                                },
                                onLikePost = viewModel::likePost,
                                onSharePost = viewModel::sharePost,
                                onAddComment = viewModel::addComment,
                                onSaveOffline = { post -> viewModel.toggleSaveOffline(post, saved = true) },
                                onFollowCreator = viewModel::followCreator,
                                onBlockUser = { targetUid -> viewModel.toggleBlockUser(targetUid, blockedUids) },
                                onReportPost = { postId, reason -> viewModel.submitReport("POST", postId, reason) },
                                onOpenLiveRoom = { streamId ->
                                    activeLiveId = streamId
                                    viewModel.selectLiveStream(streamId)
                                    selectedTab = 1
                                }
                            )

                            1 -> LiveScreen(
                                strings = strings,
                                currentUserId = currentUserId,
                                liveStreamsState = liveStreamsState,
                                activeStreamId = activeLiveId,
                                activeMessages = activeLiveMessages,
                                privateAccount = privateAccount,
                                blockedUids = blockedUids,
                                onSelectStream = { id ->
                                    activeLiveId = id
                                    viewModel.selectLiveStream(id)
                                },
                                onStartLiveStream = { title, cat ->
                                    viewModel.startLiveStream(myProfile, title, cat) { createdId ->
                                        activeLiveId = createdId
                                    }
                                },
                                onEndLiveStream = viewModel::endLiveStream,
                                onSendLiveMessage = viewModel::sendLiveMessage,
                                onSendGift = { stream, gift -> viewModel.sendVirtualGift(stream, gift, privateAccount) }
                            )

                            2 -> ChatScreen(
                                strings = strings,
                                currentUserId = currentUserId,
                                conversationsState = conversationsState,
                                profiles = allProfiles,
                                blockedUids = blockedUids,
                                activeConversationId = activeConvId,
                                activeMessages = activeChatMessages,
                                onSelectConversation = { id ->
                                    activeConvId = id
                                    viewModel.selectConversation(id)
                                },
                                onStartChatWith = { creator ->
                                    viewModel.startOrOpenChat(creator, myProfile) { convId ->
                                        activeConvId = convId
                                    }
                                },
                                onSendMessage = { conv, text -> viewModel.sendDirectMessage(conv, text) }
                            )

                            3 -> StudioScreen(
                                strings = strings,
                                isAdminUser = viewModel.isAdminUser,
                                myProfile = myProfile,
                                privateAccount = privateAccount,
                                myPosts = myPosts,
                                allProfiles = allProfiles,
                                campaignsState = adCampaignsState,
                                transactionsState = transactionsState,
                                reportsState = reportsState,
                                onDepositCard = viewModel::depositViaCard,
                                onCreateAdCampaign = { title, region, format, budget, postId ->
                                    viewModel.createAdCampaign(
                                        title = title,
                                        targetRegion = region,
                                        mediaFormat = format,
                                        dailyBudgetUsd = budget,
                                        postId = postId,
                                        adCreditUsd = privateAccount?.adCreditUsd ?: 0.0
                                    )
                                },
                                onToggleCampaign = viewModel::toggleCampaign,
                                onRequestPayout = { amt, method ->
                                    viewModel.requestPayout(amt, method, privateAccount?.totalEarningsUsd ?: 0.0)
                                },
                                onActivateMonetization = viewModel::activateMonetization,
                                onAdminVerifyCreator = viewModel::adminVerifyCreator,
                                onAdminResolveReport = viewModel::adminResolveReport
                            )

                            4 -> ProfileScreen(
                                strings = strings,
                                currentLanguage = language,
                                darkTheme = darkTheme,
                                myProfile = myProfile,
                                privateAccount = privateAccount,
                                myPosts = myPosts,
                                savedOfflinePosts = savedOfflinePosts,
                                allProfiles = allProfiles,
                                userLocation = userLocation,
                                userInterests = userInterests,
                                onSelectLanguage = viewModel::setLanguage,
                                onToggleDarkTheme = viewModel::setDarkTheme,
                                onUpdateProfile = viewModel::updateProfile,
                                onEnable2FA = viewModel::enableTwoFactorPin,
                                onDisable2FA = viewModel::disableTwoFactor,
                                onUpdateAlerts = viewModel::updateAlertPreferences,
                                onUnblockUser = { targetUid -> viewModel.toggleBlockUser(targetUid, blockedUids) },
                                onSignOut = {
                                    signOutUser(credentialManager, scope)
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    if (showNotificationsSheet) {
        ModalBottomSheet(onDismissRequest = { showNotificationsSheet = false }) {
            NotificationsSheetContent(
                title = strings.notificationsTitle,
                notifications = notifications,
                onMarkRead = viewModel::markNotificationRead
            )
        }
    }
}

@Composable
private fun NotificationsSheetContent(
    title: String,
    notifications: List<AppNotification>,
    onMarkRead: (String) -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 10.dp)
    ) {
        Text(title, style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(10.dp))
        if (notifications.isEmpty()) {
            Text(
                text = "No notifications yet.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(bottom = 24.dp)
            )
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(320.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(notifications, key = { it.id }) { notif ->
                    Surface(
                        color = if (notif.read) MaterialTheme.colorScheme.surfaceVariant else MaterialTheme.colorScheme.primaryContainer,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { if (!notif.read) onMarkRead(notif.id) }
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(notif.title, style = MaterialTheme.typography.titleMedium)
                                Text(notif.type, style = MaterialTheme.typography.labelSmall, color = CyanSecondary)
                            }
                            Spacer(Modifier.height(2.dp))
                            Text(notif.body, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(16.dp))
    }
}

@Composable
private fun TwoFactorChallengeScreen(onVerifyPin: (String) -> Boolean) {
    var pin by remember { mutableStateOf("") }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier.widthIn(max = 400.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Icon(Icons.Default.Lock, contentDescription = "2FA Lock", tint = CyanSecondary, modifier = Modifier.size(56.dp))
            Text("Two-Factor Verification", style = MaterialTheme.typography.headlineSmall)
            Text(
                text = "Enter your 2FA security PIN to unlock Talent Unbound.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            OutlinedTextField(
                value = pin,
                onValueChange = { pin = it.filter { c -> c.isDigit() }.take(6) },
                label = { Text("Security PIN") },
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Button(
                onClick = { onVerifyPin(pin) },
                enabled = pin.length >= 4,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
            ) {
                Text("Unlock")
            }
        }
    }
}
