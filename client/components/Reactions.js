import { useState, useEffect, useCallback } from 'react';

const REACTIONS = [
  { emoji: '❤️', label: 'Love' },
  { emoji: '👍', label: 'Like' },
  { emoji: '😂', label: 'Haha' },
  { emoji: '👏', label: 'Clap' },
  { emoji: '🔥', label: 'Fire' },
];

export default function Reactions({ roomId, user, getSocket }) {
  const [floatingReactions, setFloatingReactions] = useState([]);
  const [animating, setAnimating] = useState({});

  useEffect(() => {
    if (!roomId) return;
    const s = getSocket();

    const handleReaction = ({ emoji, user: reactor, id }) => {
      const x = 10 + Math.random() * 80;
      setFloatingReactions(prev => {
        // Limit to 15 reactions to prevent performance issues
        const limited = prev.length > 15 ? prev.slice(-12) : prev;
        return [...limited, { emoji, id, x, user: reactor }];
      });
      setTimeout(() => {
        setFloatingReactions(prev => prev.filter(r => r.id !== id));
      }, 2200);
    };

    s.on('reaction', handleReaction);
    return () => s.off('reaction');
  }, [roomId, getSocket]);

  const handleReaction = useCallback((emoji) => {
    if (!user) return;

    // Button scale animation
    const key = emoji + '-' + Date.now();
    setAnimating(prev => ({ ...prev, [key]: true }));
    setTimeout(() => {
      setAnimating(prev => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }, 350);

    // Send to others
    getSocket().emit('reaction', { roomId, emoji });

    // Show locally
    const x = 10 + Math.random() * 80;
    const id = Date.now() + Math.random();
    setFloatingReactions(prev => {
      const limited = prev.length > 15 ? prev.slice(-12) : prev;
      return [...limited, { emoji, id, x, user }];
    });
    setTimeout(() => {
      setFloatingReactions(prev => prev.filter(r => r.id !== id));
    }, 2200);
  }, [roomId, user, getSocket]);

  return (
    <>
      {/* Floating reactions overlay */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-50">
        {floatingReactions.map(r => (
          <div
            key={r.id}
            className="absolute text-2xl sm:text-3xl"
            style={{
              left: `${r.x}%`,
              bottom: '15%',
              pointerEvents: 'none',
              animation: 'floatUp 2s forwards',
              opacity: 1,
            }}
          >
            {r.emoji}
          </div>
        ))}
      </div>

      {/* Reaction buttons */}
      <div className="flex items-center justify-center gap-1.5 sm:gap-2 mt-2 sm:mt-3 px-3 sm:px-4">
        {REACTIONS.map(({ emoji, label }) => (
          <button
            key={emoji}
            onClick={() => handleReaction(emoji)}
            disabled={!user}
            title={label}
            className={`
              w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center text-xl sm:text-2xl
              bg-dark-card border border-dark-border
              hover:bg-dark-border hover:scale-110
              active:scale-90 active:bg-primary/20
              transition-all duration-200
              disabled:opacity-40 disabled:cursor-not-allowed
              touch-manipulation
            `}
          >
            {emoji}
          </button>
        ))}
      </div>
    </>
  );
}
