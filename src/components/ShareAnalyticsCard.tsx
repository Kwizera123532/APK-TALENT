import { Loader2, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  fetchCreatorShareAnalytics,
  type ShareAnalyticsSummary,
} from '../utils/videoSharing';

interface ShareAnalyticsCardProps {
  accessToken?: string | null;
  localTotalShares: number;
  isAdmin?: boolean;
}

export function ShareAnalyticsCard({
  accessToken = null,
  localTotalShares,
  isAdmin = false,
}: ShareAnalyticsCardProps) {
  const [scope, setScope] = useState<'self' | 'platform'>('self');
  const [loading, setLoading] = useState(false);
  const [analytics, setAnalytics] = useState<ShareAnalyticsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) {
      setAnalytics(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    void fetchCreatorShareAnalytics(accessToken, scope).then((res) => {
      if (!active) return;
      if (res.ok) {
        setAnalytics(res.analytics);
      } else {
        setAnalytics(null);
        setError(res.error);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [accessToken, scope]);

  const totalShares = analytics ? analytics.totalShares : localTotalShares;
  const totalVisits = analytics ? analytics.totalVisits : 0;
  const platformEntries = analytics
    ? Object.entries(analytics.sharesByPlatform).sort((a, b) => b[1] - a[1])
    : [];
  const maxPlatformCount = Math.max(1, ...platformEntries.map(([, v]) => v));

  return (
    <div className="rounded-2xl border border-[#a855f7]/25 bg-[#12091e] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Share2 className="h-4 w-4 shrink-0 text-[#ff79c6]" />
          <h3 className="truncate font-display text-sm font-bold text-white">
            Share Analytics
          </h3>
        </div>
        {isAdmin && accessToken && (
          <div className="flex rounded-full border border-white/10 bg-black/40 p-0.5 text-[10px] font-bold">
            <button
              type="button"
              onClick={() => setScope('self')}
              className={`rounded-full px-2.5 py-1 cursor-pointer ${
                scope === 'self' ? 'bg-[#ec008c] text-white' : 'text-[#a89bb8]'
              }`}
            >
              Mine
            </button>
            <button
              type="button"
              onClick={() => setScope('platform')}
              className={`rounded-full px-2.5 py-1 cursor-pointer ${
                scope === 'platform' ? 'bg-[#ec008c] text-white' : 'text-[#a89bb8]'
              }`}
            >
              Platform
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-2 text-xs text-[#a89bb8]">
          <Loader2 className="h-4 w-4 animate-spin text-[#ec008c]" />
          <span>Loading recorded share metrics...</span>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-white/10 bg-[#1a1029] p-3">
              <p className="text-[10px] text-[#a89bb8]">Recorded Shares</p>
              <p className="font-display text-xl font-extrabold text-white tabular-nums">
                {totalShares.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#1a1029] p-3">
              <p className="text-[10px] text-[#a89bb8]">Share-Link Visits</p>
              <p className="font-display text-xl font-extrabold text-[#d8b4fe] tabular-nums">
                {totalVisits.toLocaleString()}
              </p>
            </div>
          </div>

          {platformEntries.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold text-[#a89bb8]">By Platform</p>
              {platformEntries.slice(0, 6).map(([platform, count]) => (
                <div key={platform} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="capitalize text-white/90">{platform.replace(/_/g, ' ')}</span>
                    <span className="font-bold tabular-nums text-[#ff79c6]">{count}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#ec008c] to-[#9333ea]"
                      style={{ width: `${Math.round((count / maxPlatformCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-[#a89bb8]">
              {error
                ? 'Server share breakdown is unavailable until tu-video-share is deployed.'
                : 'No platform share events recorded yet. Share counts reflect real user actions only.'}
            </p>
          )}
        </>
      )}
    </div>
  );
}
