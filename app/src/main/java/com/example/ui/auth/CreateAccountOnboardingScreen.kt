package com.example.ui.auth

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.example.i18n.AppLanguage
import com.example.ui.components.CreatorAvatar
import com.example.ui.theme.CyanSecondary
import com.example.ui.theme.EmeraldSuccess
import com.example.util.AuthValidators

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CreateAccountOnboardingScreen(
    language: AppLanguage,
    initialName: String,
    initialEmail: String,
    initialPhotoUrl: String?,
    handleCheckStatus: Pair<String, Boolean?>?,
    onCheckHandle: (String) -> Unit,
    onClearHandleCheck: () -> Unit,
    onCompleteAccount: (
        displayName: String,
        handle: String,
        bio: String,
        category: String,
        phone: String,
        avatarUrl: String?,
        pin: String?,
        birthDate: String?,
        gender: String?,
        location: String?,
        interests: List<String>,
        termsAccepted: Boolean
    ) -> Unit,
    onSkip: () -> Unit
) {
    val isSw = language == AppLanguage.SW
    var step by remember { mutableIntStateOf(0) }
    var validationError by remember { mutableStateOf<String?>(null) }
    var isSaving by remember { mutableStateOf(false) }
    var showTermsDialog by remember { mutableStateOf(false) }

    BackHandler(enabled = step > 0) {
        validationError = null
        step--
    }

    var fullNameInput by remember { mutableStateOf(initialName.trim()) }
    var usernameInput by remember {
        mutableStateOf(
            AuthValidators.normalizeHandle(initialName.ifBlank { "creator" })
        )
    }
    var phone by remember { mutableStateOf("") }
    var birthDate by remember { mutableStateOf("") }
    var termsAccepted by remember { mutableStateOf(true) }

    var pickedPhotoUri by remember { mutableStateOf<Uri?>(null) }
    var countryLocation by remember { mutableStateOf("") }
    var bio by remember { mutableStateOf("") }
    var selectedInterests by remember { mutableStateOf(listOf("Music", "Live & Entertainment")) }

    val availableInterests = listOf(
        "Music",
        "Dance",
        "Sports",
        "Comedy",
        "Live & Entertainment",
        "Photos & Art",
        "Tech",
        "Fashion"
    )

    val photoPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) pickedPhotoUri = uri
    }

    val normalizedHandle = AuthValidators.normalizeHandle(usernameInput)
    val checkMatchesCurrent = handleCheckStatus != null &&
        AuthValidators.normalizeHandle(handleCheckStatus.first) == normalizedHandle
    val isCheckingHandle = checkMatchesCurrent && handleCheckStatus?.second == null
    val isHandleAvailable = if (checkMatchesCurrent) handleCheckStatus?.second else null

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(20.dp)
                .widthIn(max = 520.dp)
                .align(Alignment.TopCenter),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                if (step > 0) {
                    IconButton(onClick = {
                        validationError = null
                        step--
                    }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                } else {
                    Spacer(Modifier.width(48.dp))
                }
                Text(
                    text = if (isSw) "Kamilisha Akaunti (${step + 1}/2)" else "Set Up Your Account (${step + 1}/2)",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )
                TextButton(onClick = onSkip) {
                    Text(if (isSw) "Ruka" else "Skip")
                }
            }

            LinearProgressIndicator(
                progress = { (step + 1) / 2f },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
            )

            Card(
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    if (validationError != null) {
                        Surface(
                            color = MaterialTheme.colorScheme.error.copy(alpha = 0.14f),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = validationError ?: "",
                                color = MaterialTheme.colorScheme.error,
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }

                    if (step == 0) {
                        Text(
                            text = if (isSw) "Taarifa za Akaunti" else "Account Details",
                            style = MaterialTheme.typography.headlineSmall,
                            fontWeight = FontWeight.Bold
                        )

                        if (initialEmail.isNotBlank()) {
                            Surface(
                                color = EmeraldSuccess.copy(alpha = 0.12f),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Icon(Icons.Default.Verified, null, tint = EmeraldSuccess, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        text = if (isSw) "Barua pepe imethibitishwa: $initialEmail" else "Verified email: $initialEmail",
                                        style = MaterialTheme.typography.labelMedium,
                                        color = EmeraldSuccess
                                    )
                                }
                            }
                        }

                        OutlinedTextField(
                            value = fullNameInput,
                            onValueChange = { fullNameInput = it; validationError = null },
                            label = { Text(if (isSw) "Jina Kamili" else "Full Name") },
                            singleLine = true,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("onboarding_full_name")
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            OutlinedTextField(
                                value = usernameInput,
                                onValueChange = {
                                    usernameInput = it
                                    validationError = null
                                    onClearHandleCheck()
                                },
                                label = { Text(if (isSw) "Jina la kipekee (@username)" else "Unique Username (@handle)") },
                                singleLine = true,
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("onboarding_handle")
                            )
                            OutlinedButton(
                                onClick = {
                                    if (AuthValidators.isValidHandle(usernameInput)) {
                                        onCheckHandle(normalizedHandle)
                                    } else {
                                        validationError = if (isSw) {
                                            "Username lazima iwe na angalau herufi 3 (herufi/namba)."
                                        } else {
                                            "Username must contain at least 3 letters/characters."
                                        }
                                    }
                                },
                                enabled = !isCheckingHandle,
                                modifier = Modifier.height(54.dp)
                            ) {
                                if (isCheckingHandle) {
                                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                                } else {
                                    Text(if (isSw) "Kagua" else "Check")
                                }
                            }
                        }

                        if (isHandleAvailable != null) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    imageVector = if (isHandleAvailable) Icons.Default.CheckCircle else Icons.Default.ErrorOutline,
                                    contentDescription = null,
                                    tint = if (isHandleAvailable) EmeraldSuccess else MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    text = if (isHandleAvailable) {
                                        if (isSw) "$normalizedHandle inapatikana!" else "$normalizedHandle is available!"
                                    } else {
                                        if (isSw) "$normalizedHandle tayari inatumika. Chagua nyingine." else "$normalizedHandle is already taken."
                                    },
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (isHandleAvailable) EmeraldSuccess else MaterialTheme.colorScheme.error
                                )
                            }
                        }

                        OutlinedTextField(
                            value = phone,
                            onValueChange = { phone = it; validationError = null },
                            label = { Text(if (isSw) "Namba ya Simu (Hiari)" else "Phone Number (Optional)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )

                        OutlinedTextField(
                            value = birthDate,
                            onValueChange = { birthDate = it; validationError = null },
                            label = { Text(if (isSw) "Tarehe ya Kuzaliwa (DD/MM/YYYY)" else "Date of Birth (DD/MM/YYYY)") },
                            placeholder = { Text("15/08/2000") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Checkbox(
                                checked = termsAccepted,
                                onCheckedChange = { termsAccepted = it; validationError = null }
                            )
                            Text(
                                text = if (isSw) {
                                    "Ninakubali Masharti na Sera ya Faragha"
                                } else {
                                    "I accept the Terms & Privacy Policy"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = CyanSecondary,
                                textDecoration = TextDecoration.Underline,
                                modifier = Modifier
                                    .clickable { showTermsDialog = true }
                                    .padding(vertical = 8.dp)
                            )
                        }
                    } else {
                        Text(
                            text = if (isSw) "Kamilisha Wasifu Wako" else "Profile Setup",
                            style = MaterialTheme.typography.headlineSmall,
                            fontWeight = FontWeight.Bold
                        )

                        Row(verticalAlignment = Alignment.CenterVertically) {
                            CreatorAvatar(
                                name = fullNameInput.ifBlank { "Creator" },
                                avatarUrl = pickedPhotoUri?.toString() ?: initialPhotoUrl,
                                size = 72.dp,
                                isLiveRing = true
                            )
                            Spacer(Modifier.width(14.dp))
                            OutlinedButton(
                                onClick = {
                                    photoPicker.launch(
                                        PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                                    )
                                }
                            ) {
                                Icon(Icons.Default.PhotoCamera, null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(if (isSw) "Pakia Picha ya Wasifu" else "Upload Profile Photo")
                            }
                        }

                        OutlinedTextField(
                            value = countryLocation,
                            onValueChange = { countryLocation = it; validationError = null },
                            leadingIcon = { Icon(Icons.Default.LocationOn, contentDescription = null) },
                            label = { Text(if (isSw) "Nchi na Mji (mf. Dar es Salaam, Tanzania)" else "Country & Location (e.g. Nairobi, Kenya)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )

                        OutlinedTextField(
                            value = bio,
                            onValueChange = { bio = it.take(300) },
                            label = { Text(if (isSw) "Wasifu mfupi (Bio)" else "Short Biography") },
                            minLines = 2,
                            maxLines = 3,
                            modifier = Modifier.fillMaxWidth()
                        )

                        Text(
                            text = if (isSw) "Chagua vipaji na mambo unayopenda:" else "Select your talent interests:",
                            style = MaterialTheme.typography.labelLarge
                        )

                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            availableInterests.forEach { interest ->
                                val selected = interest in selectedInterests
                                FilterChip(
                                    selected = selected,
                                    onClick = {
                                        selectedInterests = if (selected && selectedInterests.size > 1) {
                                            selectedInterests - interest
                                        } else if (!selected) {
                                            selectedInterests + interest
                                        } else {
                                            selectedInterests
                                        }
                                    },
                                    label = { Text(interest) }
                                )
                            }
                        }
                    }

                    Spacer(Modifier.height(4.dp))

                    Button(
                        onClick = {
                            validationError = null
                            if (step == 0) {
                                if (fullNameInput.trim().length < 2) {
                                    validationError = if (isSw) {
                                        "Tafadhali weka jina lako kamili."
                                    } else {
                                        "Please enter your full name."
                                    }
                                    return@Button
                                }
                                if (!AuthValidators.isValidHandle(usernameInput)) {
                                    validationError = if (isSw) {
                                        "Jina la kipekee (@username) lazima liwe na angalau herufi 3."
                                    } else {
                                        "Username must be at least 3 characters and include a letter."
                                    }
                                    return@Button
                                }
                                if (isHandleAvailable == false) {
                                    validationError = if (isSw) {
                                        "$normalizedHandle tayari inatumika. Chagua jina lingine."
                                    } else {
                                        "$normalizedHandle is already taken. Choose another."
                                    }
                                    return@Button
                                }
                                if (!AuthValidators.isValidPhoneOptional(phone)) {
                                    validationError = if (isSw) {
                                        "Namba ya simu si sahihi."
                                    } else {
                                        "Please enter a valid phone number or leave it blank."
                                    }
                                    return@Button
                                }
                                if (birthDate.isNotBlank() && !AuthValidators.isEligibleAge(birthDate)) {
                                    validationError = if (isSw) {
                                        "Weka tarehe sahihi (DD/MM/YYYY). Lazima uwe na umri wa miaka 13+."
                                    } else {
                                        "Enter a valid birth date (DD/MM/YYYY). You must be at least 13 years old."
                                    }
                                    return@Button
                                }
                                if (!termsAccepted) {
                                    validationError = if (isSw) {
                                        "Kubali Masharti na Sera ya Faragha ili kuendelea."
                                    } else {
                                        "Please accept the Terms & Privacy Policy to continue."
                                    }
                                    return@Button
                                }
                                onCheckHandle(normalizedHandle)
                                step = 1
                            } else {
                                isSaving = true
                                val primaryCategory = selectedInterests.firstOrNull() ?: "Creator"
                                onCompleteAccount(
                                    fullNameInput.trim(),
                                    normalizedHandle,
                                    bio.trim().ifBlank { "$primaryCategory Creator on Talent Unbound" },
                                    primaryCategory,
                                    phone.trim(),
                                    pickedPhotoUri?.toString() ?: initialPhotoUrl,
                                    null,
                                    birthDate.trim().takeIf { it.isNotBlank() },
                                    null,
                                    countryLocation.trim().takeIf { it.isNotBlank() },
                                    selectedInterests,
                                    termsAccepted
                                )
                            }
                        },
                        enabled = !isSaving,
                        shape = RoundedCornerShape(16.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (step == 1) EmeraldSuccess else MaterialTheme.colorScheme.primary
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(54.dp)
                            .testTag("onboarding_next_button")
                    ) {
                        if (isSaving) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(22.dp),
                                color = Color.White,
                                strokeWidth = 2.dp
                            )
                        } else if (step == 1) {
                            Icon(Icons.Default.CheckCircle, null, tint = Color.White)
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = if (isSw) "Hifadhi na Endelea" else "Save and Continue",
                                color = Color.White,
                                fontWeight = FontWeight.Bold
                            )
                        } else {
                            Text(
                                text = if (isSw) "Endelea" else "Continue",
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
        }
    }

    if (showTermsDialog) {
        AlertDialog(
            onDismissRequest = { showTermsDialog = false },
            title = { Text(if (isSw) "Masharti & Sera ya Faragha" else "Terms & Privacy Policy") },
            text = {
                Text(
                    text = if (isSw) {
                        "Talent Unbound inalinda taarifa zako binafsi kwa usimbaji fiche. Maudhui unayochapisha yanafuata heshima ya jamii, na unaweza kudhibiti faragha yako, kuzuia watumiaji, au kuhariri wasifu wakati wowote."
                    } else {
                        "Talent Unbound protects your private account information with encryption and strict access controls. Content shared must follow community safety guidelines, and you control your profile, blocked users, and privacy settings at any time."
                    },
                    style = MaterialTheme.typography.bodyMedium
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    termsAccepted = true
                    showTermsDialog = false
                }) {
                    Text(if (isSw) "Nakubali" else "Accept")
                }
            },
            dismissButton = {
                TextButton(onClick = { showTermsDialog = false }) {
                    Text(if (isSw) "Funga" else "Close")
                }
            }
        )
    }
}
