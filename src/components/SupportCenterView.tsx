import {
  ArrowLeft,
  Bot,
  Headphones,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseClient } from '../lib/supabaseClient';
import { callTalentUnboundEdgeFunction } from '../lib/supabaseConfig';
import {
  AUTHORIZED_SUPPORT_TEAM,
  type AiSupportMessage,
  type HumanSupportMessage,
  type HumanSupportTicket,
} from '../utils/monetizationUtils';
import { formatLocalDateTime } from '../utils/i18nFormat';

interface SupportCenterViewProps {
  initialMode?: 'ai' | 'human';
  myUserId: string;
  aiMessages: AiSupportMessage[];
  tickets: HumanSupportTicket[];
  ticketMessages: Record<string, HumanSupportMessage[]>;
  aiContext: {
    followersCount: number;
    periodQualifiedViews: number;
    identityStatus: string;
    partnerStatus: string;
  };
  onBack: () => void;
  onAppendAiMessage: (role: AiSupportMessage['role'], content: string) => void;
  onCreateTicket: (params: {
    subject: string;
    category: string;
    message: string;
    attachmentName?: string | null;
  }) => { ticketId?: string; error?: string };
  onReplyTicket: (ticketId: string, body: string, attachmentName?: string | null) => { error?: string };
  onToast: (msg: string) => void;
}

const QUICK_AI_PROMPTS = [
  'How do I qualify for the Partner Program?',
  'What happens if I miss the 3-month window?',
  'Does Premium ($15/mo) verify my account?',
  'How do bank withdrawals and the 15% fee work?',
];

