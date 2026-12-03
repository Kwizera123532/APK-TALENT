package com.example.util

import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import android.util.Base64

object SecurityUtils {

    private val secureRandom = SecureRandom()

    fun hashPin(pin: String, saltHex: String? = null): String {
        val salt = saltHex ?: ByteArray(16).also { secureRandom.nextBytes(it) }.joinToString("") { "%02x".format(it) }
        val digest = MessageDigest.getInstance("SHA-256")
            .digest("$salt:$pin".toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        return "$salt:$digest"
    }

    fun verifyPin(pin: String, storedHash: String?): Boolean {
        if (storedHash.isNullOrBlank() || !storedHash.contains(":")) return false
        val salt = storedHash.substringBefore(":")
        return hashPin(pin, salt) == storedHash
    }

    fun validateCardLuhn(digitsOnly: String): Boolean {
        if (digitsOnly.length !in 13..19 || !digitsOnly.all { it.isDigit() }) return false
        var sum = 0
        var alternate = false
        for (i in digitsOnly.length - 1 downTo 0) {
            var n = digitsOnly[i] - '0'
            if (alternate) {
                n *= 2
                if (n > 9) n -= 9
            }
            sum += n
            alternate = !alternate
        }
        return sum % 10 == 0
    }

    fun detectCardBrand(digitsOnly: String): String = when {
        digitsOnly.startsWith("4") -> "Visa"
        digitsOnly.startsWith("5") || digitsOnly.startsWith("2") -> "Mastercard"
        digitsOnly.startsWith("34") || digitsOnly.startsWith("37") -> "Amex"
        else -> "Global Card"
    }

    /**
     * Conversation-scoped AES-GCM seal for sensitive local message previews / verification tags.
     */
    fun sealText(plainText: String, conversationId: String): String {
        return try {
            val keyBytes = MessageDigest.getInstance("SHA-256")
                .digest(conversationId.toByteArray(Charsets.UTF_8))
                .copyOf(16)
            val iv = ByteArray(12).also { secureRandom.nextBytes(it) }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(keyBytes, "AES"), GCMParameterSpec(128, iv))
            val encrypted = cipher.doFinal(plainText.toByteArray(Charsets.UTF_8))
            Base64.encodeToString(iv + encrypted, Base64.NO_WRAP)
        } catch (_: Exception) {
            plainText
        }
    }
}
