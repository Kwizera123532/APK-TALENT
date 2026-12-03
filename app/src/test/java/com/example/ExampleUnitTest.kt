package com.example

import com.example.util.AuthValidators
import com.example.util.SecurityUtils
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ExampleUnitTest {
    @Test
    fun addition_isCorrect() {
        assertEquals(4, 2 + 2)
    }

    @Test
    fun securityUtils_pinAndCardValidation_work() {
        val hash = SecurityUtils.hashPin("2580")
        assertTrue(SecurityUtils.verifyPin("2580", hash))
        assertFalse(SecurityUtils.verifyPin("0000", hash))

        assertTrue(SecurityUtils.validateCardLuhn("4242424242424242"))
        assertFalse(SecurityUtils.validateCardLuhn("4242424242424241"))
        assertEquals("Visa", SecurityUtils.detectCardBrand("4242424242424242"))
    }

    @Test
    fun authValidators_handleAndPhoneAndAge_work() {
        assertEquals("@talent_user", AuthValidators.normalizeHandle(" Talent User!! "))
        assertTrue(AuthValidators.isValidHandle("@amina_music"))
        assertFalse(AuthValidators.isValidHandle("@ab"))
        assertFalse(AuthValidators.isValidHandle("@1234"))

        assertTrue(AuthValidators.isValidPhoneOptional(""))
        assertTrue(AuthValidators.isValidPhoneOptional("+255 712 345 678"))
        assertFalse(AuthValidators.isValidPhoneOptional("12345"))

        assertTrue(AuthValidators.isEligibleAge("14/05/2005", minimumAge = 13, referenceYear = 2026))
        assertTrue(AuthValidators.isEligibleAge("2000-01-20", minimumAge = 13, referenceYear = 2026))
        assertFalse(AuthValidators.isEligibleAge("10/08/2018", minimumAge = 13, referenceYear = 2026))
        assertFalse(AuthValidators.isEligibleAge("31/02/2000", minimumAge = 13, referenceYear = 2026))
        assertFalse(AuthValidators.isEligibleAge("invalid-date", minimumAge = 13, referenceYear = 2026))
    }
}
