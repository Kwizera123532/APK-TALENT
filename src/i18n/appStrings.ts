import type { AppLanguage } from '../types/talent';

export interface AppStrings {
  appName: string;
  tagline: string;
  signInTitle: string;
  signInSubtitle: string;
  signInWithGoogle: string;
  securityBadge: string;
  tabFeed: string;
  tabLive: string;
  tabChat: string;
  tabStudio: string;
  tabProfile: string;
  feedModeSocial: string;
  feedModeReels: string;
  liveNow: string;
  createPost: string;
  postPlaceholder: string;
  pickPhotoOrVideo: string;
  publishPost: string;
  sponsoredLabel: string;
  monetizedAdLabel: string;
  viewsLabel: string;
  likesLabel: string;
  commentsLabel: string;
  shareLabel: string;
  followersLabel: string;
  followingLabel: string;
  totalLikesLabel: string;
  goLive: string;
  liveTitleHint: string;
  startBroadcast: string;
  endBroadcast: string;
  sendGift: string;
  sendMessageHint: string;
  chatsTitle: string;
  encryptedBanner: string;
  studioTitle: string;
  earningsTitle: string;
  adCreditTitle: string;
  depositCardBtn: string;
  createAdBtn: string;
  requestPayoutBtn: string;
  eligibilityTitle: string;
  analyticsTitle: string;
  adminDashboardBtn: string;
  editProfile: string;
  securityPrivacy: string;
  twoFactorTitle: string;
  blockedUsersTitle: string;
  notificationsTitle: string;
  offlineBanner: string;
  savedOfflineTitle: string;
  signOut: string;
  blockUser: string;
  reportContent: string;
  saveOffline: string;
  follow: string;
  following: string;
}

