import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from './_app';
import Layout from '../components/Layout';

const EMOJI_OPTIONS = [
  '😀','😎','🦊','🐱','🐶','🦁','🐸','🐙','🦄','🤖',
  '🎃','👻','💀','🤡','👽','🎭','🦸','🧛','🧟','🤠',
  '👾','🎮','🎵','🔥','⚡','🌟','💎','🎯','🌈','🍕',
  '🚀','🧙','🧝','🦸‍♀️','🦊','🐲','🦋','🌺','🍕','🎸',
];

export default function Profile() {
  const { user, login } = useAuth();
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [selectedEmoji, setSelectedEmoji] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });

  useEffect(() => {
    if (user) {
      setDisplayName(user.display_name || user.username);
      setSelectedEmoji(user.avatar || '');
    }
  }, [user]);

  if (!user) {
    return (
      <Layout>
        <div className="max-w-xl mx-auto px-4 py-20 text-center text-gray-400 animate-fade-in">
          <div className="text-4xl mb-4">👤</div>
          <p className="mb-4">Please log in to view your profile.</p>
          <a href="/login" className="btn-primary inline-block">Log In</a>
        </div>
      </Layout>
    );
  }

  const handleSave = async () => {
    if (!displayName.trim()) {
      setMessage({ text: 'Display name cannot be empty', type: 'error' });
      return;
    }
    setSaving(true);
    setMessage({ text: '', type: '' });
    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          display_name: displayName.trim(),
          avatar: selectedEmoji || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save');
      // Update user in context
      login({ ...user, ...data.user });
      setMessage({ text: 'Profile saved successfully!', type: 'success' });
    } catch (err) {
      setMessage({ text: err.message, type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file size (2MB max)
    if (file.size > 2 * 1024 * 1024) {
      setMessage({ text: 'Image must be under 2MB', type: 'error' });
      return;
    }

    setUploading(true);
    setMessage({ text: '', type: '' });
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const res = await fetch('/api/profile/upload', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      // Update user in context
      login({ ...user, ...data.user });
      setSelectedEmoji('');
      setMessage({ text: 'Avatar uploaded!', type: 'success' });
    } catch (err) {
      setMessage({ text: err.message, type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const handleEmojiSelect = (emoji) => {
    setSelectedEmoji(emoji);
    setMessage({ text: '', type: '' });
  };

  const getAvatarSrc = () => {
    if (user.avatar_path) return `/api/avatars/${user.avatar_path}`;
    return null;
  };

  return (
    <Layout>
      <div className="max-w-lg mx-auto px-4 py-6 sm:py-8 animate-fade-in">
        <h1 className="text-2xl font-bold mb-6">Edit Profile</h1>

        <div className="card space-y-6">
          {/* Current Avatar Preview */}
          <div className="flex flex-col items-center">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-dark-border flex items-center justify-center text-4xl sm:text-5xl mb-3 overflow-hidden border-2 border-dark-border">
              {getAvatarSrc() ? (
                <img
                  src={getAvatarSrc()}
                  alt="Avatar"
                  className="w-full h-full object-cover"
                  onError={(e) => { e.target.style.display = 'none'; }}
                />
              ) : selectedEmoji ? (
                <span>{selectedEmoji}</span>
              ) : user.avatar ? (
                <span>{user.avatar}</span>
              ) : (
                <span className="text-gray-500">👤</span>
              )}
            </div>
            <p className="text-gray-400 text-sm">@{user.username}</p>
          </div>

          {/* Display Name */}
          <div>
            <label className="block text-sm text-gray-400 mb-1.5">Display Name</label>
            <input
              type="text"
              className="input-field"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your display name"
              maxLength={30}
            />
            <p className="text-xs text-gray-600 mt-1">This is how others see you</p>
          </div>

          {/* Upload Avatar */}
          <div>
            <label className="block text-sm text-gray-400 mb-2">Upload Photo</label>
            <label className="btn-ghost cursor-pointer inline-flex items-center gap-2 py-2.5">
              {uploading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Uploading...
                </>
              ) : (
                <>📷 Choose Image</>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                onChange={handleUpload}
                className="hidden"
                disabled={uploading}
              />
            </label>
            <p className="text-xs text-gray-600 mt-1">Max 2MB. JPEG, PNG, GIF, or WebP.</p>
          </div>

          {/* Emoji Avatar */}
          <div>
            <label className="block text-sm text-gray-400 mb-2">Or choose an emoji avatar</label>
            <div className="grid grid-cols-8 sm:grid-cols-10 gap-1.5">
              {EMOJI_OPTIONS.map(emoji => (
                <button
                  key={emoji}
                  onClick={() => handleEmojiSelect(emoji)}
                  className={`w-full aspect-square rounded-lg flex items-center justify-center text-lg sm:text-xl transition-all duration-200 ${
                    selectedEmoji === emoji
                      ? 'bg-primary/30 border-2 border-primary scale-110 shadow-lg shadow-primary/20'
                      : 'bg-dark-border hover:bg-dark-border/80 border-2 border-transparent hover:scale-105'
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          {/* Message */}
          {message.text && (
            <div className={`text-sm px-4 py-3 rounded-lg animate-fade-in ${
              message.type === 'success'
                ? 'bg-success/20 border border-success/30 text-success'
                : 'bg-danger/20 border border-danger/30 text-danger'
            }`}>
              {message.text}
            </div>
          )}

          {/* Save Button */}
          <button
            onClick={handleSave}
            className="btn-primary w-full py-3"
            disabled={saving}
          >
            {saving ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Saving...
              </span>
            ) : 'Save Changes'}
          </button>
        </div>
      </div>
    </Layout>
  );
}
