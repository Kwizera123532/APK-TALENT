package com.example.data.model

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp

sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data class Success<T>(val data: T) : UiState<T>
    data class Error(val message: String) : UiState<Nothing>
}

@Keep
@IgnoreExtraProperties
data class PublicProfile(
    @DocumentId val id: String = "",
    val userId: String = "",
    val displayName: String = "",
    val handle: String = "",
    val bio: String? = null,
    val avatarUrl: String? = null,
    val category: String? = null,
    val visibility: String = "public",
    val followersCount: Long = 0L,
    val followingCount: Long = 0L,
    val totalLikes: Long = 0L,
    val totalViews: Long = 0L,
    val verified: Boolean = false,
    val monetized: Boolean = false,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class PrivateAccount(
    @DocumentId val id: String = "",
    val userId: String = "",
    val email: String? = null,
    val phone: String? = null,
    val twoFactorEnabled: Boolean = false,
    val twoFactorPinHash: String? = null,
    val walletBalanceUsd: Double = 0.0,
    val adCreditUsd: Double = 0.0,
    val totalEarningsUsd: Double = 0.0,
    val cardLast4: String? = null,
    val cardBrand: String? = null,
    val payoutMethod: String? = null,
    val smsAlertsEnabled: Boolean = true,
    val emailAlertsEnabled: Boolean = true,
    val preferredLanguage: String = "sw",
    val blockedUids: List<String> = emptyList(),
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class AppNotification(
    @DocumentId val id: String = "",
    val recipientId: String = "",
    val senderId: String = "",
    val senderName: String = "",
    val type: String = "SYSTEM",
    val title: String = "",
    val body: String = "",
    val targetId: String? = null,
    val read: Boolean = false,
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class WalletTransaction(
    @DocumentId val id: String = "",
    val userId: String = "",
    val type: String = "DEPOSIT",
    val amountUsd: Double = 0.0,
    val description: String = "",
    val referenceLast4: String? = null,
    val status: String = "COMPLETED",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class SocialPost(
    @DocumentId val id: String = "",
    val authorId: String = "",
    val authorName: String = "",
    val authorHandle: String = "",
    val authorAvatar: String? = null,
    val caption: String = "",
    val mediaType: String = "PHOTO",
    val mediaUrl: String? = null,
    val localDrawableKey: String? = null,
    val category: String = "Talent",
    val visibility: String = "public",
    val likesCount: Long = 0L,
    val commentsCount: Long = 0L,
    val viewsCount: Long = 0L,
    val sharesCount: Long = 0L,
    val boosted: Boolean = false,
    val sponsored: Boolean = false,
    val monetizedAd: Boolean = true,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class PostComment(
    @DocumentId val id: String = "",
    val postId: String = "",
    val postVisibility: String = "public",
    val authorId: String = "",
    val authorName: String = "",
    val text: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class LiveStream(
    @DocumentId val id: String = "",
    val hostId: String = "",
    val hostName: String = "",
    val hostHandle: String = "",
    val title: String = "",
    val category: String = "Music",
    val status: String = "LIVE",
    val visibility: String = "public",
    val localDrawableKey: String? = null,
    val viewerCount: Long = 0L,
    val giftsTotalUsd: Double = 0.0,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class LiveMessage(
    @DocumentId val id: String = "",
    val streamId: String = "",
    val visibility: String = "public",
    val senderId: String = "",
    val senderName: String = "",
    val text: String = "",
    val gift: Boolean = false,
    val giftName: String? = null,
    val giftAmountUsd: Double = 0.0,
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class Conversation(
    @DocumentId val id: String = "",
    val memberUids: List<String> = emptyList(),
    val participantAId: String = "",
    val participantAName: String = "",
    val participantBId: String = "",
    val participantBName: String = "",
    val lastMessage: String = "",
    val lastSenderId: String = "",
    val encrypted: Boolean = true,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class ChatMessage(
    @DocumentId val id: String = "",
    val conversationId: String = "",
    val memberUids: List<String> = emptyList(),
    val senderId: String = "",
    val senderName: String = "",
    val text: String = "",
    val sharedPostId: String? = null,
    val sharedPostTitle: String? = null,
    val encrypted: Boolean = true,
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class AdCampaign(
    @DocumentId val id: String = "",
    val userId: String = "",
    val postId: String? = null,
    val title: String = "",
    val targetRegion: String = "Worldwide",
    val mediaFormat: String = "VIDEO",
    val dailyBudgetUsd: Double = 5.0,
    val status: String = "ACTIVE",
    val impressions: Long = 0L,
    val clicks: Long = 0L,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class ModerationReport(
    @DocumentId val id: String = "",
    val reporterId: String = "",
    val targetType: String = "POST",
    val targetId: String = "",
    val reason: String = "",
    val status: String = "OPEN",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

data class VirtualGift(
    val id: String,
    val name: String,
    val emoji: String,
    val priceUsd: Double
)

object GiftCatalog {
    val gifts = listOf(
        VirtualGift("rose", "Rose", "🌹", 0.50),
        VirtualGift("mic", "Mic Drop", "🎤", 2.00),
        VirtualGift("spotlight", "Spotlight", "✨", 5.00),
        VirtualGift("crown", "Golden Crown", "👑", 20.00),
        VirtualGift("trophy", "Diamond Trophy", "🏆", 50.00)
    )
}