export function stringsFor(lang: AppLanguage): AppStrings {
  switch (lang) {
    case 'sw':
      return {
        appName: 'Talent Unbound',
        tagline: 'Jukwaa la Kimataifa la Vipaji, Live & Gumzo',
        signInTitle: 'Jukwaa Lako. Kipaji Chako.',
        signInSubtitle:
          'Gundua vipaji, shiriki ubunifu wako, ungana na watu na mkue pamoja.',
        signInWithGoogle: 'Ingia',
        securityBadge:
          'Akaunti Salama • Gumzo Lenye Usimbaji Fiche • Faragha Kamili',
        tabFeed: 'Nyumbani',
        tabLive: 'Mubashara',
        tabChat: 'Jumbe',
        tabStudio: 'Mapato',
        tabProfile: 'Wasifu',
        feedModeSocial: 'Machapisho',
        feedModeReels: 'Reels',
        liveNow: 'Wako Live Sasa',
        createPost: 'Chapisha Picha au Video',
        postPlaceholder: 'Shiriki kipaji chako na wafuasi duniani...',
        pickPhotoOrVideo: 'Chagua Picha / Video',
        publishPost: 'Chapisha',
        sponsoredLabel: 'Tangazo (Sponsored)',
        monetizedAdLabel: 'Video/Picha Yenye Matangazo',
        viewsLabel: 'Watazamaji',
        likesLabel: 'Penda',
        commentsLabel: 'Maoni',
        shareLabel: 'Shiriki',
        followersLabel: 'Wafuasi',
        followingLabel: 'Unaowafuata',
        totalLikesLabel: 'Jumla ya Likes',
        goLive: 'Rusha Live Sasa',
        liveTitleHint: 'Kichwa cha matangazo yako mubashara...',
        startBroadcast: 'Anza Live',
        endBroadcast: 'Maliza Live',
        sendGift: 'Tuma Zawadi',
        sendMessageHint: 'Andika ujumbe...',
        chatsTitle: 'Jumbe za Faragha',
        encryptedBanner:
          'Mawasiliano ya faragha yamelindwa kwa usimbaji fiche',
        studioTitle: 'Studio ya Mapato & Matangazo',
        earningsTitle: 'Mapato ya Creator',
        adCreditTitle: 'Salio la Matangazo (Ads)',
        depositCardBtn: 'Weka Pesa kwa Kadi',
        createAdBtn: 'Tangaza Chapisho (Boost)',
        requestPayoutBtn: 'Toa Mapato',
        eligibilityTitle: 'Vigezo vya Monetization Duniani',
        analyticsTitle: 'Takwimu za Siku 7',
        adminDashboardBtn: 'Dashibodi ya Msimamizi (Admin)',
        editProfile: 'Hariri Wasifu',
        securityPrivacy: 'Usalama, 2FA & Faragha',
        twoFactorTitle: 'Uthibitisho wa Hatua Mbili (2FA)',
        blockedUsersTitle: 'Watumiaji Waliozuiwa',
        notificationsTitle: 'Arifa za Papo Hapo',
        offlineBanner:
          'Hali ya Nje ya Mtandao (Offline) — Machapisho yaliyohifadhiwa yanapatikana',
        savedOfflineTitle: 'Zilizohifadhiwa Offline',
        signOut: 'Toka kwenye Akaunti',
        blockUser: 'Zuia Mtumiaji',
        reportContent: 'Ripoti Maudhui',
        saveOffline: 'Hifadhi Offline',
        follow: 'Fuata',
        following: 'Unafuata',
      };
    case 'en':
      return {
        appName: 'Talent Unbound',
        tagline: 'Global Creators, Live Streaming & Private Chat',
        signInTitle: 'Where Creativity Meets Community',
        signInSubtitle:
          'Discover talent, share your creativity, connect with people and grow together.',
        signInWithGoogle: 'Log In',
        securityBadge:
          'Protected Account • Encrypted Sessions • Global Community',
        tabFeed: 'Feed',
        tabLive: 'Live',
        tabChat: 'Chats',
        tabStudio: 'Studio',
        tabProfile: 'Profile',
        feedModeSocial: 'Feed',
        feedModeReels: 'Reels',
        liveNow: 'Live Now',
        createPost: 'Create Photo or Video Post',
        postPlaceholder: 'Share your talent with the world...',
        pickPhotoOrVideo: 'Pick Photo / Video',
        publishPost: 'Publish',
        sponsoredLabel: 'Sponsored Ad',
        monetizedAdLabel: 'Ad Monetized',
        viewsLabel: 'Views',
        likesLabel: 'Likes',
        commentsLabel: 'Comments',
        shareLabel: 'Share',
        followersLabel: 'Followers',
        followingLabel: 'Following',
        totalLikesLabel: 'Total Likes',
        goLive: 'Go Live Now',
        liveTitleHint: 'Enter your live stream title...',
        startBroadcast: 'Start Live',
        endBroadcast: 'End Live',
        sendGift: 'Send Gift',
        sendMessageHint: 'Type a message...',
        chatsTitle: 'Private Messages',
        encryptedBanner:
          'Private conversations protected with end-to-end security',
        studioTitle: 'Creator Monetization & Ads Studio',
        earningsTitle: 'Creator Earnings',
        adCreditTitle: 'Ad Wallet Credit',
        depositCardBtn: 'Deposit via Card',
        createAdBtn: 'Boost Post / Create Ad',
        requestPayoutBtn: 'Withdraw Payout',
        eligibilityTitle: 'Worldwide Monetization Criteria',
        analyticsTitle: '7-Day Audience Analytics',
        adminDashboardBtn: 'Admin & Moderation Console',
        editProfile: 'Edit Profile',
        securityPrivacy: 'Security, 2FA & Privacy',
        twoFactorTitle: 'Two-Factor Verification (2FA)',
        blockedUsersTitle: 'Blocked Users',
        notificationsTitle: 'Instant Notifications',
        offlineBanner:
          'Offline Mode — Saved posts & cached feed available',
        savedOfflineTitle: 'Saved Offline',
        signOut: 'Sign Out',
        blockUser: 'Block User',
        reportContent: 'Report Content',
        saveOffline: 'Save Offline',
        follow: 'Follow',
        following: 'Following',
      };
    case 'fr':
      return {
        appName: 'Talent Unbound',
        tagline: 'Réseau Mondial de Créateurs, Directs & Messages',
        signInTitle: 'Votre Scène. Votre Talent.',
        signInSubtitle:
          'Découvrez des talents, partagez votre créativité, connectez-vous et grandissez ensemble.',
        signInWithGoogle: 'Se connecter',
        securityBadge:
          'Compte Protégé • Sessions Chiffrées • Confidentialité',
        tabFeed: 'Accueil',
        tabLive: 'En direct',
        tabChat: 'Messages',
        tabStudio: 'Studio',
        tabProfile: 'Profil',
        feedModeSocial: 'Fil',
        feedModeReels: 'Reels',
        liveNow: 'En Direct',
        createPost: 'Publier Photo ou Vidéo',
        postPlaceholder: 'Partagez votre talent avec le monde...',
        pickPhotoOrVideo: 'Choisir Photo / Vidéo',
        publishPost: 'Publier',
        sponsoredLabel: 'Sponsorisé',
        monetizedAdLabel: 'Monétisé par Pub',
        viewsLabel: 'Vues',
        likesLabel: "J'aime",
        commentsLabel: 'Commentaires',
        shareLabel: 'Partager',
        followersLabel: 'Abonnés',
        followingLabel: 'Abonnements',
        totalLikesLabel: "Total J'aime",
        goLive: 'Passer en Direct',
        liveTitleHint: 'Titre de votre diffusion en direct...',
        startBroadcast: 'Démarrer Live',
        endBroadcast: 'Terminer',
        sendGift: 'Envoyer Cadeau',
        sendMessageHint: 'Écrire un message...',
        chatsTitle: 'Messages Privés',
        encryptedBanner:
          'Messages privés protégés par chiffrement sécurisé',
        studioTitle: 'Studio Revenus & Publicités',
        earningsTitle: 'Revenus Créateur',
        adCreditTitle: 'Crédit Publicitaire',
        depositCardBtn: 'Dépôt par Carte',
        createAdBtn: 'Booster un Post',
        requestPayoutBtn: 'Retirer Fonds',
        eligibilityTitle: 'Critères de Monétisation Mondiale',
        analyticsTitle: 'Statistiques sur 7 Jours',
        adminDashboardBtn: 'Console Administrateur',
        editProfile: 'Modifier le Profil',
        securityPrivacy: 'Sécurité, 2FA & Confidentialité',
        twoFactorTitle: 'Vérification en 2 Étapes (2FA)',
        blockedUsersTitle: 'Utilisateurs Bloqués',
        notificationsTitle: 'Notifications en Direct',
        offlineBanner:
          'Mode Hors Ligne — Publications enregistrées disponibles',
        savedOfflineTitle: 'Enregistrés Hors Ligne',
        signOut: 'Déconnexion',
        blockUser: 'Bloquer',
        reportContent: 'Signaler',
        saveOffline: 'Enregistrer',
        follow: 'Suivre',
        following: 'Abonné',
      };
    case 'es':
      return {
        appName: 'Talent Unbound',
        tagline: 'Red Global de Creadores, En Vivo y Mensajes',
        signInTitle: 'Tu Escenario. Tu Talento.',
        signInSubtitle:
          'Descubre talento, comparte tu creatividad, conéctate con personas y crezcan juntos.',
        signInWithGoogle: 'Iniciar Sesión',
        securityBadge:
          'Cuenta Protegida • Sesiones Cifradas • Privacidad',
        tabFeed: 'Inicio',
        tabLive: 'En Vivo',
        tabChat: 'Chats',
        tabStudio: 'Estudio',
        tabProfile: 'Perfil',
        feedModeSocial: 'Muro',
        feedModeReels: 'Reels',
        liveNow: 'En Vivo Ahora',
        createPost: 'Crear Publicación',
        postPlaceholder: 'Comparte tu talento con el mundo...',
        pickPhotoOrVideo: 'Elegir Foto / Video',
        publishPost: 'Publicar',
        sponsoredLabel: 'Patrocinado',
        monetizedAdLabel: 'Anuncio Monetizado',
        viewsLabel: 'Vistas',
        likesLabel: 'Me gusta',
        commentsLabel: 'Comentarios',
        shareLabel: 'Compartir',
        followersLabel: 'Seguidores',
        followingLabel: 'Siguiendo',
        totalLikesLabel: 'Total Me gusta',
        goLive: 'Transmitir en Vivo',
        liveTitleHint: 'Título de tu transmisión...',
        startBroadcast: 'Iniciar Vivo',
        endBroadcast: 'Finalizar',
        sendGift: 'Enviar Regalo',
        sendMessageHint: 'Escribe un mensaje...',
        chatsTitle: 'Mensajes Privados',
        encryptedBanner:
          'Conversaciones privadas protegidas con cifrado',
        studioTitle: 'Estudio de Monetización y Anuncios',
        earningsTitle: 'Ingresos del Creador',
        adCreditTitle: 'Crédito Publicitario',
        depositCardBtn: 'Depositar con Tarjeta',
        createAdBtn: 'Impulsar Publicación',
        requestPayoutBtn: 'Retirar Ingresos',
        eligibilityTitle: 'Requisitos de Monetización Global',
        analyticsTitle: 'Analíticas de 7 Días',
        adminDashboardBtn: 'Panel de Administración',
        editProfile: 'Editar Perfil',
        securityPrivacy: 'Seguridad, 2FA y Privacidad',
        twoFactorTitle: 'Verificación en 2 Pasos (2FA)',
        blockedUsersTitle: 'Usuarios Bloqueados',
        notificationsTitle: 'Notificaciones Instantáneas',
        offlineBanner:
          'Modo Sin Conexión — Publicaciones guardadas disponibles',
        savedOfflineTitle: 'Guardado Offline',
        signOut: 'Cerrar Sesión',
        blockUser: 'Bloquear Usuario',
        reportContent: 'Reportar',
        saveOffline: 'Guardar Offline',
        follow: 'Seguir',
        following: 'Siguiendo',
      };
  }
}