export function SupportCenterView({
  initialMode = 'ai',
  myUserId,
  aiMessages,
  onBack,
  onToast,
}: SupportCenterViewProps) {
  const [mode, setMode] = useState<'ai' | 'human'>(initialMode);
  const [aiInput, setAiInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [remoteAiMessages, setRemoteAiMessages] = useState<AiSupportMessage[]>([]);
  const [aiMessagesLoaded, setAiMessagesLoaded] = useState(false);

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('ACCOUNT');
  const [ticketBody, setTicketBody] = useState('');
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [remoteTickets, setRemoteTickets] = useState<HumanSupportTicket[]>([]);
  const [remoteTicketMessages, setRemoteTicketMessages] = useState<Record<string, HumanSupportMessage[]>>({});
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const onToastRef = useRef(onToast);
  useEffect(() => { onToastRef.current = onToast; }, [onToast]);

  const loadSupportTickets = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !myUserId) return;
    setTicketsLoading(true);
    try {
      const { data: sessionData } = await client.auth.getSession();
      const session = sessionData.session;
      if (!session?.access_token || session.user.id !== myUserId) return;
      const { data: rows, error: ticketsError } = await client
        .from('tu_human_support_tickets').select('*').eq('user_id', myUserId)
        .order('updated_at', { ascending: false });
      if (ticketsError) throw ticketsError;
      const displayName = String(session.user.user_metadata?.display_name ?? session.user.email ?? 'Creator');
      const mappedTickets: HumanSupportTicket[] = (rows ?? []).map((row) => ({
        id: String(row.id),
        userId: String(row.user_id),
        creatorName: displayName,
        subject: String(row.subject ?? ''),
        category: String(row.category ?? 'GENERAL'),
        status: String(row.status ?? 'OPEN') as HumanSupportTicket['status'],
        assignedAgentName: row.assigned_agent_name ? String(row.assigned_agent_name) as HumanSupportTicket['assignedAgentName'] : null,
        priority: String(row.priority ?? 'NORMAL') as HumanSupportTicket['priority'],
        createdAt: Date.parse(String(row.created_at ?? '')) || Date.now(),
        updatedAt: Date.parse(String(row.updated_at ?? '')) || Date.now(),
        closedAt: row.closed_at ? Date.parse(String(row.closed_at)) : null,
      }));
      setRemoteTickets(mappedTickets);
      const ids = mappedTickets.map((ticket) => ticket.id);
      if (ids.length === 0) {
        setRemoteTicketMessages({});
        return;
      }
      const { data: messageRows, error: messagesError } = await client
        .from('tu_human_support_messages').select('*').in('ticket_id', ids)
        .order('created_at', { ascending: true });
      if (messagesError) throw messagesError;
      const grouped: Record<string, HumanSupportMessage[]> = {};
      for (const row of messageRows ?? []) {
        const ticketId = String(row.ticket_id);
        (grouped[ticketId] ??= []).push({
          id: String(row.id),
          ticketId,
          senderType: String(row.sender_type ?? 'SYSTEM') as HumanSupportMessage['senderType'],
          senderId: String(row.sender_id ?? ''),
          senderName: String(row.sender_name ?? 'Support'),
          body: String(row.body ?? ''),
          attachmentName: row.attachment_path ? String(row.attachment_path) : null,
          deliveryStatus: String(row.delivery_status ?? 'SENT') as HumanSupportMessage['deliveryStatus'],
          createdAt: Date.parse(String(row.created_at ?? '')) || Date.now(),
        });
      }
      setRemoteTicketMessages(grouped);
    } catch (err) {
      onToastRef.current(err instanceof Error ? err.message : 'Could not load your support tickets.');
    } finally {
      setTicketsLoading(false);
    }
  }, [myUserId]);

  const loadAiMessages = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !myUserId) return;
    try {
      const { data: sessionData } = await client.auth.getSession();
      if (sessionData.session?.user.id !== myUserId) return;
      const { data, error } = await client.from('tu_ai_support_messages')
        .select('id,role,content,model_name,created_at')
        .eq('user_id', myUserId).order('created_at', { ascending: false }).limit(50);
      if (error) throw error;
      setRemoteAiMessages((data ?? []).slice().reverse().map((row) => ({
        id: String(row.id),
        userId: myUserId,
        role: String(row.role ?? 'assistant') as AiSupportMessage['role'],
        content: String(row.content ?? ''),
        modelName: row.model_name ? String(row.model_name) : null,
        createdAt: Date.parse(String(row.created_at ?? '')) || Date.now(),
      })));
    } catch (err) {
      onToastRef.current(err instanceof Error ? err.message : 'Could not load saved AI support messages.');
    } finally {
      setAiMessagesLoaded(true);
    }
  }, [myUserId]);

  useEffect(() => {
    void loadSupportTickets();
    void loadAiMessages();
  }, [loadSupportTickets, loadAiMessages]);

  const visibleAiMessages = aiMessagesLoaded ? remoteAiMessages : aiMessages;

  const myTickets = remoteTickets;
  const activeTicket = myTickets.find((t) => t.id === activeTicketId) ?? myTickets[0] ?? null;
  const activeTicketMessages = activeTicket ? remoteTicketMessages[activeTicket.id] ?? [] : [];

  async function sendToAi(promptText: string) {
    const clean = promptText.trim();
    if (!clean || aiBusy) return;
    setAiInput('');
    setAiMessagesLoaded(true);
    setRemoteAiMessages((prev) => [...prev, { id: `pending_user_${Date.now()}`, userId: myUserId, role: 'user', content: clean, modelName: null, createdAt: Date.now() }]);
    setAiBusy(true);
    try {
      const client = getSupabaseClient();
      if (!client) throw new Error('Supabase Auth is not configured.');
      const { data: sessionData } = await client.auth.getSession();
      const session = sessionData.session;
      if (!session?.access_token || session.user.id !== myUserId) {
        throw new Error('Sign in again to use CHAT WITH TU.');
      }
      const result = await callTalentUnboundEdgeFunction<{ ok?: boolean; reply?: string; message?: string; error?: string }>(
        'chat-with-tu',
        { accessToken: session.access_token, body: { message: clean } },
      );
      if (!result.ok || !result.data?.reply) {
        setRemoteAiMessages((prev) => [...prev, { id: `error_${Date.now()}`, userId: myUserId, role: 'system_error', content: result.ok ? result.data?.message ?? result.data?.error ?? 'CHAT WITH TU is currently unavailable. Please switch to CHAT TO HUMAN.' : result.error ?? 'CHAT WITH TU is currently unavailable. Please switch to CHAT TO HUMAN.', modelName: null, createdAt: Date.now() }]);
        return;
      }
      await loadAiMessages();
    } catch (err) {
      setRemoteAiMessages((prev) => [...prev, { id: `error_${Date.now()}`, userId: myUserId, role: 'system_error', content: err instanceof Error ? err.message : 'Could not reach the AI support service. Please switch to CHAT TO HUMAN.', modelName: null, createdAt: Date.now() }]);
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <div className="flex h-full w-full flex-col bg-black text-white">
      {/* Header (safe-area below selfie camera/notch) */}
      <div className="tu-safe-header flex items-center justify-between pb-3 border-b border-white/10">
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="text-center min-w-0">
          <h1 className="font-display font-extrabold text-white truncate" style={{ fontSize: 'var(--tu-text-username)' }}>
            {mode === 'ai' ? 'CHAT WITH TU' : 'CHAT TO HUMAN'}
          </h1>
          <p className="text-[10px] text-[#a89bb8]">
            {mode === 'ai' ? 'AI Support Assistant' : 'Authorized Support Team'}
          </p>
        </div>
        <div className="min-w-[48px]" />
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-2 px-4 py-3">
        <button
          type="button"
          onClick={() => setMode('ai')}
          className={`flex items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-extrabold transition cursor-pointer ${
            mode === 'ai'
              ? 'bg-gradient-to-r from-[#9333ea] to-[#ec008c] text-white tu-glow-pink'
              : 'bg-[#170e26] text-[#b8a9cc]'
          }`}
        >
          <Bot className="h-4 w-4" />
          <span>CHAT WITH TU</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('human')}
          className={`flex items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-extrabold transition cursor-pointer ${
            mode === 'human'
              ? 'bg-gradient-to-r from-[#9333ea] to-[#ec008c] text-white tu-glow-pink'
              : 'bg-[#170e26] text-[#b8a9cc]'
          }`}
        >
          <Headphones className="h-4 w-4" />
          <span>CHAT TO HUMAN</span>
        </button>
      </div>

      {mode === 'ai' ? (
        <div className="flex flex-1 flex-col overflow-hidden px-4 pb-[max(24px,env(safe-area-inset-bottom,0px))]">
          <div className="flex-1 space-y-2.5 overflow-y-auto no-scrollbar pb-3">
            {visibleAiMessages.length === 0 && (
              <div className="rounded-2xl tu-card-purple p-4 space-y-3">
                <div className="flex items-center gap-2 text-[#ff79c6]">
                  <Bot className="h-5 w-5" />
                  <p className="font-display text-sm font-bold text-white">Ask TALENT UNBOUND Support</p>
                </div>
                <p className="text-xs text-[#d8c8eb]">
                  Get instant answers about Partner qualification (10K / 200K / 3 months), Premium ($15/mo), Verified Badges, and bank withdrawals (15% fee, 3–7 business days).
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_AI_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendToAi(q)}
                      className="rounded-xl border border-[#a855f7]/35 bg-black/40 px-2.5 py-1.5 text-left text-[11px] text-[#e9d5ff] hover:border-[#ec008c] cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {visibleAiMessages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[#ec008c] text-white'
                      : m.role === 'system_error'
                        ? 'border border-[#ffb800]/35 bg-[#ffb800]/12 text-[#fde68a]'
                        : 'border border-[#a855f7]/30 bg-[#170e26] text-white/95'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  <p className="mt-1 text-[9px] opacity-65">
                    {formatLocalDateTime(m.createdAt)}
                  </p>
                </div>
              </div>
            ))}
            {aiBusy && (
              <div className="text-[11px] text-[#c084fc] px-2">Thinking...</div>
            )}
          </div>

          <div className="flex items-center gap-2 pt-2">
            <input
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void sendToAi(aiInput);
              }}
              placeholder="Ask CHAT WITH TU..."
              className="flex-1 rounded-2xl border border-[#a855f7]/35 bg-[#170e26] px-4 py-3 text-xs text-white outline-none focus:border-[#ec008c]"
            />
            <button
              type="button"
              disabled={aiBusy || !aiInput.trim()}
              onClick={() => void sendToAi(aiInput)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#ec008c] text-white disabled:opacity-40 cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-28 no-scrollbar">
          {/* Authorized Team Banner */}
          <div className="rounded-2xl border border-[#10d981]/30 bg-[#10d981]/10 p-3 space-y-1">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#6ee7b7]">
              <ShieldCheck className="h-3.5 w-3.5" /> Authorized Support Contacts
            </p>
            <p className="text-[11px] text-[#d1fae5]">
              Authorized team roster: {AUTHORIZED_SUPPORT_TEAM.join(', ')}. Your ticket is saved securely; a staff member will appear here once an authorized moderator assigns it.
            </p>
          </div>

          {/* New Ticket Form */}
          <div className="rounded-2xl tu-card-purple p-4 space-y-2.5">
            <h3 className="font-display text-sm font-bold text-white">Open a Support Ticket</h3>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject (e.g. Payout review, Account appeal)"
              className="w-full rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
            >
              <option value="ACCOUNT">Account &amp; Security</option>
              <option value="PARTNER">Partner Program</option>
              <option value="PAYOUT">Wallet &amp; Bank Withdrawal</option>
              <option value="VERIFICATION">Verification Badge</option>
              <option value="APPEAL">Suspension / Content Appeal</option>
              <option value="GENERAL">General Support</option>
            </select>
            <textarea
              value={ticketBody}
              onChange={(e) => setTicketBody(e.target.value)}
              rows={3}
              placeholder="Describe how our team can help..."
              className="w-full rounded-xl border border-[#a855f7]/25 bg-[#1c102d] px-3 py-2 text-xs text-white outline-none"
            />
            <p className="text-[10px] text-[#a89bb8]">File attachments are not enabled yet. Please include the relevant details in your message.</p>
            <button
              type="button"
              disabled={!subject.trim() || !ticketBody.trim() || ticketsLoading}
              onClick={() => void (async () => {
                const client = getSupabaseClient();
                const { data: sessionData } = client ? await client.auth.getSession() : { data: { session: null } };
                const session = sessionData.session;
                if (!session?.access_token || session.user.id !== myUserId) {
                  onToast('Sign in again before creating a support ticket.');
                  return;
                }
                const result = await callTalentUnboundEdgeFunction<{ ok?: boolean; ticket?: { id?: string } }>(
                  'support-ticket',
                  { accessToken: session.access_token, body: { action: 'CREATE', subject, category, message: ticketBody, senderName: String(session.user.user_metadata?.display_name ?? session.user.email ?? 'Creator') } },
                );
                if (!result.ok || !result.data?.ticket?.id) {
                  onToast(result.ok ? 'Support ticket could not be created.' : result.error ?? 'Support ticket could not be created.');
                  return;
                }
                setSubject('');
                setTicketBody('');
                setActiveTicketId(String(result.data.ticket.id));
                await loadSupportTickets();
                onToast('Support ticket created and saved securely.');
              })()}
              className="h-10 w-full rounded-xl bg-[#ec008c] text-xs font-extrabold text-white cursor-pointer disabled:opacity-40"
            >
              {ticketsLoading ? 'Loading…' : 'Send to Human Support'}
            </button>
          </div>

          {/* Existing Tickets */}
          {myTickets.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
                Your Support Tickets ({myTickets.length})
              </p>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {myTickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTicketId(t.id)}
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
                      activeTicket?.id === t.id ? 'bg-[#ec008c] text-white' : 'bg-[#170e26] text-[#b8a9cc]'
                    }`}
                  >
                    {t.subject.slice(0, 22)}
                  </button>
                ))}
              </div>

              {activeTicket && (
                <div className="rounded-2xl border border-[#a855f7]/30 bg-[#12091e] p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-2">
                    <div>
                      <p className="text-xs font-bold text-white">{activeTicket.subject}</p>
                      <p className="text-[10px] text-[#a89bb8]">
                        {activeTicket.category} • {activeTicket.status}
                        {activeTicket.assignedAgentName ? (
                          <span className="ml-1 inline-flex items-center gap-0.5 text-[#6ee7b7]">
                            • <UserCheck className="h-3 w-3" /> {activeTicket.assignedAgentName}
                          </span>
                        ) : (
                          ' • Awaiting specialist assignment'
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="max-h-52 space-y-2 overflow-y-auto no-scrollbar">
                    {activeTicketMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-xl px-3 py-2 text-[11px] ${
                          msg.senderType === 'AGENT'
                            ? 'border border-[#10d981]/30 bg-[#10d981]/10 text-[#ecfdf5]'
                            : 'bg-white/10 text-white'
                        }`}
                      >
                        <p className="font-bold text-[10px] opacity-80">{msg.senderName}</p>
                        <p className="mt-0.5 whitespace-pre-wrap">{msg.body}</p>
                        {msg.attachmentName && (
                          <p className="mt-1 text-[9px] text-[#d8b4fe]">📎 {msg.attachmentName}</p>
                        )}
                        <p className="mt-0.5 text-[9px] opacity-60">
                          {msg.deliveryStatus} • {formatLocalDateTime(msg.createdAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                  {activeTicket.status !== 'CLOSED' && (
                    <div className="flex gap-2">
                      <input
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write a reply..."
                        className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white outline-none"
                      />
                      <button
                        type="button"
                        disabled={!replyText.trim() || ticketsLoading}
                        onClick={() => void (async () => {
                          const client = getSupabaseClient();
                          const { data: sessionData } = client ? await client.auth.getSession() : { data: { session: null } };
                          const session = sessionData.session;
                          if (!session?.access_token || session.user.id !== myUserId) {
                            onToast('Sign in again before replying to support.');
                            return;
                          }
                          const result = await callTalentUnboundEdgeFunction<{ ok?: boolean }>(
                            'support-ticket',
                            { accessToken: session.access_token, body: { action: 'REPLY', ticketId: activeTicket.id, message: replyText, senderName: String(session.user.user_metadata?.display_name ?? session.user.email ?? 'Creator') } },
                          );
                          if (!result.ok) {
                            onToast(result.error ?? 'Your reply could not be sent.');
                            return;
                          }
                          setReplyText('');
                          await loadSupportTickets();
                        })()}
                        className="rounded-xl bg-[#ec008c] px-3.5 text-xs font-bold text-white cursor-pointer disabled:opacity-40"
                      >
                        Send
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
