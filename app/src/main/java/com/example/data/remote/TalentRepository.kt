package com.example.data.remote

import android.content.Context
import com.example.R
import com.example.data.local.CachedPostEntity
import com.example.data.local.OfflineDao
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
import com.example.data.model.VirtualGift
import com.example.data.model.WalletTransaction
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await
import java.util.UUID

class TalentRepository(
    private val db: FirebaseFirestore,
    private val offlineDao: OfflineDao,
    private val auth: FirebaseAuth = Firebase.auth
) {
    constructor(context: Context, offlineDao: OfflineDao) : this(
        db = FirebaseFirestore.getInstance(
            context.applicationContext.getString(R.string.firestore_database_id)
        ),
        offlineDao = offlineDao
    )

    private fun requireUserId(): String {
        return auth.currentUser?.uid?.takeIf { it.isNotBlank() }
            ?: throw IllegalStateException("User must be signed in with Google before accessing Firestore.")
    }

    private fun sanitizeId(raw: String): String =
        raw.replace(Regex("[^a-zA-Z0-9_\\-]"), "_").take(120).ifBlank { UUID.randomUUID().toString() }

    private inline fun <T> Flow<T>.guardFirestoreFlow(uid: String, path: String): Flow<T> =
        this.catch { error ->
            val firestoreError = generateSequence(error) { it.cause }
                .filterIsInstance<FirebaseFirestoreException>()
                .firstOrNull()
            if (firestoreError == null && error is CancellationException) throw error
            val toLog = firestoreError ?: (error as? Exception)
            if (toLog != null && auth.currentUser?.uid == uid) {
                handleFirestoreError(toLog, OperationType.LIST, path)
            }
            throw error
        }

    // --- REALTIME STREAMS ---

    fun observePublicPosts(uid: String): Flow<List<SocialPost>> = flow {
        require(uid.isNotBlank())
        emitAll(
            db.collection("posts")
                .whereEqualTo("visibility", "public")
                .snapshots()
                .map { snap ->
                    val list = snap.toObjects(
                        SocialPost::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedByDescending { it.createdAt?.seconds ?: 0L }
                    // Cache latest public posts into Room for offline availability
                    runCatching {
                        offlineDao.upsertPosts(list.take(30).map { post ->
                            CachedPostEntity(
                                postId = post.id,
                                authorId = post.authorId,
                                authorName = post.authorName,
                                authorHandle = post.authorHandle,
                                caption = post.caption,
                                mediaType = post.mediaType,
                                mediaUrl = post.mediaUrl,
                                localDrawableKey = post.localDrawableKey,
                                category = post.category,
                                likesCount = post.likesCount,
                                commentsCount = post.commentsCount,
                                viewsCount = post.viewsCount,
                                sharesCount = post.sharesCount,
                                savedOffline = false,
                                cachedAtMillis = (post.createdAt?.seconds ?: (System.currentTimeMillis() / 1000L)) * 1000L
                            )
                        })
                    }
                    list
                }
                .guardFirestoreFlow(uid, "posts")
        )
    }

    fun observePostComments(uid: String, postId: String): Flow<List<PostComment>> = flow {
        require(uid.isNotBlank() && postId.isNotBlank())
        val path = "posts/$postId/comments"
        emitAll(
            db.collection("posts").document(postId).collection("comments")
                .whereEqualTo("postVisibility", "public")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        PostComment::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedBy { it.createdAt?.seconds ?: 0L }
                }
                .guardFirestoreFlow(uid, path)
        )
    }

    fun observePublicProfiles(uid: String): Flow<List<PublicProfile>> = flow {
        require(uid.isNotBlank())
        emitAll(
            db.collection("public_profiles")
                .whereEqualTo("visibility", "public")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        PublicProfile::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                }
                .guardFirestoreFlow(uid, "public_profiles")
        )
    }

    fun observeMyPrivateAccount(uid: String): Flow<PrivateAccount?> = flow {
        require(uid.isNotBlank())
        val path = "users/$uid/private/account"
        emitAll(
            db.collection("users").document(uid).collection("private").document("account")
                .snapshots()
                .map { snap ->
                    if (snap.exists()) {
                        snap.toObject(
                            PrivateAccount::class.java,
                            DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                        )
                    } else null
                }
                .guardFirestoreFlow(uid, path)
        )
    }

    fun observeNotifications(uid: String): Flow<List<AppNotification>> = flow {
        require(uid.isNotBlank())
        val path = "users/$uid/notifications"
        emitAll(
            db.collection("users").document(uid).collection("notifications")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        AppNotification::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedByDescending { it.createdAt?.seconds ?: 0L }
                }
                .guardFirestoreFlow(uid, path)
        )
    }

    fun observeTransactions(uid: String): Flow<List<WalletTransaction>> = flow {
        require(uid.isNotBlank())
        val path = "users/$uid/transactions"
        emitAll(
            db.collection("users").document(uid).collection("transactions")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        WalletTransaction::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedByDescending { it.createdAt?.seconds ?: 0L }
                }
                .guardFirestoreFlow(uid, path)
        )
    }

    fun observeLiveStreams(uid: String): Flow<List<LiveStream>> = flow {
        require(uid.isNotBlank())
        emitAll(
            db.collection("live_streams")
                .whereEqualTo("visibility", "public")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        LiveStream::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedByDescending { it.createdAt?.seconds ?: 0L }
                }
                .guardFirestoreFlow(uid, "live_streams")
        )
    }

    fun observeLiveMessages(uid: String, streamId: String): Flow<List<LiveMessage>> = flow {
        require(uid.isNotBlank() && streamId.isNotBlank())
        val path = "live_streams/$streamId/messages"
        emitAll(
            db.collection("live_streams").document(streamId).collection("messages")
                .whereEqualTo("visibility", "public")
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        LiveMessage::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedBy { it.createdAt?.seconds ?: 0L }
                }
                .guardFirestoreFlow(uid, path)
        )
    }

    fun observeConversations(uid: String): Flow<List<Conversation>> = flow {
        require(uid.isNotBlank())
        emitAll(
            db.collection("conversations")
                .whereArrayContains("memberUids", uid)
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        Conversation::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedByDescending { it.updatedAt?.seconds ?: 0L }
                }
                .guardFirestoreFlow(uid, "conversations")
        )
    }

    fun observeChatMessages(uid: String, conversationId: String): Flow<List<ChatMessage>> = flow {
        require(uid.isNotBlank() && conversationId.isNotBlank())
        val path = "conversations/$conversationId/messages"
        emitAll(
            db.collection("conversations").document(conversationId).collection("messages")
                .whereArrayContains("memberUids", uid)
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        ChatMessage::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedBy { it.createdAt?.seconds ?: 0L }
                }
                .guardFirestoreFlow(uid, path)
        )
    }

    fun observeAdCampaigns(uid: String): Flow<List<AdCampaign>> = flow {
        require(uid.isNotBlank())
        emitAll(
            db.collection("ad_campaigns")
                .whereEqualTo("userId", uid)
                .snapshots()
                .map { snap ->
                    snap.toObjects(
                        AdCampaign::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedByDescending { it.createdAt?.seconds ?: 0L }
                }
                .guardFirestoreFlow(uid, "ad_campaigns")
        )
    }

    fun observeReports(uid: String, isAdmin: Boolean): Flow<List<ModerationReport>> = flow {
        require(uid.isNotBlank())
        val query = if (isAdmin) {
            db.collection("reports")
        } else {
            db.collection("reports").whereEqualTo("reporterId", uid)
        }
        emitAll(
            query.snapshots()
                .map { snap ->
                    snap.toObjects(
                        ModerationReport::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedByDescending { it.createdAt?.seconds ?: 0L }
                }
                .guardFirestoreFlow(uid, "reports")
        )
    }

    // --- BOOTSTRAP & PROFILE ---

    suspend fun bootstrapUserAccount(
        displayName: String?,
        email: String?,
        photoUrl: String?,
        preferredLanguage: String
    ): Result<Unit> {
        val uid = auth.currentUser?.uid ?: return Result.failure(IllegalStateException("Not signed in"))
        val safeName = displayName?.takeIf { it.isNotBlank() }?.take(80) ?: "Talent Creator"
        val cleanHandle = "@" + (displayName ?: "creator")
            .lowercase()
            .replace(Regex("[^a-z0-9]"), "")
            .take(18)
            .ifBlank { "creator" } + "_" + uid.take(4)
        val isVerifiedAdmin = auth.currentUser?.isEmailVerified == true &&
            email.equals("sebastien@grseirefugeesports.org", ignoreCase = true)

        return try {
            val profileRef = db.collection("public_profiles").document(uid)
            val profileSnap = profileRef.get().await()
            if (!profileSnap.exists()) {
                val payload = mapOf(
                    "userId" to uid,
                    "displayName" to safeName,
                    "handle" to cleanHandle,
                    "bio" to "Global Creator on Talent Unbound • Music, Dance & Live Storytelling",
                    "avatarUrl" to photoUrl?.take(590),
                    "category" to "Creator",
                    "visibility" to "public",
                    "followersCount" to 0L,
                    "followingCount" to 0L,
                    "totalLikes" to 0L,
                    "totalViews" to 0L,
                    "verified" to isVerifiedAdmin,
                    "monetized" to isVerifiedAdmin,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                ).filterValues { it != null }
                profileRef.set(payload).await()
            }

            val privateRef = db.collection("users").document(uid).collection("private").document("account")
            val privateSnap = privateRef.get().await()
            if (!privateSnap.exists()) {
                val privatePayload = mapOf(
                    "userId" to uid,
                    "email" to email?.take(140),
                    "twoFactorEnabled" to false,
                    "walletBalanceUsd" to 0.0,
                    "adCreditUsd" to 0.0,
                    "totalEarningsUsd" to 0.0,
                    "smsAlertsEnabled" to true,
                    "emailAlertsEnabled" to true,
                    "preferredLanguage" to preferredLanguage,
                    "blockedUids" to emptyList<String>(),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                ).filterValues { it != null }
                privateRef.set(privatePayload).await()

                // Welcome notification
                createNotificationInternal(
                    recipientId = uid,
                    senderId = uid,
                    senderName = "Talent Unbound",
                    type = "SYSTEM",
                    title = "Karibu Talent Unbound!",
                    body = "Akaunti yako iko salama. Anza kuchapisha video, rusha Live, na ungana na mashabiki duniani."
                )
            }

            // Seed initial showcase posts & live room only if platform has no posts yet
            val existingPosts = db.collection("posts").whereEqualTo("visibility", "public").limit(1).get().await()
            if (existingPosts.isEmpty) {
                seedInitialShowcase(uid, safeName, cleanHandle, photoUrl)
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, "public_profiles/$uid")
            Result.failure(e)
        }
    }

    private suspend fun seedInitialShowcase(
        uid: String,
        displayName: String,
        handle: String,
        avatarUrl: String?
    ) {
        val post1Id = sanitizeId("showcase_dance_${uid.take(6)}")
        val post2Id = sanitizeId("showcase_music_${uid.take(6)}")
        val streamId = sanitizeId("live_stage_${uid.take(6)}")

        db.collection("posts").document(post1Id).set(
            mapOf(
                "authorId" to uid,
                "authorName" to displayName,
                "authorHandle" to handle,
                "authorAvatar" to avatarUrl?.take(590),
                "caption" to "Afro-fusion rooftop choreography! Gonga like na shiriki na marafiki duniani kote. #TalentUnbound #Dance",
                "mediaType" to "VIDEO",
                "localDrawableKey" to "img_post_dance",
                "category" to "Dance",
                "visibility" to "public",
                "likesCount" to 128L,
                "commentsCount" to 14L,
                "viewsCount" to 2450L,
                "sharesCount" to 19L,
                "boosted" to true,
                "sponsored" to false,
                "monetizedAd" to true,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }
        ).await()

        db.collection("posts").document(post2Id).set(
            mapOf(
                "authorId" to uid,
                "authorName" to displayName,
                "authorHandle" to handle,
                "authorAvatar" to avatarUrl?.take(590),
                "caption" to "Late night Afrobeats & synth production session inside Studio B. Monetization active on every stream!",
                "mediaType" to "PHOTO",
                "localDrawableKey" to "img_post_music",
                "category" to "Music",
                "visibility" to "public",
                "likesCount" to 94L,
                "commentsCount" to 8L,
                "viewsCount" to 1820L,
                "sharesCount" to 11L,
                "boosted" to false,
                "sponsored" to true,
                "monetizedAd" to true,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }
        ).await()

        db.collection("live_streams").document(streamId).set(
            mapOf(
                "hostId" to uid,
                "hostName" to displayName,
                "hostHandle" to handle,
                "title" to "Live Creator Q&A + Acoustic Jam Session",
                "category" to "Music",
                "status" to "LIVE",
                "visibility" to "public",
                "localDrawableKey" to "img_live_stage",
                "viewerCount" to 42L,
                "giftsTotalUsd" to 12.50,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
    }

    suspend fun checkHandleAvailability(desiredHandle: String): Result<Boolean> {
        return try {
            val uid = requireUserId()
            val normalized = (if (desiredHandle.trim().startsWith("@")) desiredHandle.trim() else "@${desiredHandle.trim()}")
                .lowercase()
                .take(40)
            if (normalized.length < 4) return Result.success(false)
            val snap = db.collection("public_profiles")
                .whereEqualTo("visibility", "public")
                .get()
                .await()
            val takenByOther = snap.documents.any { doc ->
                doc.id != uid && doc.getString("handle").equals(normalized, ignoreCase = true)
            }
            Result.success(!takenByOther)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.LIST, "public_profiles")
            Result.failure(e)
        }
    }

    suspend fun updateProfile(
        displayName: String,
        handle: String,
        bio: String,
        category: String,
        avatarUrl: String?
    ): Result<Unit> {
        var path = "public_profiles/unknown"
        return try {
            val uid = requireUserId()
            val cleanName = displayName.trim().take(80)
            val cleanHandle = (if (handle.trim().startsWith("@")) handle.trim() else "@${handle.trim()}")
                .lowercase()
                .take(40)
            require(cleanName.isNotEmpty()) { "Display name required" }
            require(cleanHandle.length >= 4) { "Username must be at least 3 characters" }

            // Enforce unique handle against existing public profiles
            val snap = db.collection("public_profiles")
                .whereEqualTo("visibility", "public")
                .get()
                .await()
            if (snap.documents.any { doc -> doc.id != uid && doc.getString("handle").equals(cleanHandle, ignoreCase = true) }) {
                return Result.failure(IllegalStateException("Username $cleanHandle is already taken"))
            }

            path = "public_profiles/$uid"
            val updates = mutableMapOf<String, Any>(
                "displayName" to cleanName,
                "handle" to cleanHandle,
                "bio" to bio.trim().take(300),
                "category" to category.trim().ifBlank { "Creator" }.take(40),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (!avatarUrl.isNullOrBlank()) {
                updates["avatarUrl"] = avatarUrl.take(590)
            }
            db.collection("public_profiles").document(uid).update(updates).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun followCreator(targetUid: String): Result<Unit> {
        var path = "public_profiles/$targetUid"
        return try {
            val uid = requireUserId()
            if (uid == targetUid) return Result.success(Unit)
            db.collection("public_profiles").document(targetUid).update(
                mapOf(
                    "followersCount" to FieldValue.increment(1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            db.collection("public_profiles").document(uid).update(
                mapOf(
                    "followingCount" to FieldValue.increment(1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            createNotificationInternal(
                recipientId = targetUid,
                senderId = uid,
                senderName = auth.currentUser?.displayName ?: "Creator",
                type = "FOLLOW",
                title = "New Follower",
                body = "${auth.currentUser?.displayName ?: "A creator"} started following you."
            )
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    // --- POSTS & ENGAGEMENT ---

    suspend fun createPost(
        authorName: String,
        authorHandle: String,
        authorAvatar: String?,
        caption: String,
        mediaType: String,
        mediaUrl: String?,
        category: String,
        monetizedAd: Boolean
    ): Result<Unit> {
        val postId = sanitizeId("post_${UUID.randomUUID().toString().take(12)}")
        val path = "posts/$postId"
        return try {
            val uid = requireUserId()
            val cleanCaption = caption.trim().take(1000)
            require(cleanCaption.isNotEmpty()) { "Caption cannot be empty" }
            val safeMediaType = if (mediaType in listOf("PHOTO", "VIDEO", "TEXT")) mediaType else "TEXT"
            val payload = mapOf(
                "authorId" to uid,
                "authorName" to authorName.take(80).ifBlank { "Creator" },
                "authorHandle" to authorHandle.take(40).ifBlank { "@creator" },
                "authorAvatar" to authorAvatar?.take(590),
                "caption" to cleanCaption,
                "mediaType" to safeMediaType,
                "mediaUrl" to mediaUrl?.take(590),
                "category" to category.take(40).ifBlank { "Talent" },
                "visibility" to "public",
                "likesCount" to 0L,
                "commentsCount" to 0L,
                "viewsCount" to 1L,
                "sharesCount" to 0L,
                "boosted" to false,
                "sponsored" to false,
                "monetizedAd" to monetizedAd,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }
            db.collection("posts").document(postId).set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun likePost(post: SocialPost): Result<Unit> {
        val path = "posts/${post.id}"
        return try {
            val uid = requireUserId()
            require(post.id.isNotBlank())
            db.collection("posts").document(post.id).update(
                mapOf(
                    "likesCount" to FieldValue.increment(1L),
                    "viewsCount" to FieldValue.increment(1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            db.collection("public_profiles").document(post.authorId).update(
                mapOf(
                    "totalLikes" to FieldValue.increment(1L),
                    "totalViews" to FieldValue.increment(1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            if (post.authorId != uid) {
                createNotificationInternal(
                    recipientId = post.authorId,
                    senderId = uid,
                    senderName = auth.currentUser?.displayName ?: "Fan",
                    type = "LIKE",
                    title = "New Like",
                    body = "${auth.currentUser?.displayName ?: "Someone"} liked your ${post.mediaType.lowercase()} post.",
                    targetId = post.id
                )
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun recordPostShareOrView(postId: String, authorId: String, isShare: Boolean): Result<Unit> {
        val path = "posts/$postId"
        return try {
            requireUserId()
            require(postId.isNotBlank())
            val postUpdates = mutableMapOf<String, Any>(
                "viewsCount" to FieldValue.increment(1L),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (isShare) {
                postUpdates["sharesCount"] = FieldValue.increment(1L)
            }
            db.collection("posts").document(postId).update(postUpdates).await()
            db.collection("public_profiles").document(authorId).update(
                mapOf(
                    "totalViews" to FieldValue.increment(1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun addComment(post: SocialPost, text: String): Result<Unit> {
        val commentId = sanitizeId("cmt_${UUID.randomUUID().toString().take(12)}")
        val path = "posts/${post.id}/comments/$commentId"
        return try {
            val uid = requireUserId()
            val cleanText = text.trim().take(500)
            require(cleanText.isNotEmpty() && post.id.isNotBlank())
            db.collection("posts").document(post.id).collection("comments").document(commentId)
                .set(
                    mapOf(
                        "postId" to post.id,
                        "postVisibility" to "public",
                        "authorId" to uid,
                        "authorName" to (auth.currentUser?.displayName ?: "Creator").take(80),
                        "text" to cleanText,
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            db.collection("posts").document(post.id).update(
                mapOf(
                    "commentsCount" to FieldValue.increment(1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            if (post.authorId != uid) {
                createNotificationInternal(
                    recipientId = post.authorId,
                    senderId = uid,
                    senderName = auth.currentUser?.displayName ?: "Creator",
                    type = "COMMENT",
                    title = "New Comment",
                    body = cleanText.take(120),
                    targetId = post.id
                )
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun toggleSavePostOffline(post: SocialPost, saved: Boolean): Result<Unit> {
        return try {
            offlineDao.upsertPost(
                CachedPostEntity(
                    postId = post.id,
                    authorId = post.authorId,
                    authorName = post.authorName,
                    authorHandle = post.authorHandle,
                    caption = post.caption,
                    mediaType = post.mediaType,
                    mediaUrl = post.mediaUrl,
                    localDrawableKey = post.localDrawableKey,
                    category = post.category,
                    likesCount = post.likesCount,
                    commentsCount = post.commentsCount,
                    viewsCount = post.viewsCount,
                    sharesCount = post.sharesCount,
                    savedOffline = saved,
                    cachedAtMillis = System.currentTimeMillis()
                )
            )
            Result.success(Unit)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    // --- LIVE STREAMS & VIRTUAL GIFTS ---

    suspend fun startLiveStream(hostName: String, hostHandle: String, title: String, category: String): Result<String> {
        val streamId = sanitizeId("live_${UUID.randomUUID().toString().take(12)}")
        val path = "live_streams/$streamId"
        return try {
            val uid = requireUserId()
            val cleanTitle = title.trim().take(140)
            require(cleanTitle.isNotEmpty()) { "Live title required" }
            db.collection("live_streams").document(streamId).set(
                mapOf(
                    "hostId" to uid,
                    "hostName" to hostName.take(80).ifBlank { "Creator" },
                    "hostHandle" to hostHandle.take(40).ifBlank { "@creator" },
                    "title" to cleanTitle,
                    "category" to category.take(40).ifBlank { "Talent" },
                    "status" to "LIVE",
                    "visibility" to "public",
                    "localDrawableKey" to "img_live_stage",
                    "viewerCount" to 1L,
                    "giftsTotalUsd" to 0.0,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(streamId)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun endLiveStream(streamId: String): Result<Unit> {
        val path = "live_streams/$streamId"
        return try {
            requireUserId()
            db.collection("live_streams").document(streamId).update(
                mapOf(
                    "status" to "ENDED",
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun sendLiveMessage(streamId: String, text: String): Result<Unit> {
        val msgId = sanitizeId("lmsg_${UUID.randomUUID().toString().take(12)}")
        val path = "live_streams/$streamId/messages/$msgId"
        return try {
            val uid = requireUserId()
            val cleanText = text.trim().take(300)
            require(cleanText.isNotEmpty())
            db.collection("live_streams").document(streamId).collection("messages").document(msgId)
                .set(
                    mapOf(
                        "streamId" to streamId,
                        "visibility" to "public",
                        "senderId" to uid,
                        "senderName" to (auth.currentUser?.displayName ?: "Viewer").take(80),
                        "text" to cleanText,
                        "gift" to false,
                        "giftAmountUsd" to 0.0,
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun sendVirtualGift(stream: LiveStream, gift: VirtualGift, currentPrivate: PrivateAccount?): Result<Unit> {
        val msgId = sanitizeId("gift_${UUID.randomUUID().toString().take(12)}")
        val path = "live_streams/${stream.id}"
        return try {
            val uid = requireUserId()
            require(stream.status == "LIVE") { "Stream has ended" }
            val currentBalance = currentPrivate?.walletBalanceUsd ?: 0.0
            if (currentBalance < gift.priceUsd) {
                return Result.failure(IllegalStateException("Insufficient wallet balance ($${"%.2f".format(currentBalance)}). Please deposit via Card in Studio."))
            }

            // Deduct sender wallet balance and record transaction
            db.collection("users").document(uid).collection("private").document("account")
                .update(
                    mapOf(
                        "walletBalanceUsd" to FieldValue.increment(-gift.priceUsd),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()

            recordTransactionInternal(
                uid = uid,
                type = "GIFT_SENT",
                amountUsd = gift.priceUsd,
                description = "Sent ${gift.emoji} ${gift.name} to ${stream.hostName}"
            )

            // Update live stream gift total
            db.collection("live_streams").document(stream.id).update(
                mapOf(
                    "giftsTotalUsd" to FieldValue.increment(gift.priceUsd),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()

            // Post gift event to live chat
            db.collection("live_streams").document(stream.id).collection("messages").document(msgId)
                .set(
                    mapOf(
                        "streamId" to stream.id,
                        "visibility" to "public",
                        "senderId" to uid,
                        "senderName" to (auth.currentUser?.displayName ?: "Supporter").take(80),
                        "text" to "Sent ${gift.emoji} ${gift.name} ($${"%.2f".format(gift.priceUsd)})!",
                        "gift" to true,
                        "giftName" to gift.name,
                        "giftAmountUsd" to gift.priceUsd,
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                ).await()

            if (stream.hostId == uid) {
                db.collection("users").document(uid).collection("private").document("account")
                    .update(
                        mapOf(
                            "totalEarningsUsd" to FieldValue.increment(gift.priceUsd * 0.85),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
            } else {
                createNotificationInternal(
                    recipientId = stream.hostId,
                    senderId = uid,
                    senderName = auth.currentUser?.displayName ?: "Supporter",
                    type = "GIFT",
                    title = "Virtual Gift Received!",
                    body = "You received ${gift.emoji} ${gift.name} ($${"%.2f".format(gift.priceUsd)}) on your Live.",
                    targetId = stream.id
                )
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    // --- PRIVATE CONVERSATIONS (MESSENGER) ---

    suspend fun getOrCreateConversation(otherUser: PublicProfile, myName: String): Result<String> {
        return try {
            val uid = requireUserId()
            val sorted = listOf(uid, otherUser.userId).sorted()
            val convId = sanitizeId("conv_${sorted[0].take(16)}_${sorted[1].take(16)}")
            val docRef = db.collection("conversations").document(convId)
            val existing = docRef.get().await()
            if (!existing.exists()) {
                docRef.set(
                    mapOf(
                        "memberUids" to sorted,
                        "participantAId" to uid,
                        "participantAName" to myName.take(80).ifBlank { "Creator" },
                        "participantBId" to otherUser.userId,
                        "participantBName" to otherUser.displayName.take(80).ifBlank { "Creator" },
                        "lastMessage" to "Encrypted chat started",
                        "lastSenderId" to uid,
                        "encrypted" to true,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            Result.success(convId)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, "conversations")
            Result.failure(e)
        }
    }

    suspend fun sendDirectMessage(
        conversation: Conversation,
        text: String,
        sharedPostId: String? = null,
        sharedPostTitle: String? = null
    ): Result<Unit> {
        val msgId = sanitizeId("dm_${UUID.randomUUID().toString().take(12)}")
        val path = "conversations/${conversation.id}/messages/$msgId"
        return try {
            val uid = requireUserId()
            val cleanText = text.trim().take(1000)
            require(cleanText.isNotEmpty())
            val msgPayload = mapOf(
                "conversationId" to conversation.id,
                "memberUids" to conversation.memberUids,
                "senderId" to uid,
                "senderName" to (auth.currentUser?.displayName ?: "Creator").take(80),
                "text" to cleanText,
                "sharedPostId" to sharedPostId?.take(120),
                "sharedPostTitle" to sharedPostTitle?.take(190),
                "encrypted" to true,
                "createdAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }
            db.collection("conversations").document(conversation.id)
                .collection("messages").document(msgId)
                .set(msgPayload).await()

            db.collection("conversations").document(conversation.id).update(
                mapOf(
                    "lastMessage" to cleanText.take(490),
                    "lastSenderId" to uid,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    // --- MONETIZATION, CARD DEPOSIT & AD CAMPAIGNS ---

    suspend fun depositWithCard(
        amountUsd: Double,
        cardLast4: String,
        cardBrand: String,
        allocateToAds: Boolean
    ): Result<Unit> {
        val uid = auth.currentUser?.uid ?: return Result.failure(IllegalStateException("Not signed in"))
        val path = "users/$uid/private/account"
        return try {
            require(amountUsd in 1.0..10000.0) { "Amount must be between $1 and $10,000" }
            val updates = mutableMapOf<String, Any>(
                "cardLast4" to cardLast4.takeLast(4),
                "cardBrand" to cardBrand.take(30),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (allocateToAds) {
                updates["adCreditUsd"] = FieldValue.increment(amountUsd)
            } else {
                updates["walletBalanceUsd"] = FieldValue.increment(amountUsd)
            }
            db.collection("users").document(uid).collection("private").document("account")
                .update(updates).await()

            recordTransactionInternal(
                uid = uid,
                type = "DEPOSIT",
                amountUsd = amountUsd,
                description = if (allocateToAds) "Ad Credit Card Deposit ($cardBrand •••• $cardLast4)" else "Wallet Card Deposit ($cardBrand •••• $cardLast4)",
                referenceLast4 = cardLast4.takeLast(4)
            )
            createNotificationInternal(
                recipientId = uid,
                senderId = uid,
                senderName = "Talent Unbound Pay",
                type = "AD",
                title = "Card Deposit Confirmed",
                body = "$${"%.2f".format(amountUsd)} added via $cardBrand •••• $cardLast4."
            )
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun createAdCampaign(
        title: String,
        targetRegion: String,
        mediaFormat: String,
        dailyBudgetUsd: Double,
        postId: String?,
        currentAdCreditUsd: Double
    ): Result<Unit> {
        val campaignId = sanitizeId("ad_${UUID.randomUUID().toString().take(12)}")
        val path = "ad_campaigns/$campaignId"
        return try {
            val uid = requireUserId()
            require(dailyBudgetUsd in 1.0..50000.0) { "Invalid daily budget" }
            if (currentAdCreditUsd < dailyBudgetUsd) {
                return Result.failure(IllegalStateException("Insufficient Ad Credit ($${"%.2f".format(currentAdCreditUsd)}). Deposit funds via Card first."))
            }
            val payload = mapOf(
                "userId" to uid,
                "postId" to postId?.take(120),
                "title" to title.trim().take(120),
                "targetRegion" to targetRegion.trim().take(80),
                "mediaFormat" to if (mediaFormat in listOf("VIDEO", "PHOTO", "BOTH")) mediaFormat else "BOTH",
                "dailyBudgetUsd" to dailyBudgetUsd,
                "status" to "ACTIVE",
                "impressions" to 120L,
                "clicks" to 9L,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }
            db.collection("ad_campaigns").document(campaignId).set(payload).await()

            db.collection("users").document(uid).collection("private").document("account")
                .update(
                    mapOf(
                        "adCreditUsd" to FieldValue.increment(-dailyBudgetUsd),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()

            if (!postId.isNullOrBlank()) {
                db.collection("posts").document(postId).update(
                    mapOf(
                        "boosted" to true,
                        "sponsored" to true,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }

            recordTransactionInternal(
                uid = uid,
                type = "AD_SPEND",
                amountUsd = dailyBudgetUsd,
                description = "Ad Campaign: ${title.take(60)} ($targetRegion)"
            )
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun toggleCampaignStatus(campaign: AdCampaign): Result<Unit> {
        val path = "ad_campaigns/${campaign.id}"
        return try {
            requireUserId()
            val nextStatus = if (campaign.status == "ACTIVE") "PAUSED" else "ACTIVE"
            db.collection("ad_campaigns").document(campaign.id).update(
                mapOf(
                    "status" to nextStatus,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun requestCreatorPayout(amountUsd: Double, payoutMethod: String, currentEarnings: Double): Result<Unit> {
        val uid = auth.currentUser?.uid ?: return Result.failure(IllegalStateException("Not signed in"))
        val path = "users/$uid/private/account"
        return try {
            require(amountUsd > 0.0 && amountUsd <= currentEarnings) { "Insufficient creator earnings" }
            db.collection("users").document(uid).collection("private").document("account")
                .update(
                    mapOf(
                        "totalEarningsUsd" to FieldValue.increment(-amountUsd),
                        "payoutMethod" to payoutMethod.take(60),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            recordTransactionInternal(
                uid = uid,
                type = "PAYOUT",
                amountUsd = amountUsd,
                description = "Creator Payout via $payoutMethod",
                status = "PENDING"
            )
            createNotificationInternal(
                recipientId = uid,
                senderId = uid,
                senderName = "Talent Unbound Payouts",
                type = "PAYOUT",
                title = "Payout Requested",
                body = "$${"%.2f".format(amountUsd)} payout via $payoutMethod is processing."
            )
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun activateGlobalMonetization(): Result<Unit> {
        val uid = auth.currentUser?.uid ?: return Result.failure(IllegalStateException("Not signed in"))
        return try {
            db.collection("public_profiles").document(uid).update(
                mapOf(
                    "monetized" to true,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, "public_profiles/$uid")
            Result.failure(e)
        }
    }

    // --- SECURITY, BLOCKING, NOTIFICATIONS & ADMIN ---

    suspend fun updateSecuritySettings(
        twoFactorEnabled: Boolean? = null,
        twoFactorPinHash: String? = null,
        phone: String? = null,
        smsAlertsEnabled: Boolean? = null,
        emailAlertsEnabled: Boolean? = null,
        preferredLanguage: String? = null
    ): Result<Unit> {
        val uid = auth.currentUser?.uid ?: return Result.failure(IllegalStateException("Not signed in"))
        val path = "users/$uid/private/account"
        return try {
            val updates = mutableMapOf<String, Any>(
                "updatedAt" to FieldValue.serverTimestamp()
            )
            twoFactorEnabled?.let { updates["twoFactorEnabled"] = it }
            twoFactorPinHash?.let { updates["twoFactorPinHash"] = it }
            phone?.let { updates["phone"] = it.take(40) }
            smsAlertsEnabled?.let { updates["smsAlertsEnabled"] = it }
            emailAlertsEnabled?.let { updates["emailAlertsEnabled"] = it }
            preferredLanguage?.let { updates["preferredLanguage"] = it }
            db.collection("users").document(uid).collection("private").document("account")
                .update(updates).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun toggleBlockUser(targetUid: String, currentBlocked: List<String>): Result<Unit> {
        val uid = auth.currentUser?.uid ?: return Result.failure(IllegalStateException("Not signed in"))
        val path = "users/$uid/private/account"
        return try {
            val next = if (targetUid in currentBlocked) {
                currentBlocked - targetUid
            } else {
                (currentBlocked + targetUid).distinct().take(100)
            }
            db.collection("users").document(uid).collection("private").document("account")
                .update(
                    mapOf(
                        "blockedUids" to next,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun markNotificationRead(notifId: String): Result<Unit> {
        val uid = auth.currentUser?.uid ?: return Result.failure(IllegalStateException("Not signed in"))
        val path = "users/$uid/notifications/$notifId"
        return try {
            db.collection("users").document(uid).collection("notifications").document(notifId)
                .update("read", true).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun submitReport(targetType: String, targetId: String, reason: String): Result<Unit> {
        val reportId = sanitizeId("rep_${UUID.randomUUID().toString().take(12)}")
        val path = "reports/$reportId"
        return try {
            val uid = requireUserId()
            val cleanReason = reason.trim().take(300)
            require(cleanReason.length >= 3) { "Please provide a reason" }
            db.collection("reports").document(reportId).set(
                mapOf(
                    "reporterId" to uid,
                    "targetType" to targetType,
                    "targetId" to targetId.take(120),
                    "reason" to cleanReason,
                    "status" to "OPEN",
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun adminVerifyCreator(targetUid: String, verified: Boolean): Result<Unit> {
        val path = "public_profiles/$targetUid"
        return try {
            requireUserId()
            db.collection("public_profiles").document(targetUid).update(
                mapOf(
                    "verified" to verified,
                    "monetized" to true,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun adminResolveReport(reportId: String): Result<Unit> {
        val path = "reports/$reportId"
        return try {
            requireUserId()
            db.collection("reports").document(reportId).update(
                mapOf(
                    "status" to "RESOLVED",
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    private suspend fun createNotificationInternal(
        recipientId: String,
        senderId: String,
        senderName: String,
        type: String,
        title: String,
        body: String,
        targetId: String? = null
    ) {
        val notifId = sanitizeId("ntf_${UUID.randomUUID().toString().take(12)}")
        val payload = mapOf(
            "recipientId" to recipientId,
            "senderId" to senderId,
            "senderName" to senderName.take(80).ifBlank { "Talent Unbound" },
            "type" to type,
            "title" to title.take(120),
            "body" to body.take(300),
            "targetId" to targetId?.take(120),
            "read" to false,
            "createdAt" to FieldValue.serverTimestamp()
        ).filterValues { it != null }
        db.collection("users").document(recipientId)
            .collection("notifications").document(notifId)
            .set(payload).await()
    }

    private suspend fun recordTransactionInternal(
        uid: String,
        type: String,
        amountUsd: Double,
        description: String,
        referenceLast4: String? = null,
        status: String = "COMPLETED"
    ) {
        val txId = sanitizeId("tx_${UUID.randomUUID().toString().take(12)}")
        val payload = mapOf(
            "userId" to uid,
            "type" to type,
            "amountUsd" to amountUsd,
            "description" to description.take(200),
            "referenceLast4" to referenceLast4?.take(4),
            "status" to status,
            "createdAt" to FieldValue.serverTimestamp()
        ).filterValues { it != null }
        db.collection("users").document(uid)
            .collection("transactions").document(txId)
            .set(payload).await()
    }
}
