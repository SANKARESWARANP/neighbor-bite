import { useEffect, useRef, useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { useConfig } from '../../../shared/config/ConfigContext';
import { Icon } from '../../../shared/icons/Icon';
import { getApiError } from '../../../shared/utils/api/errors';
import {
  deleteAiConversation,
  getAiConversation,
  getAiUsage,
  listAiConversations,
  sendAiChat,
  type AiConversationItem,
  type AiMessageItem,
  type AiQuota,
} from '../api/ai.api';
import './AssistantPage.scss';

const STARTERS = [
  'What food is available right now?',
  'How long can cooked rice stay safe at room temperature?',
  'Suggest a quick recipe using bread and vegetables',
];

export default function AssistantPage() {
  const turnedOff = !useConfig().config.ai.assistant;
  const [quota, setQuota] = useState<AiQuota | null>(null);
  const [conversations, setConversations] = useState<AiConversationItem[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AiMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getAiUsage(controller.signal), listAiConversations(controller.signal)])
      .then(([q, convs]) => {
        setQuota(q);
        setConversations(convs);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(getApiError(err, 'Could not load AI assistant.').message);
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function selectConversation(id: number) {
    setActiveId(id);
    setError(null);
    try {
      const data = await getAiConversation(id);
      setMessages(data.messages);
    } catch (err) {
      setError(getApiError(err, 'Could not load conversation.').message);
    }
  }

  function startNewChat() {
    setActiveId(null);
    setMessages([]);
    setError(null);
  }

  async function handleDelete(id: number) {
    try {
      await deleteAiConversation(id);
      setConversations((prev) => prev.filter((c) => c.ai_conversation_id !== id));
      if (activeId === id) startNewChat();
    } catch (err) {
      setError(getApiError(err, 'Could not delete conversation.').message);
    }
  }

  async function submitMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError(null);
    const optimisticId = -Date.now();
    setMessages((prev) => [
      ...prev,
      { ai_message_id: optimisticId, role: 'USER', content: trimmed, created_at: new Date().toISOString() },
    ]);
    setInput('');

    try {
      const res = await sendAiChat({
        ...(activeId ? { conversation_id: activeId } : {}),
        message: trimmed,
      });

      setActiveId(res.conversation.ai_conversation_id);
      setMessages((prev) => [
        ...prev.filter((m) => m.ai_message_id !== optimisticId),
        res.user_message,
        res.assistant_message,
      ]);

      setConversations((prev) => {
        const rest = prev.filter((c) => c.ai_conversation_id !== res.conversation.ai_conversation_id);
        return [res.conversation, ...rest];
      });

      setQuota((q) =>
        q ? { ...q, used_today: q.used_today + 1, remaining_today: Math.max(0, q.remaining_today - 1) } : q,
      );
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.ai_message_id !== optimisticId));
      setInput(trimmed);
      setError(getApiError(err, 'Could not send message.').message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="ai-page">
      <div className="ai-head">
        <div>
          <h1>
            <Icon name="sparkles" /> NeighborBite Assistant
          </h1>
          <p>Ask about available food, food safety, storage tips, or quick recipes.</p>
        </div>
        {quota && (
          <span className="ai-quota">
            {quota.remaining_today} / {quota.daily_limit} left today
          </span>
        )}
      </div>

      {quota && !quota.configured && (
        <Alert variant="info">
          AI is not configured yet. Add <code>GEMINI_API_KEY</code> to <code>neighbor-bite-backend/.env</code> and
          restart the backend to enable chat.
        </Alert>
      )}

      {turnedOff && (
        <Alert variant="info">The AI Assistant is turned off right now. You can still read your past chats.</Alert>
      )}

      {error && <Alert variant="danger">{error}</Alert>}

      <div className="ai-shell">
        <aside className="ai-side">
          <Button type="button" variant="outline" size="sm" onClick={startNewChat}>
            + New chat
          </Button>
          <div className="ai-conv-list">
            {conversations.map((conv) => (
              <div
                key={conv.ai_conversation_id}
                className={`ai-conv-row${activeId === conv.ai_conversation_id ? ' is-active' : ''}`}
              >
                <button
                  type="button"
                  className="ai-conv-btn"
                  onClick={() => selectConversation(conv.ai_conversation_id)}
                  title={conv.title ?? 'Conversation'}
                >
                  {conv.title || 'Untitled chat'}
                </button>
                <button
                  type="button"
                  className="ai-conv-del"
                  onClick={() => handleDelete(conv.ai_conversation_id)}
                  aria-label="Delete conversation"
                  title="Delete"
                >
                  <Icon name="trash" size="sm" />
                </button>
              </div>
            ))}
          </div>
        </aside>

        <section className="ai-main">
          <div className="ai-messages">
            {messages.length === 0 ? (
              <div className="ai-empty">
                <Icon name="sparkles" size="lg" />
                <h2>How can I help today?</h2>
                <p>I can check what food is currently listed on NeighborBite or help with food safety and recipes.</p>
                <div className="ai-starters">
                  {STARTERS.map((s) => (
                    <button key={s} type="button" className="ai-starter" disabled={turnedOff} onClick={() => submitMessage(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.ai_message_id} className={`ai-msg ${m.role === 'USER' ? 'is-user' : 'is-assistant'}`}>
                  {m.content}
                </div>
              ))
            )}
            {sending && <div className="ai-msg is-assistant">Thinking…</div>}
            <div ref={endRef} />
          </div>

          <form
            className="ai-compose"
            onSubmit={(e) => {
              e.preventDefault();
              submitMessage(input);
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about available food, storage, or recipes…"
              maxLength={2000}
              disabled={sending || turnedOff}
            />
            <Button type="submit" disabled={sending || turnedOff || !input.trim()}>
              {sending ? 'Sending…' : 'Send'}
            </Button>
          </form>
        </section>
      </div>
    </div>
  );
}
