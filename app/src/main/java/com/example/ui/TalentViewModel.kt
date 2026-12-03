package com.example.ui

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.local.CachedPostEntity
import com.example.data.local.OfflineDao
import com.example.data.local.UserPreferences
import com.example.data.model.AdCampaign
import com.example.data.model.AppNotification
import com.example.data.model.ChatMessage
import com.example.data.model.Conversation
import com.example.data.model.LiveMessage
import com.example.data.model.LiveStream
import com.example.data.model.ModerationReport
import com.example.data.model.PostComment
import com.example.data.model.PrivateAccount
import com.example.data.model.PublicProfile
import com.example.data.model.SocialPost
import com.example.data.model.UiState
import com.example.data.model.VirtualGift
import com.example.data.model.WalletTransaction
import com.example.data.remote.TalentRepository
import com.example.i18n.AppLanguage
import com.example.util.NotificationHelper
import com.example.util.SecurityUtils
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

@OptIn(ExperimentalCoroutinesApi::class)
class TalentViewModel(
    private val appContext: Context,
    private val repository: TalentRepository,
    private val offlineDao: OfflineDao,
    private val preferences: UserPreferences,
    val currentUserId: String,
    val currentUserEmail: String?,
    val currentUserName: String?,
    val currentUserPhoto: String?
) : ViewModel() {

    private companion object {
        const val TAG = "TalentVM"
        const val STOP_TIMEOUT_MILLIS = 5000L
        const val ADMIN_EMAIL = "sebastien@grseirefugeesports.org"
    }

    val isAdminUser: Boolean = currentUserEmail.equals(ADMIN_EMAIL, ignoreCase = true)

    private val _isOnline = MutableStateFlow(checkCurrentlyOnline())
    val isOnline: StateFlow<Boolean> = _isOnline.asStateFlow()

    private val _statusMessage = MutableStateFlow<String?>(null)
    val statusMessage: StateFlow<String?> = _statusMessage.asStateFlow()

    private val _twoFactorUnlocked = MutableStateFlow(true)
    val twoFactorUnlocked: StateFlow<Boolean> = _twoFactorUnlocked.asStateFlow()
    private var initialPinGateChecked = false

    private val _activePostIdForComments = MutableStateFlow<String?>(null)
    private val _activeLiveStreamId = MutableStateFlow<String?>(null)
    private val _activeConversationId = MutableStateFlow<String?>(null)

    private var lastNotifiedId: String? = null

    val language: StateFlow<AppLanguage> = preferences.languageFlow
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), AppLanguage.SW)

    val darkTheme: StateFlow<Boolean> = preferences.darkThemeFlow
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), true)

    val onboardingDone: StateFlow<Boolean?> = preferences.onboardingDoneFlow(currentUserId)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), null)

    val userLocation: StateFlow<String> = preferences.locationFlow(currentUserId)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), "")

    val userInterests: StateFlow<List<String>> = preferences.interestsFlow(currentUserId)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), emptyList())

    private val _handleCheckStatus = MutableStateFlow<Pair<String, Boolean?>?>(null)
    val handleCheckStatus: StateFlow<Pair<String, Boolean?>?> = _handleCheckStatus.asStateFlow()

    val postsState: StateFlow<UiState<List<SocialPost>>> = repository.observePublicPosts(currentUserId)
        .toUiStateFlow("posts")

    val profilesState: StateFlow<UiState<List<PublicProfile>>> = repository.observePublicProfiles(currentUserId)
        .toUiStateFlow("profiles")

    val privateAccountState: StateFlow<UiState<PrivateAccount?>> = repository.observeMyPrivateAccount(currentUserId)
        .map<PrivateAccount?, UiState<PrivateAccount?>> { acct ->
            if (!initialPinGateChecked && acct != null) {
                initialPinGateChecked = true
                if (acct.twoFactorEnabled && !acct.twoFactorPinHash.isNullOrBlank()) {
                    _twoFactorUnlocked.value = false
                }
            }
            UiState.Success(acct)
        }
        .catch { error -> emit(handleFlowError(error, "privateAccount")) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), UiState.Loading)

    val notificationsState: StateFlow<UiState<List<AppNotification>>> = repository.observeNotifications(currentUserId)
        .map<List<AppNotification>, UiState<List<AppNotification>>> { list ->
            val newestUnread = list.firstOrNull { !it.read }
            if (newestUnread != null && newestUnread.id != lastNotifiedId) {
                lastNotifiedId = newestUnread.id
                NotificationHelper.showLocalNotification(appContext, newestUnread.title, newestUnread.body)
            }
            UiState.Success(list)
        }
        .catch { error -> emit(handleFlowError(error, "notifications")) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), UiState.Loading)

    val transactionsState: StateFlow<UiState<List<WalletTransaction>>> = repository.observeTransactions(currentUserId)
        .toUiStateFlow("transactions")

    val liveStreamsState: StateFlow<UiState<List<LiveStream>>> = repository.observeLiveStreams(currentUserId)
        .toUiStateFlow("liveStreams")

    val conversationsState: StateFlow<UiState<List<Conversation>>> = repository.observeConversations(currentUserId)
        .toUiStateFlow("conversations")

    val adCampaignsState: StateFlow<UiState<List<AdCampaign>>> = repository.observeAdCampaigns(currentUserId)
        .toUiStateFlow("adCampaigns")

    val reportsState: StateFlow<UiState<List<ModerationReport>>> = repository.observeReports(currentUserId, isAdminUser)
        .toUiStateFlow("reports")

    val activeComments: StateFlow<List<PostComment>> = _activePostIdForComments
        .flatMapLatest { postId ->
            if (postId.isNullOrBlank()) flowOf(emptyList())
            else repository.observePostComments(currentUserId, postId).catch { emit(emptyList()) }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), emptyList())

    val activeLiveMessages: StateFlow<List<LiveMessage>> = _activeLiveStreamId
        .flatMapLatest { streamId ->
            if (streamId.isNullOrBlank()) flowOf(emptyList())
            else repository.observeLiveMessages(currentUserId, streamId).catch { emit(emptyList()) }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), emptyList())

    val activeChatMessages: StateFlow<List<ChatMessage>> = _activeConversationId
        .flatMapLatest { convId ->
            if (convId.isNullOrBlank()) flowOf(emptyList())
            else repository.observeChatMessages(currentUserId, convId).catch { emit(emptyList()) }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), emptyList())

    val savedOfflinePosts: StateFlow<List<CachedPostEntity>> = offlineDao.observeSavedPosts()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), emptyList())

    val cachedOfflinePosts: StateFlow<List<CachedPostEntity>> = offlineDao.observeCachedPosts()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), emptyList())

    private val connectivityManager = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            _isOnline.value = true
        }
        override fun onLost(network: Network) {
            _isOnline.value = checkCurrentlyOnline()
        }
    }

    private val bootstrapJob = viewModelScope.launch {
        repository.bootstrapUserAccount(
            displayName = currentUserName,
            email = currentUserEmail,
            photoUrl = currentUserPhoto,
            preferredLanguage = language.value.code
        )
    }

    init {
        registerNetworkMonitor()
        bootstrapJob
    }

    private fun checkCurrentlyOnline(): Boolean {
        val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
        val active = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(active) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun registerNetworkMonitor() {
        try {
            val request = NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build()
            connectivityManager?.registerNetworkCallback(request, networkCallback)
        } catch (_: Exception) {
        }
    }

    override fun onCleared() {
        super.onCleared()
        try {
            connectivityManager?.unregisterNetworkCallback(networkCallback)
        } catch (_: Exception) {
        }
    }

    private fun <T> Flow<T>.toUiStateFlow(label: String): StateFlow<UiState<T>> =
        this.map<T, UiState<T>> { UiState.Success(it) }
            .catch { error -> emit(handleFlowError(error, label)) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), UiState.Loading)

    private fun handleFlowError(error: Throwable, label: String): UiState.Error {
        val firestoreError = generateSequence(error) { it.cause }
            .filterIsInstance<FirebaseFirestoreException>()
            .firstOrNull()
        if (firestoreError == null && error is CancellationException) throw error
        val rootError = firestoreError ?: error
        Log.w(TAG, "Error observing $label", rootError)
        return UiState.Error(rootError.localizedMessage ?: "Failed to load $label")
    }

    fun clearStatusMessage() {
        _statusMessage.value = null
    }

    fun setLanguage(lang: AppLanguage) {
        viewModelScope.launch {
            preferences.setLanguage(lang)
            repository.updateSecuritySettings(preferredLanguage = lang.code)
        }
    }

    fun setDarkTheme(dark: Boolean) {
        viewModelScope.launch { preferences.setDarkTheme(dark) }
    }

    fun checkHandleAvailability(rawHandle: String) {
        viewModelScope.launch {
            _handleCheckStatus.value = rawHandle to null
            val res = repository.checkHandleAvailability(rawHandle)
            _handleCheckStatus.value = rawHandle to res.getOrNull()
        }
    }

    fun clearHandleCheck() {
        _handleCheckStatus.value = null
    }

    fun completeAccountOnboarding(
        displayName: String,
        handle: String,
        bio: String,
        category: String,
        phone: String,
        avatarUrl: String?,
        pin: String?,
        birthDate: String? = null,
        gender: String? = null,
        location: String? = null,
        interests: List<String> = emptyList(),
        termsAccepted: Boolean = true
    ) {
        viewModelScope.launch {
            bootstrapJob.join()
            val profileRes = repository.updateProfile(displayName, handle, bio, category, avatarUrl)
            if (profileRes.isFailure) {
                _statusMessage.value = profileRes.exceptionOrNull()?.localizedMessage
                    ?: "Imeshindikana kuhifadhi wasifu. Tafadhali jaribu tena."
                return@launch
            }
            val cleanPin = pin?.takeIf { it.length >= 4 }
            if (phone.isNotBlank() || cleanPin != null) {
                repository.updateSecuritySettings(
                    twoFactorEnabled = if (cleanPin != null) true else null,
                    twoFactorPinHash = cleanPin?.let { SecurityUtils.hashPin(it) },
                    phone = phone.takeIf { it.isNotBlank() }
                )
            }
            preferences.savePersonalBasics(
                uid = currentUserId,
                birthDate = birthDate,
                gender = gender,
                location = location,
                interests = interests,
                termsAccepted = termsAccepted
            )
            preferences.setOnboardingDone(currentUserId, true)
            _statusMessage.value = "Akaunti yako imekamilika! Karibu Talent Unbound."
        }
    }

    fun skipOnboarding() {
        viewModelScope.launch {
            preferences.setOnboardingDone(currentUserId, true)
        }
    }

    fun reopenOnboarding() {
        viewModelScope.launch {
            preferences.setOnboardingDone(currentUserId, false)
        }
    }

    fun verifyTwoFactorPin(pin: String, storedHash: String?): Boolean {
        val ok = SecurityUtils.verifyPin(pin, storedHash)
        if (ok) {
            _twoFactorUnlocked.value = true
        } else {
            _statusMessage.value = "PIN si sahihi / Invalid 2FA PIN"
        }
        return ok
    }

    fun enableTwoFactorPin(pin: String, phone: String?) {
        viewModelScope.launch {
            val hash = SecurityUtils.hashPin(pin)
            val res = repository.updateSecuritySettings(
                twoFactorEnabled = true,
                twoFactorPinHash = hash,
                phone = phone?.takeIf { it.isNotBlank() }
            )
            _statusMessage.value = if (res.isSuccess) "2FA activated securely" else res.exceptionOrNull()?.localizedMessage
        }
    }

    fun disableTwoFactor() {
        viewModelScope.launch {
            val res = repository.updateSecuritySettings(twoFactorEnabled = false)
            _statusMessage.value = if (res.isSuccess) "2FA disabled" else res.exceptionOrNull()?.localizedMessage
        }
    }

    fun updateAlertPreferences(smsEnabled: Boolean, emailEnabled: Boolean, phone: String?) {
        viewModelScope.launch {
            val res = repository.updateSecuritySettings(
                smsAlertsEnabled = smsEnabled,
                emailAlertsEnabled = emailEnabled,
                phone = phone?.takeIf { it.isNotBlank() }
            )
            _statusMessage.value = if (res.isSuccess) "Notification preferences saved" else res.exceptionOrNull()?.localizedMessage
        }
    }

    fun selectPostForComments(postId: String?) {
        _activePostIdForComments.value = postId
    }

    fun selectLiveStream(streamId: String?) {
        _activeLiveStreamId.value = streamId
    }

    fun selectConversation(convId: String?) {
        _activeConversationId.value = convId
    }

    fun createPost(
        myProfile: PublicProfile?,
        caption: String,
        mediaType: String,
        mediaUrl: String?,
        category: String,
        monetizedAd: Boolean
    ) {
        viewModelScope.launch {
            val res = repository.createPost(
                authorName = myProfile?.displayName ?: currentUserName ?: "Creator",
                authorHandle = myProfile?.handle ?: "@creator",
                authorAvatar = myProfile?.avatarUrl ?: currentUserPhoto,
                caption = caption,
                mediaType = mediaType,
                mediaUrl = mediaUrl,
                category = category,
                monetizedAd = monetizedAd
            )
            _statusMessage.value = if (res.isSuccess) "Chapisho limechapishwa!" else res.exceptionOrNull()?.localizedMessage
        }
    }

    fun likePost(post: SocialPost) {
        viewModelScope.launch { repository.likePost(post) }
    }

    fun sharePost(post: SocialPost) {
        viewModelScope.launch { repository.recordPostShareOrView(post.id, post.authorId, isShare = true) }
    }

    fun addComment(post: SocialPost, text: String) {
        viewModelScope.launch {
            val res = repository.addComment(post, text)
            if (res.isFailure) _statusMessage.value = res.exceptionOrNull()?.localizedMessage
        }
    }

    fun toggleSaveOffline(post: SocialPost, saved: Boolean) {
        viewModelScope.launch {
            repository.toggleSavePostOffline(post, saved)
            _statusMessage.value = if (saved) "Saved for offline viewing" else "Removed from offline"
        }
    }

    fun followCreator(targetUid: String) {
        viewModelScope.launch {
            val res = repository.followCreator(targetUid)
            if (res.isSuccess) _statusMessage.value = "Following creator!"
        }
    }

    fun updateProfile(
        displayName: String,
        handle: String,
        bio: String,
        category: String,
        avatarUrl: String?,
        location: String? = null
    ) {
        viewModelScope.launch {
            val res = repository.updateProfile(displayName, handle, bio, category, avatarUrl)
            if (res.isSuccess && location != null) {
                preferences.savePersonalBasics(currentUserId, birthDate = null, gender = null, location = location)
            }
            _statusMessage.value = if (res.isSuccess) "Profile updated" else res.exceptionOrNull()?.localizedMessage
        }
    }

    fun startLiveStream(myProfile: PublicProfile?, title: String, category: String, onCreated: (String) -> Unit) {
        viewModelScope.launch {
            val res = repository.startLiveStream(
                hostName = myProfile?.displayName ?: currentUserName ?: "Creator",
                hostHandle = myProfile?.handle ?: "@creator",
                title = title,
                category = category
            )
            res.onSuccess { streamId ->
                _activeLiveStreamId.value = streamId
                onCreated(streamId)
            }.onFailure {
                _statusMessage.value = it.localizedMessage
            }
        }
    }

    fun endLiveStream(streamId: String) {
        viewModelScope.launch {
            repository.endLiveStream(streamId)
            _statusMessage.value = "Live broadcast ended"
        }
    }

    fun sendLiveMessage(streamId: String, text: String) {
        viewModelScope.launch { repository.sendLiveMessage(streamId, text) }
    }

    fun sendVirtualGift(stream: LiveStream, gift: VirtualGift, privateAccount: PrivateAccount?) {
        viewModelScope.launch {
            val res = repository.sendVirtualGift(stream, gift, privateAccount)
            _statusMessage.value = if (res.isSuccess) {
                "Sent ${gift.emoji} ${gift.name}!"
            } else {
                res.exceptionOrNull()?.localizedMessage
            }
        }
    }

    fun startOrOpenChat(otherUser: PublicProfile, myProfile: PublicProfile?, onOpen: (String) -> Unit) {
        viewModelScope.launch {
            val res = repository.getOrCreateConversation(
                otherUser = otherUser,
                myName = myProfile?.displayName ?: currentUserName ?: "Creator"
            )
            res.onSuccess { convId ->
                _activeConversationId.value = convId
                onOpen(convId)
            }.onFailure {
                _statusMessage.value = it.localizedMessage
            }
        }
    }

    fun sendDirectMessage(conversation: Conversation, text: String, sharedPostId: String? = null, sharedPostTitle: String? = null) {
        viewModelScope.launch {
            val res = repository.sendDirectMessage(conversation, text, sharedPostId, sharedPostTitle)
            if (res.isFailure) _statusMessage.value = res.exceptionOrNull()?.localizedMessage
        }
    }

    fun depositViaCard(cardNumber: String, expiry: String, cvv: String, amountUsd: Double, allocateToAds: Boolean) {
        val digits = cardNumber.filter { it.isDigit() }
        if (!SecurityUtils.validateCardLuhn(digits)) {
            _statusMessage.value = "Namba ya kadi si sahihi / Invalid card number"
            return
        }
        if (expiry.length < 4 || cvv.length !in 3..4) {
            _statusMessage.value = "Tarehe au CVV si sahihi / Invalid expiry or CVV"
            return
        }
        viewModelScope.launch {
            val res = repository.depositWithCard(
                amountUsd = amountUsd,
                cardLast4 = digits.takeLast(4),
                cardBrand = SecurityUtils.detectCardBrand(digits),
                allocateToAds = allocateToAds
            )
            _statusMessage.value = if (res.isSuccess) {
                "Deposit $${"%.2f".format(amountUsd)} imefanikiwa!"
            } else {
                res.exceptionOrNull()?.localizedMessage
            }
        }
    }

    fun createAdCampaign(
        title: String,
        targetRegion: String,
        mediaFormat: String,
        dailyBudgetUsd: Double,
        postId: String?,
        adCreditUsd: Double
    ) {
        viewModelScope.launch {
            val res = repository.createAdCampaign(
                title = title,
                targetRegion = targetRegion,
                mediaFormat = mediaFormat,
                dailyBudgetUsd = dailyBudgetUsd,
                postId = postId,
                currentAdCreditUsd = adCreditUsd
            )
            _statusMessage.value = if (res.isSuccess) {
                "Ad campaign launched worldwide!"
            } else {
                res.exceptionOrNull()?.localizedMessage
            }
        }
    }

    fun toggleCampaign(campaign: AdCampaign) {
        viewModelScope.launch { repository.toggleCampaignStatus(campaign) }
    }

    fun requestPayout(amountUsd: Double, method: String, currentEarnings: Double) {
        viewModelScope.launch {
            val res = repository.requestCreatorPayout(amountUsd, method, currentEarnings)
            _statusMessage.value = if (res.isSuccess) "Payout requested!" else res.exceptionOrNull()?.localizedMessage
        }
    }

    fun activateMonetization() {
        viewModelScope.launch {
            val res = repository.activateGlobalMonetization()
            _statusMessage.value = if (res.isSuccess) "Worldwide Monetization Activated!" else res.exceptionOrNull()?.localizedMessage
        }
    }

    fun toggleBlockUser(targetUid: String, currentBlocked: List<String>) {
        viewModelScope.launch {
            val res = repository.toggleBlockUser(targetUid, currentBlocked)
            if (res.isSuccess) {
                _statusMessage.value = if (targetUid in currentBlocked) "User unblocked" else "User blocked"
            }
        }
    }

    fun markNotificationRead(notifId: String) {
        viewModelScope.launch { repository.markNotificationRead(notifId) }
    }

    fun submitReport(targetType: String, targetId: String, reason: String) {
        viewModelScope.launch {
            val res = repository.submitReport(targetType, targetId, reason)
            _statusMessage.value = if (res.isSuccess) "Report submitted to moderation" else res.exceptionOrNull()?.localizedMessage
        }
    }

    fun adminVerifyCreator(targetUid: String, verified: Boolean) {
        viewModelScope.launch {
            val res = repository.adminVerifyCreator(targetUid, verified)
            _statusMessage.value = if (res.isSuccess) "Creator verification updated" else res.exceptionOrNull()?.localizedMessage
        }
    }

    fun adminResolveReport(reportId: String) {
        viewModelScope.launch {
            val res = repository.adminResolveReport(reportId)
            _statusMessage.value = if (res.isSuccess) "Report resolved" else res.exceptionOrNull()?.localizedMessage
        }
    }
}
