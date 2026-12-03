package com.example.data.local

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "cached_posts")
data class CachedPostEntity(
    @PrimaryKey val postId: String,
    val authorId: String,
    val authorName: String,
    val authorHandle: String,
    val caption: String,
    val mediaType: String,
    val mediaUrl: String?,
    val localDrawableKey: String?,
    val category: String,
    val likesCount: Long,
    val commentsCount: Long,
    val viewsCount: Long,
    val sharesCount: Long,
    val savedOffline: Boolean,
    val cachedAtMillis: Long
)

@Dao
interface OfflineDao {
    @Query("SELECT * FROM cached_posts ORDER BY cachedAtMillis DESC")
    fun observeCachedPosts(): Flow<List<CachedPostEntity>>

    @Query("SELECT * FROM cached_posts WHERE savedOffline = 1 ORDER BY cachedAtMillis DESC")
    fun observeSavedPosts(): Flow<List<CachedPostEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPosts(posts: List<CachedPostEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPost(post: CachedPostEntity)

    @Query("UPDATE cached_posts SET savedOffline = :saved WHERE postId = :postId")
    suspend fun setSavedOffline(postId: String, saved: Boolean)
}

@Database(entities = [CachedPostEntity::class], version = 1, exportSchema = false)
abstract class TalentLocalDatabase : RoomDatabase() {
    abstract fun offlineDao(): OfflineDao

    companion object {
        @Volatile
        private var INSTANCE: TalentLocalDatabase? = null

        fun getInstance(context: Context): TalentLocalDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    TalentLocalDatabase::class.java,
                    "talent_unbound_offline.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}
