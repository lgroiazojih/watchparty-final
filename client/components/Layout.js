import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAuth } from '../pages/_app';

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close menu on route change
  useEffect(() => {
    setMenuOpen(false);
  }, [router.asPath]);

  const handleLogout = async () => {
    await logout();
    router.push('/login');
    setMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-dark-bg">
      {/* Header */}
      <header className="bg-dark-card border-b border-dark-border sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 h-12 sm:h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-1.5 sm:gap-2">
            <span className="text-lg sm:text-xl">🎬</span>
            <span className="font-bold text-base sm:text-lg bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent">
              WatchParty
            </span>
          </Link>

          {/* Desktop nav */}
          <div className="hidden sm:flex items-center gap-3 md:gap-4">
            <Link href="/" className="text-sm text-gray-300 hover:text-white transition-colors">
              Rooms
            </Link>
            {user ? (
              <>
                <Link href="/profile" className="text-sm text-gray-300 hover:text-white transition-colors">
                  Profile
                </Link>
                <div className="flex items-center gap-1.5 bg-dark-bg rounded-full px-3 py-1">
                  <span className="text-base">{user.avatar || '👤'}</span>
                  <span className="text-xs text-gray-300 max-w-[100px] truncate">
                    {user.display_name || user.username}
                  </span>
                </div>
                <button onClick={handleLogout} className="text-xs text-gray-400 hover:text-white transition-colors">
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link href="/login" className="text-sm text-gray-300 hover:text-white transition-colors">
                  Login
                </Link>
                <Link href="/register" className="btn-primary text-sm py-1.5 px-3">
                  Sign Up
                </Link>
              </>
            )}
          </div>

          {/* Mobile hamburger */}
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="sm:hidden p-2 -mr-2 text-gray-300 hover:text-white touch-manipulation"
            aria-label="Menu"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {menuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>

        {/* Mobile menu */}
        {menuOpen && (
          <>
            {/* Overlay */}
            <div
              className="sm:hidden fixed inset-0 top-12 bg-black/50 z-30"
              onClick={() => setMenuOpen(false)}
            />
            {/* Menu */}
            <div className="sm:hidden absolute top-full left-0 right-0 bg-dark-card border-b border-dark-border z-40 animate-slide-up shadow-xl">
              <div className="px-4 py-2">
                <Link
                  href="/"
                  className="block py-3 text-sm text-gray-300 hover:text-white border-b border-dark-border"
                >
                  🏠 Rooms
                </Link>
                {user ? (
                  <>
                    <div className="py-3 border-b border-dark-border">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">{user.avatar || '👤'}</span>
                        <div>
                          <div className="text-sm font-medium text-white">
                            {user.display_name || user.username}
                          </div>
                          <div className="text-xs text-gray-500">@{user.username}</div>
                        </div>
                      </div>
                    </div>
                    <Link
                      href="/profile"
                      className="block py-3 text-sm text-gray-300 hover:text-white border-b border-dark-border"
                    >
                      ⚙️ Profile
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="block w-full text-left py-3 text-sm text-danger hover:text-red-400"
                    >
                      🚪 Logout
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/login"
                      className="block py-3 text-sm text-gray-300 hover:text-white border-b border-dark-border"
                    >
                      🔑 Login
                    </Link>
                    <Link
                      href="/register"
                      className="block py-3 text-sm text-primary hover:text-purple-400"
                    >
                      ✨ Sign Up
                    </Link>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </header>

      {/* Main */}
      <main>{children}</main>
    </div>
  );
}
