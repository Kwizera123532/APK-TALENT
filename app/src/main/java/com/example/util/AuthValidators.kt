package com.example.util

import java.util.Calendar

object AuthValidators {

    fun normalizeHandle(raw: String): String {
        val cleaned = raw.trim()
            .removePrefix("@")
            .lowercase()
            .replace(Regex("\\s+"), "_")
            .replace(Regex("[^a-z0-9._]"), "")
            .take(30)
        return if (cleaned.isEmpty()) "" else "@$cleaned"
    }

    fun isValidHandle(raw: String): Boolean {
        val core = normalizeHandle(raw).removePrefix("@")
        return core.length in 3..30 && core.any { it.isLetter() }
    }

    fun isValidPhoneOptional(raw: String): Boolean {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return true
        val digits = trimmed.count { it.isDigit() }
        return digits in 7..15 && trimmed.all { it.isDigit() || it in "+- ()" }
    }

    /**
     * Supports DD/MM/YYYY or YYYY-MM-DD and checks age >= 13 years.
     */
    fun isEligibleAge(dobInput: String, minimumAge: Int = 13, referenceYear: Int? = null): Boolean {
        val parts = parseDobParts(dobInput) ?: return false
        val (year, month, day) = parts
        if (month !in 1..12 || year < 1900) return false
        val maxDay = when (month) {
            2 -> if ((year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)) 29 else 28
            4, 6, 9, 11 -> 30
            else -> 31
        }
        if (day !in 1..maxDay) return false

        val cal = Calendar.getInstance()
        val curYear = referenceYear ?: cal.get(Calendar.YEAR)
        val curMonth = cal.get(Calendar.MONTH) + 1
        val curDay = cal.get(Calendar.DAY_OF_MONTH)

        if (year > curYear) return false
        var age = curYear - year
        if (referenceYear == null && (curMonth < month || (curMonth == month && curDay < day))) {
            age--
        }
        return age >= minimumAge && age <= 120
    }

    private fun parseDobParts(raw: String): Triple<Int, Int, Int>? {
        val s = raw.trim()
        val slashMatch = Regex("^(\\d{1,2})/(\\d{1,2})/(\\d{4})$").matchEntire(s)
        if (slashMatch != null) {
            val d = slashMatch.groupValues[1].toIntOrNull() ?: return null
            val m = slashMatch.groupValues[2].toIntOrNull() ?: return null
            val y = slashMatch.groupValues[3].toIntOrNull() ?: return null
            return Triple(y, m, d)
        }
        val isoMatch = Regex("^(\\d{4})-(\\d{1,2})-(\\d{1,2})$").matchEntire(s)
        if (isoMatch != null) {
            val y = isoMatch.groupValues[1].toIntOrNull() ?: return null
            val m = isoMatch.groupValues[2].toIntOrNull() ?: return null
            val d = isoMatch.groupValues[3].toIntOrNull() ?: return null
            return Triple(y, m, d)
        }
        return null
    }
}
