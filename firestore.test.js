const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_creator_1";
const BOB_UID = "bob_viewer_2";
const ADMIN_UID = "admin_sebastien";
const ADMIN_EMAIL = "sebastien@grseirefugeesports.org";

const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

function pastDate(msOffset = 5000) {
  return new Date(Date.now() - msOffset);
}

test("Unauthenticated users cannot read or write any collection", async () => {
  const unauth = testEnv.unauthenticatedContext().firestore();
  await assertFails(unauth.collection("posts").where("visibility", "==", "public").get());
  await assertFails(unauth.collection("public_profiles").where("visibility", "==", "public").get());
  await assertFails(unauth.collection("live_streams").where("visibility", "==", "public").get());
  await assertFails(unauth.collection("posts").doc("p1").set({ caption: "hack" }));
});

test("Public profiles: valid creation, shadow update rejection, and query alignment", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const now = pastDate();

  // Valid Kotlin-mirrored profile creation (no `id` field, verified=false, monetized=false)
  await assertSucceeds(
    aliceDb.collection("public_profiles").doc(ALICE_UID).set({
      userId: ALICE_UID,
      displayName: "Amina Beats",
      handle: "@aminabeats",
      bio: "Afrobeats producer & live performer",
      category: "Music",
      visibility: "public",
      followersCount: 120,
      followingCount: 45,
      totalLikes: 840,
      totalViews: 5200,
      verified: false,
      monetized: false,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Self-verification / ghost field must fail
  await assertFails(
    bobDb.collection("public_profiles").doc(BOB_UID).set({
      userId: BOB_UID,
      displayName: "Bob",
      handle: "@bob",
      visibility: "public",
      followersCount: 0,
      followingCount: 0,
      totalLikes: 0,
      totalViews: 0,
      verified: true,
      monetized: false,
      createdAt: now,
      updatedAt: now,
    })
  );

  await assertFails(
    aliceDb.collection("public_profiles").doc(ALICE_UID).update({
      verified: true,
      updatedAt: pastDate(1000),
    })
  );

  // Cross-user bio modification must fail
  await assertFails(
    bobDb.collection("public_profiles").doc(ALICE_UID).update({
      bio: "Hacked bio",
      updatedAt: pastDate(1000),
    })
  );

  // Filtered query matches rule; unfiltered query rejected
  await assertSucceeds(
    bobDb.collection("public_profiles").where("visibility", "==", "public").get()
  );
  await assertFails(bobDb.collection("public_profiles").get());
});

test("Private account PII, transactions, and notifications strict owner isolation", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const now = pastDate();

  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("private").doc("account").set({
      userId: ALICE_UID,
      email: "amina@example.com",
      phone: "+255700000001",
      twoFactorEnabled: true,
      twoFactorPinHash: "sha256_salted_hash",
      walletBalanceUsd: 150.0,
      adCreditUsd: 50.0,
      totalEarningsUsd: 320.5,
      cardLast4: "4242",
      cardBrand: "Visa",
      smsAlertsEnabled: true,
      emailAlertsEnabled: true,
      preferredLanguage: "sw",
      blockedUids: [],
      createdAt: now,
      updatedAt: now,
    })
  );

  // Bob cannot read or write Alice's private PII
  await assertFails(bobDb.collection("users").doc(ALICE_UID).collection("private").doc("account").get());
  await assertFails(bobDb.collection("users").doc(ALICE_UID).collection("private").get());

  // Transactions are immutable
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("transactions").doc("tx_1").set({
      userId: ALICE_UID,
      type: "DEPOSIT",
      amountUsd: 50.0,
      description: "Ad wallet card top-up",
      referenceLast4: "4242",
      status: "COMPLETED",
      createdAt: now,
    })
  );
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("transactions").doc("tx_1").update({
      amountUsd: 99999.0,
    })
  );
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("transactions").doc("tx_1").delete()
  );

  // Notifications: Bob can send a LIKE notification to Alice, Alice can mark it read
  await assertSucceeds(
    bobDb.collection("users").doc(ALICE_UID).collection("notifications").doc("notif_1").set({
      recipientId: ALICE_UID,
      senderId: BOB_UID,
      senderName: "Bob",
      type: "LIKE",
      title: "New Like",
      body: "Bob liked your video",
      targetId: "post_1",
      read: false,
      createdAt: now,
    })
  );
  await assertFails(bobDb.collection("users").doc(ALICE_UID).collection("notifications").get());
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("notifications").doc("notif_1").update({
      read: true,
    })
  );
});

