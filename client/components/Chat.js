import { useState, useEffect, useRef } from 'react';

const QUICK_EMOJIS = ['😀','😂','❤️','👍','🔥','🎉','😍','🤔','👀','💯','😎','🥳'];

export default function Chat({ roomId, user, getSocket }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!roomId) return;
    const s = getSocket();

    s.on('chat-history', (history) => {
      setMessages(history);
    });

    s.on('chat-message', (msg) => {
      setMessages(prev => {
        // Avoid duplicates
        const last = prev[prev.length - 1];
        if (last && last.content === msg.content && last.username === msg.username) {
          const timeDiff = new Date(msg.created_at) - new Date(last.created_at);
          if (timeDiff < 500) return prev;
        }
        return [...prev, msg];
      });
    });

    return () => {
      s.off('chat-history');
      s.off('chat-message');
    };
  }, [roomId, getSocket]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = () => {
    if (!input.trim() || !user) return;
    const msg = {
      user_id: user.id,
      username: user.display_name || user.username,
      avatar: user.avatar,
      content: input.trim(),
    };
    getSocket().emit('chat-message', { roomId, message: msg });
    setInput('');
    setShowEmojis(false);
    inputRef.current?.focus();
  };

  const insertEmoji = (emoji) => {
    setInput(prev => prev + emoji);
    inputRef.current?.focus();
  };

  const formatTime = (timestamp) => {
    if (!timestamp) return '';
    try {
      const d = new Date(timestamp);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  return (
    <div className="bg-dark-card border border-dark-border rounded-xl flex flex-col h-[350px] sm:h-[400px] lg:h-[calc(100vh-220px)] lg:max-h-[600px]">
      {/* Header */}
      <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-dark-border flex items-center justify-between flex-shrink-0">
        <span className="text-xs sm:text-sm font-medium text-gray-300">💬 Chat</span>
        <span className="text-[10px] sm:text-xs text-gray-500">{messages.length} msg</span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-2.5 sm:p-3 space-y-2.5 min-h-0">
        {messages.length === 0 && (
          <div className="text-center text-gray-500 text-xs sm:text-sm py-8">
            No messages yet. Say hello! 👋
          </div>
        )}
        {messages.map((msg, i) => (
          <div key={msg.id || i} className="flex gap-2 animate-fade-in">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-dark-border flex items-center justify-center text-xs sm:text-sm flex-shrink-0">
              {msg.avatar || '👤'}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="text-xs sm:text-sm font-medium text-primary truncate">
                  {msg.username}
                </span>
                <span className="text-[10px] text-gray-600 flex-shrink-0">
                  {formatTime(msg.created_at)}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-gray-200 break-words">{msg.content}</p>
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Quick Emoji Bar */}
      {showEmojis && (
        <div className="px-2 sm:px-3 py-2 border-t border-dark-border flex flex-wrap gap-1">
          {QUICK_EMOJIS.map(e => (
            <button
              key={e}
              onClick={() => insertEmoji(e)}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded hover:bg-dark-border flex items-center justify-center transition-colors text-base sm:text-lg"
            >
              {e}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      {user ? (
        <div className="p-2 sm:p-3 border-t border-dark-border flex-shrink-0">
          <div className="flex gap-1.5 sm:gap-2">
            <button
              onClick={() => setShowEmojis(!showEmojis)}
              className={`px-2 sm:px-2.5 py-2 rounded-lg transition-colors flex-shrink-0 ${
                showEmojis ? 'bg-primary/20 text-primary' : 'text-gray-400 hover:text-white hover:bg-dark-border'
              }`}
              title="Emoji"
            >
              😊
            </button>
            <input
              ref={inputRef}
              type="text"
              className="input-field text-xs sm:text-sm flex-1 min-w-0 py-2"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
              placeholder="Type a message..."
              maxLength={500}
            />
            <button
              onClick={sendMessage}
              className="btn-primary text-xs sm:text-sm px-3 py-2 flex-shrink-0"
              disabled={!input.trim()}
            >
              Send
            </button>
          </div>
        </div>
      ) : (
        <div className="p-3 border-t border-dark-border text-center text-xs sm:text-sm text-gray-500">
          <a href="/login" className="text-primary hover:underline">Log in</a> to chat
        </div>
      )}
    </div>
  );
}
