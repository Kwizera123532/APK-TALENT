import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Camera,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { AppLanguage } from '../types/talent';
import {
  isEligibleAge,
  isValidHandle,
  isValidPhoneOptional,
  normalizeHandle,
} from '../utils/authValidators';
import { CreatorAvatar } from './MediaHelpers';

interface OnboardingProps {
  language: AppLanguage;
  initialName: string;
  initialEmail: string;
  initialPhotoUrl: string | null;
  onCheckHandle: (handle: string) => boolean;
  onComplete: (data: {
    displayName: string;
    handle: string;
    bio: string;
    category: string;
    phone: string;
    avatarUrl: string | null;
    birthDate: string | null;
    location: string | null;
    interests: string[];
  }) => void;
  onSkip: () => void;
}

const AVAILABLE_INTERESTS = [
  'Music',
  'Dance',
  'Sports',
  'Comedy',
  'Live & Entertainment',
  'Photos & Art',
  'Tech',
  'Fashion',
];

export function OnboardingScreen({
  language,
  initialName,
  initialEmail,
  initialPhotoUrl,
  onCheckHandle,
  onComplete,
  onSkip,
}: OnboardingProps) {
  const isSw = language === 'sw';
  const [step, setStep] = useState<0 | 1>(0);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showTerms, setShowTerms] = useState(false);

  const [fullName, setFullName] = useState(initialName.trim());
  const [username, setUsername] = useState(
    normalizeHandle(initialName || 'creator'),
  );
  const [handleStatus, setHandleStatus] = useState<boolean | null>(null);
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(true);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialPhotoUrl);
  const [location, setLocation] = useState('');
  const [bio, setBio] = useState('');
  const [interests, setInterests] = useState<string[]>([
    'Music',
    'Live & Entertainment',
  ]);
  const fileRef = useRef<HTMLInputElement>(null);

  const normalized = normalizeHandle(username);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setAvatarUrl(url);
  };

  const handleCheck = () => {
    setValidationError(null);
    if (!isValidHandle(username)) {
      setValidationError(
        isSw
          ? 'Username lazima iwe na angalau herufi 3 (herufi/namba).'
          : 'Username must contain at least 3 letters/characters.',
      );
      return;
    }
    setHandleStatus(onCheckHandle(normalized));
  };

  const handleNext = () => {
    setValidationError(null);
    if (step === 0) {
      if (fullName.trim().length < 2) {
        setValidationError(
          isSw
            ? 'Tafadhali weka jina lako kamili.'
            : 'Please enter your full name.',
        );
        return;
      }
      if (!isValidHandle(username)) {
        setValidationError(
          isSw
            ? 'Jina la kipekee (@username) lazima liwe na angalau herufi 3.'
            : 'Username must be at least 3 characters and include a letter.',
        );
        return;
      }
      if (!onCheckHandle(normalized)) {
        setHandleStatus(false);
        setValidationError(
          isSw
            ? `${normalized} tayari inatumika. Chagua jina lingine.`
            : `${normalized} is already taken. Choose another.`,
        );
        return;
      }
      if (!isValidPhoneOptional(phone)) {
        setValidationError(
          isSw
            ? 'Namba ya simu si sahihi.'
            : 'Please enter a valid phone number or leave it blank.',
        );
        return;
      }
      if (birthDate.trim() && !isEligibleAge(birthDate)) {
        setValidationError(
          isSw
            ? 'Weka tarehe sahihi (DD/MM/YYYY). Lazima uwe na umri wa miaka 13+.'
            : 'Enter a valid birth date (DD/MM/YYYY). You must be at least 13 years old.',
        );
        return;
      }
      if (!termsAccepted) {
        setValidationError(
          isSw
            ? 'Kubali Masharti na Sera ya Faragha ili kuendelea.'
            : 'Please accept the Terms & Privacy Policy to continue.',
        );
        return;
      }
      setStep(1);
    } else {
      const primaryCategory = interests[0] ?? 'Creator';
      onComplete({
        displayName: fullName.trim(),
        handle: normalized,
        bio: bio.trim() || `${primaryCategory} Creator on Talent Unbound`,
        category: primaryCategory,
        phone: phone.trim(),
        avatarUrl,
        birthDate: birthDate.trim() || null,
        location: location.trim() || null,
        interests,
      });
    }
  };

  return (
    <div
      className="tu-safe-header min-h-[100dvh] overflow-x-hidden bg-tu-bg pb-[max(24px,env(safe-area-inset-bottom,0px))] text-tu-primary"
    >
      <div className="mx-auto max-w-[600px] space-y-4">
        <div className="flex items-center justify-between">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => {
                setValidationError(null);
                setStep(0);
              }}
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-tu-elevated cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          ) : (
            <div className="w-10" />
          )}
          <span className="font-display text-base font-bold">
            {isSw
              ? `Kamilisha Akaunti (${step + 1}/2)`
              : `Set Up Your Account (${step + 1}/2)`}
          </span>
          <button
            type="button"
            onClick={onSkip}
            className="px-3 py-1.5 text-sm font-semibold text-tu-coral hover:underline cursor-pointer"
          >
            {isSw ? 'Ruka' : 'Skip'}
          </button>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-tu-elevated">
          <div
            className="h-full bg-tu-coral transition-all duration-300"
            style={{ width: step === 0 ? '50%' : '100%' }}
          />
        </div>

        <div className="space-y-4 rounded-3xl border border-tu-outline bg-tu-surface p-5 shadow-lg">
          {validationError && (
            <div className="rounded-xl bg-[#FF4D4F]/15 px-3 py-2.5 text-xs font-medium text-[#FF4D4F]">
              {validationError}
            </div>
          )}

          {step === 0 ? (
            <>
              <h2 className="font-display text-2xl font-bold">
                {isSw ? 'Taarifa za Akaunti' : 'Account Details'}
              </h2>

              {initialEmail && (
                <div className="flex items-center gap-2 rounded-xl bg-[#00D68F]/12 px-3 py-2.5 text-xs font-medium text-[#00D68F]">
                  <BadgeCheck className="h-4 w-4 shrink-0" />
                  <span>
                    {isSw
                      ? `Barua pepe imethibitishwa: ${initialEmail}`
                      : `Verified email: ${initialEmail}`}
                  </span>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-tu-secondary">
                  {isSw ? 'Jina Kamili' : 'Full Name'}
                </label>
                <input
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    setValidationError(null);
                  }}
                  className="w-full rounded-xl border border-tu-outline bg-tu-elevated px-3.5 py-3 text-sm outline-none focus:border-[var(--tu-secondary)]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-tu-secondary">
                  {isSw
                    ? 'Jina la kipekee (@username)'
                    : 'Unique Username (@handle)'}
                </label>
                <div className="flex gap-2">
                  <input
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setHandleStatus(null);
                      setValidationError(null);
                    }}
                    className="flex-1 rounded-xl border border-tu-outline bg-tu-elevated px-3.5 py-3 text-sm outline-none focus:border-[var(--tu-secondary)]"
                  />
                  <button
                    type="button"
                    onClick={handleCheck}
                    className="rounded-xl border border-tu-outline px-4 text-sm font-semibold text-tu-primary hover:bg-tu-elevated cursor-pointer"
                  >
                    {isSw ? 'Kagua' : 'Check'}
                  </button>
                </div>
                {handleStatus !== null && (
                  <div
                    className={`mt-1.5 flex items-center gap-1.5 text-xs font-medium ${
                      handleStatus ? 'text-[#00D68F]' : 'text-[#FF4D4F]'
                    }`}
                  >
                    {handleStatus ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <AlertCircle className="h-4 w-4" />
                    )}
                    <span>
                      {handleStatus
                        ? isSw
                          ? `${normalized} inapatikana!`
                          : `${normalized} is available!`
                        : isSw
                          ? `${normalized} tayari inatumika. Chagua nyingine.`
                          : `${normalized} is already taken.`}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-tu-secondary">
                  {isSw ? 'Namba ya Simu (Hiari)' : 'Phone Number (Optional)'}
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setValidationError(null);
                  }}
                  className="w-full rounded-xl border border-tu-outline bg-tu-elevated px-3.5 py-3 text-sm outline-none focus:border-[var(--tu-secondary)]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-tu-secondary">
                  {isSw
                    ? 'Tarehe ya Kuzaliwa (DD/MM/YYYY)'
                    : 'Date of Birth (DD/MM/YYYY)'}
                </label>
                <input
                  placeholder="15/08/2000"
                  value={birthDate}
                  onChange={(e) => {
                    setBirthDate(e.target.value);
                    setValidationError(null);
                  }}
                  className="w-full rounded-xl border border-tu-outline bg-tu-elevated px-3.5 py-3 text-sm outline-none focus:border-[var(--tu-secondary)]"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="h-4 w-4 accent-[#EC008C]"
                />
                <button
                  type="button"
                  onClick={() => setShowTerms(true)}
                  className="text-[#FF79C6] underline cursor-pointer"
                >
                  {isSw
                    ? 'Ninakubali Masharti na Sera ya Faragha'
                    : 'I accept the Terms & Privacy Policy'}
                </button>
              </label>
            </>
          ) : (
            <>
              <h2 className="font-display text-2xl font-bold">
                {isSw ? 'Kamilisha Wasifu Wako' : 'Profile Setup'}
              </h2>

              <div className="flex items-center gap-4">
                <CreatorAvatar
                  name={fullName || 'Creator'}
                  avatarUrl={avatarUrl}
                  size={70}
                  squareGlow
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoChange}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl border border-tu-outline px-4 py-2.5 text-sm font-semibold hover:bg-tu-elevated cursor-pointer"
                >
                  <Camera className="h-4 w-4" />
                  <span>
                    {isSw ? 'Pakia Picha ya Wasifu' : 'Upload Profile Photo'}
                  </span>
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-tu-secondary">
                  {isSw
                    ? 'Nchi na Mji (mf. Dar es Salaam, Tanzania)'
                    : 'Country & Location (e.g. Nairobi, Kenya)'}
                </label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-3.5 h-4 w-4 text-tu-secondary" />
                  <input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full rounded-xl border border-tu-outline bg-tu-elevated py-3 pl-9 pr-3.5 text-sm outline-none focus:border-[#EC008C]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-tu-secondary">
                  {isSw ? 'Wasifu mfupi (Bio)' : 'Short Biography'}
                </label>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full rounded-xl border border-tu-outline bg-tu-elevated px-3.5 py-2.5 text-sm outline-none focus:border-[#EC008C]"
                />
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold text-tu-primary">
                  {isSw
                    ? 'Chagua vipaji na mambo unayopenda:'
                    : 'Select your talent interests:'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {AVAILABLE_INTERESTS.map((interest) => {
                    const selected = interests.includes(interest);
                    return (
                      <button
                        key={interest}
                        type="button"
                        onClick={() => {
                          if (selected && interests.length > 1) {
                            setInterests(interests.filter((i) => i !== interest));
                          } else if (!selected) {
                            setInterests([...interests, interest]);
                          }
                        }}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                          selected
                            ? 'bg-[#EC008C] text-white tu-glow-pink'
                            : 'border border-tu-outline bg-tu-elevated text-tu-secondary hover:text-tu-primary'
                        }`}
                      >
                        {interest}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={handleNext}
            className="flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#EC008C] font-display text-sm font-bold text-white tu-glow-pink transition hover:bg-[#ff1b99] cursor-pointer"
          >
            {step === 1 && <CheckCircle2 className="h-5 w-5" />}
            <span>
              {step === 1
                ? isSw
                  ? 'Hifadhi na Endelea'
                  : 'Save and Continue'
                : isSw
                  ? 'Endelea'
                  : 'Continue'}
            </span>
          </button>
        </div>
      </div>

      {showTerms && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md space-y-3 rounded-3xl border border-tu-outline bg-tu-surface p-6">
            <h3 className="font-display text-lg font-bold">
              {isSw ? 'Masharti & Sera ya Faragha' : 'Terms & Privacy Policy'}
            </h3>
            <p className="text-sm text-tu-secondary">
              {isSw
                ? 'Talent Unbound inalinda taarifa zako binafsi kwa usimbaji fiche. Maudhui unayochapisha yanafuata heshima ya jamii, na unaweza kudhibiti faragha yako, kuzuia watumiaji, au kuhariri wasifu wakati wowote.'
                : 'Talent Unbound protects your private account information with encryption and strict access controls. Content shared must follow community safety guidelines, and you control your profile, blocked users, and privacy settings at any time.'}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTerms(false)}
                className="rounded-xl px-4 py-2 text-sm text-tu-secondary hover:bg-tu-elevated cursor-pointer"
              >
                {isSw ? 'Funga' : 'Close'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTermsAccepted(true);
                  setShowTerms(false);
                }}
                className="rounded-xl bg-tu-coral px-4 py-2 text-sm font-semibold text-white cursor-pointer"
              >
                {isSw ? 'Nakubali' : 'Accept'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