test("Posts & Comments: creation, engagement increments, query alignment, and future timestamp rejection", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const now = pastDate();

  await assertSucceeds(
    aliceDb.collection("posts").doc("post_1").set({
      authorId: ALICE_UID,
      authorName: "Amina Beats",
      authorHandle: "@aminabeats",
      caption: "New Afrobeats studio session live now!",
      mediaType: "VIDEO",
      localDrawableKey: "img_post_music",
      category: "Music",
      visibility: "public",
      likesCount: 0,
      commentsCount: 0,
      viewsCount: 1,
      sharesCount: 0,
      boosted: false,
      sponsored: false,
      monetizedAd: true,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Reject future timestamp spoofing
  await assertFails(
    aliceDb.collection("posts").doc("post_future").set({
      authorId: ALICE_UID,
      authorName: "Amina Beats",
      authorHandle: "@aminabeats",
      caption: "Future post",
      mediaType: "TEXT",
      category: "Music",
      visibility: "public",
      likesCount: 0,
      commentsCount: 0,
      viewsCount: 0,
      sharesCount: 0,
      boosted: false,
      sponsored: false,
      monetizedAd: false,
      createdAt: new Date(Date.now() + 60000),
      updatedAt: now,
    })
  );

  // Bob can increment likesCount/viewsCount, cannot edit Alice's caption
  await assertSucceeds(
    bobDb.collection("posts").doc("post_1").update({
      likesCount: 1,
      viewsCount: 2,
      updatedAt: pastDate(1000),
    })
  );
  await assertFails(
    bobDb.collection("posts").doc("post_1").update({
      caption: "Tampered caption",
      updatedAt: pastDate(1000),
    })
  );

  // Comment creation & filtered read
  await assertSucceeds(
    bobDb.collection("posts").doc("post_1").collection("comments").doc("c_1").set({
      postId: "post_1",
      postVisibility: "public",
      authorId: BOB_UID,
      authorName: "Bob",
      text: "Fire track!",
      createdAt: pastDate(500),
    })
  );
  await assertSucceeds(
    bobDb.collection("posts").doc("post_1").collection("comments").where("postVisibility", "==", "public").get()
  );

  // Filtered posts query succeeds; unfiltered fails
  await assertSucceeds(bobDb.collection("posts").where("visibility", "==", "public").get());
  await assertFails(bobDb.collection("posts").get());
});

test("Live Streams & Terminal State Locking", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const now = pastDate();

  await assertSucceeds(
    aliceDb.collection("live_streams").doc("live_1").set({
      hostId: ALICE_UID,
      hostName: "Amina Beats",
      hostHandle: "@aminabeats",
      title: "Midnight Beatmaking Live",
      category: "Music",
      status: "LIVE",
      visibility: "public",
      localDrawableKey: "img_live_stage",
      viewerCount: 1,
      giftsTotalUsd: 0.0,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Viewer sends gift while LIVE
  await assertSucceeds(
    bobDb.collection("live_streams").doc("live_1").update({
      giftsTotalUsd: 5.0,
      updatedAt: pastDate(1000),
    })
  );
  await assertSucceeds(
    bobDb.collection("live_streams").doc("live_1").collection("messages").doc("m_1").set({
      streamId: "live_1",
      visibility: "public",
      senderId: BOB_UID,
      senderName: "Bob",
      text: "Sent Spotlight Gift!",
      gift: true,
      giftName: "Spotlight",
      giftAmountUsd: 5.0,
      createdAt: pastDate(900),
    })
  );

  // Host ends stream -> status = ENDED locks viewer updates
  await assertSucceeds(
    aliceDb.collection("live_streams").doc("live_1").update({
      status: "ENDED",
      updatedAt: pastDate(500),
    })
  );
  await assertFails(
    bobDb.collection("live_streams").doc("live_1").update({
      giftsTotalUsd: 10.0,
      updatedAt: pastDate(200),
    })
  );
});

test("Private Conversations & Messages: strict memberUids isolation", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const eveDb = testEnv.authenticatedContext("eve_intruder").firestore();
  const now = pastDate();

  await assertSucceeds(
    aliceDb.collection("conversations").doc("conv_ab").set({
      memberUids: [ALICE_UID, BOB_UID],
      participantAId: ALICE_UID,
      participantAName: "Amina Beats",
      participantBId: BOB_UID,
      participantBName: "Bob",
      lastMessage: "Hey!",
      lastSenderId: ALICE_UID,
      encrypted: true,
      createdAt: now,
      updatedAt: now,
    })
  );

  await assertSucceeds(
    bobDb.collection("conversations").doc("conv_ab").collection("messages").doc("msg_1").set({
      conversationId: "conv_ab",
      memberUids: [ALICE_UID, BOB_UID],
      senderId: BOB_UID,
      senderName: "Bob",
      text: "Hello Amina!",
      encrypted: true,
      createdAt: pastDate(500),
    })
  );

  // Intruder cannot read or list
  await assertFails(eveDb.collection("conversations").doc("conv_ab").get());
  await assertFails(eveDb.collection("conversations").where("memberUids", "array-contains", ALICE_UID).get());
  await assertFails(eveDb.collection("conversations").doc("conv_ab").collection("messages").get());

  // Member query succeeds
  await assertSucceeds(
    bobDb.collection("conversations").where("memberUids", "array-contains", BOB_UID).get()
  );
});

test("Ad Campaigns & Admin Email Spoofing Protection", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const spoofAdminDb = testEnv.authenticatedContext("spoof_uid", {
    email: ADMIN_EMAIL,
    email_verified: false,
  }).firestore();
  const realAdminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: ADMIN_EMAIL,
    email_verified: true,
  }).firestore();
  const now = pastDate();

  await assertSucceeds(
    aliceDb.collection("ad_campaigns").doc("ad_1").set({
      userId: ALICE_UID,
      title: "Global Music Video Boost",
      targetRegion: "Worldwide",
      mediaFormat: "VIDEO",
      dailyBudgetUsd: 25.0,
      status: "ACTIVE",
      impressions: 0,
      clicks: 0,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Spoofed admin with email_verified: false MUST fail admin read/update
  await assertFails(spoofAdminDb.collection("ad_campaigns").doc("ad_1").get());

  // Valid report creation
  await assertSucceeds(
    aliceDb.collection("reports").doc("rep_1").set({
      reporterId: ALICE_UID,
      targetType: "POST",
      targetId: "post_1",
      reason: "Spam link",
      status: "OPEN",
      createdAt: now,
      updatedAt: now,
    })
  );

  // Spoofed admin cannot resolve report; verified admin CAN resolve report & verify profile
  await assertFails(
    spoofAdminDb.collection("reports").doc("rep_1").update({
      status: "RESOLVED",
      updatedAt: pastDate(500),
    })
  );
  await assertSucceeds(
    realAdminDb.collection("reports").doc("rep_1").update({
      status: "RESOLVED",
      updatedAt: pastDate(500),
    })
  );
});
