import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from './_app';
import Layout from '../components/Layout';
import CreateRoomModal from '../components/CreateRoomModal';

export default function Home() {
  const { user } = useAuth();
  const router = useRouter();
  const [rooms, setRooms] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/rooms', { credentials: 'include' })
      .then(r => r.json())
      .then(data => setRooms(data.rooms || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleRoomCreated = (room) => {
    setShowCreate(false);
    router.push(`/room/?id=${room.id}`);
  };

  const joinRoom = (roomId, isPrivate) => {
    router.push(`/room/?id=${roomId}`);
  };

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-6 animate-fade-in">
        {/* Header */}
        <div className="flex items-center justify-between mb-5 sm:mb-8">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold">Watch Rooms</h1>
            <p className="text-gray-400 text-xs sm:text-sm mt-0.5">
              {rooms.length} room{rooms.length !== 1 ? 's' : ''} available
            </p>
          </div>
          {user && (
            <button
              onClick={() => setShowCreate(true)}
              className="btn-primary text-sm py-2 px-3 sm:px-4"
            >
              <span className="hidden sm:inline">+ Create Room</span>
              <span className="sm:hidden">+ New</span>
            </button>
          )}
        </div>

        {/* Room List */}
        {loading ? (
          <div className="flex justify-center py-16 sm:py-20">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : rooms.length === 0 ? (
          <div className="text-center py-16 sm:py-20 text-gray-400">
            <div className="text-5xl sm:text-6xl mb-4">🎬</div>
            <p className="text-base sm:text-lg mb-2">No rooms yet</p>
            <p className="text-sm text-gray-500 mb-4">
              {user ? 'Create the first room to get started!' : 'Log in to create a room.'}
            </p>
            {user && (
              <button onClick={() => setShowCreate(true)} className="btn-primary">
                Create First Room
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {rooms.map(room => (
              <div
                key={room.id}
                className="card hover:border-primary/50 transition-all duration-200 cursor-pointer group"
                onClick={() => joinRoom(room.id, room.is_private)}
              >
                <div className="flex items-start justify-between mb-2 sm:mb-3">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-sm sm:text-base truncate group-hover:text-primary transition-colors">
                      {room.name}
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      by {room.creator_name}
                    </p>
                  </div>
                  {room.is_private ? (
                    <span className="text-xs bg-warning/20 text-yellow-400 px-1.5 py-0.5 rounded flex-shrink-0 ml-2">
                      🔒 Private
                    </span>
                  ) : (
                    <span className="text-xs bg-success/20 text-success px-1.5 py-0.5 rounded flex-shrink-0 ml-2">
                      🌐 Public
                    </span>
                  )}
                </div>

                {room.video_url && (
                  <p className="text-[10px] sm:text-xs text-gray-600 truncate mb-2 sm:mb-3">
                    🎥 {room.video_url}
                  </p>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-[10px] sm:text-xs text-gray-600">
                    {new Date(room.created_at).toLocaleDateString()}
                  </span>
                  <button
                    className="text-xs btn-primary py-1 px-2.5 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => {
                      e.stopPropagation();
                      joinRoom(room.id, room.is_private);
                    }}
                  >
                    Join
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Create Room Modal */}
        {showCreate && (
          <CreateRoomModal
            onClose={() => setShowCreate(false)}
            onCreated={handleRoomCreated}
          />
        )}
      </div>
    </Layout>
  );
}
