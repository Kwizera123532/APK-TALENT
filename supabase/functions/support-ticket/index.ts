import {
  getAdminClient,
  getCorsHeaders,
  getUserRoleState,
  jsonResponse,
  ROLE_RANK,
  verifyAuthenticatedUser,
} from '../_shared/security.ts';

const ALLOWED_AGENT_NAMES = new Set(['Sebastien', 'Emedy', 'Eduige', 'Imran', 'Espoir']);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Method not allowed' });
  }

  try {
    const admin = getAdminClient();
    const user = await verifyAuthenticatedUser(req, admin);
    if (!user) {
      return jsonResponse(req, 401, { error: 'Unauthorized' });
    }

    const roleState = await getUserRoleState(admin, user.userId);
    const { data: staffAgent } = ROLE_RANK[roleState.role] >= ROLE_RANK.MODERATOR
      ? await admin.from('tu_support_agents').select('id, display_name, user_id, is_active').eq('user_id', user.userId).eq('is_active', true).maybeSingle()
      : { data: null };
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '').toUpperCase();

    if (action === 'CREATE') {
      const subject = String(body.subject ?? '').trim().slice(0, 120);
      const category = String(body.category ?? 'GENERAL').trim().toUpperCase().slice(0, 40);
      const message = String(body.message ?? '').trim().slice(0, 2000);
      if (!subject || !message) {
        return jsonResponse(req, 400, { error: 'Subject and initial message are required.' });
      }

      const { data: ticket, error } = await admin
        .from('tu_human_support_tickets')
        .insert({
          user_id: user.userId,
          subject,
          category,
          status: 'OPEN',
        })
        .select()
        .single();

      if (error || !ticket) return jsonResponse(req, 500, { error: error?.message ?? 'Could not create ticket.' });

      await admin.from('tu_human_support_messages').insert({
        ticket_id: ticket.id,
        sender_type: 'USER',
        sender_id: user.userId,
        sender_name: String(body.senderName ?? user.email).slice(0, 80),
        body: message,
        delivery_status: 'SENT',
      });

      return jsonResponse(req, 201, { ok: true, ticket });
    }

    if (action === 'REPLY') {
      const ticketId = String(body.ticketId ?? '');
      const text = String(body.message ?? '').trim().slice(0, 2000);
      if (!ticketId || !text) {
        return jsonResponse(req, 400, { error: 'ticketId and message required.' });
      }

      const { data: ticket } = await admin
        .from('tu_human_support_tickets')
        .select('*')
        .eq('id', ticketId)
        .maybeSingle();

      if (!ticket) return jsonResponse(req, 404, { error: 'Ticket not found.' });

      const isStaff = ROLE_RANK[roleState.role] >= ROLE_RANK.MODERATOR && Boolean(staffAgent?.user_id);
      if (ticket.user_id !== user.userId && !isStaff) {
        return jsonResponse(req, 403, { error: 'Forbidden' });
      }

      const { data: msg, error } = await admin
        .from('tu_human_support_messages')
        .insert({
          ticket_id: ticketId,
          sender_type: isStaff ? 'AGENT' : 'USER',
          sender_id: user.userId,
          sender_name: isStaff
            ? staffAgent!.display_name
            : String(body.senderName ?? user.email).slice(0, 80),
          body: text,
          delivery_status: 'DELIVERED',
        })
        .select()
        .single();

      if (error) return jsonResponse(req, 500, { error: error.message });
      return jsonResponse(req, 201, { ok: true, message: msg });
    }

    if (action === 'ASSIGN' || action === 'TRANSFER' || action === 'CLOSE') {
      if (ROLE_RANK[roleState.role] < ROLE_RANK.MODERATOR || !staffAgent?.user_id) {
        return jsonResponse(req, 403, { error: 'An individually provisioned, active support-agent account is required.' });
      }

      const ticketId = String(body.ticketId ?? '');
      const { data: ticket } = await admin
        .from('tu_human_support_tickets')
        .select('*')
        .eq('id', ticketId)
        .maybeSingle();
      if (!ticket) return jsonResponse(req, 404, { error: 'Ticket not found.' });

      if (action === 'CLOSE') {
        await admin
          .from('tu_human_support_tickets')
          .update({ status: 'CLOSED', closed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq('id', ticketId);
        await admin.from('tu_human_support_assignments').insert({
          ticket_id: ticketId,
          previous_agent_name: ticket.assigned_agent_name,
          new_agent_name: ticket.assigned_agent_name ?? 'System',
          actor_user_id: user.userId,
          action: 'CLOSED',
          note: String(body.note ?? '').slice(0, 300) || null,
        });
        return jsonResponse(req, 200, { ok: true, status: 'CLOSED' });
      }

      const agentName = String(body.agentName ?? '').trim();
      if (!ALLOWED_AGENT_NAMES.has(agentName)) {
        return jsonResponse(req, 400, {
          error: 'Agent must be an authorized support team member (Sebastien, Emedy, Eduige, Imran, Espoir).',
        });
      }

      const { data: agent } = await admin
        .from('tu_support_agents')
        .select('id, display_name, user_id, is_active')
        .eq('display_name', agentName)
        .eq('is_active', true)
        .maybeSingle();
      if (!agent?.user_id) {
        return jsonResponse(req, 409, { error: 'That support agent has not been securely linked to an active account yet.' });
      }

      await admin
        .from('tu_human_support_tickets')
        .update({
          assigned_agent_id: agent?.id ?? null,
          assigned_agent_name: agentName,
          status: 'ASSIGNED',
          updated_at: new Date().toISOString(),
        })
        .eq('id', ticketId);

      await admin.from('tu_human_support_assignments').insert({
        ticket_id: ticketId,
        previous_agent_name: ticket.assigned_agent_name,
        new_agent_name: agentName,
        actor_user_id: user.userId,
        action: action === 'TRANSFER' ? 'TRANSFERRED' : 'ASSIGNED',
        note: String(body.note ?? '').slice(0, 300) || null,
      });

      return jsonResponse(req, 200, { ok: true, assignedAgentName: agentName });
    }

    return jsonResponse(req, 400, { error: 'Unsupported action.' });
  } catch (err) {
    return jsonResponse(req, 500, {
      error: err instanceof Error ? err.message : 'Unexpected server error.',
    });
  }
});
