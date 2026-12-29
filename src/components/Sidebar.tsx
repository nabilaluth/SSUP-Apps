import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bookmark,
  Disc3,
  FolderPlus,
  Heart,
  History,
  Home,
  ListMusic,
  ListPlus,
  ListVideo,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { ActiveView, CustomPlaylist } from '../types/video';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SidebarProps {
  activeView: ActiveView;
  queueCount: number;
  savedCount: number;
  playlists: CustomPlaylist[];
  authUser: User | null;
  isAuthLoading: boolean;
  isLoadingLinked: boolean;
  linkedSummary?: string;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (view: ActiveView) => void;
  onOpenPlaylist: (playlistId: string) => void;
  onCreatePlaylist: (name: string) => void;
  onOpenBatchModal: () => void;
  onConnectYouTube: () => void;
  onRefreshLinked: () => void;
  onDisconnectYouTube: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveView; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'music', label: 'Music & Podcasts', icon: Disc3 },
  { id: 'queue', label: 'Queue', icon: ListVideo },
  { id: 'library', label: 'Library', icon: Bookmark },
  { id: 'history', label: 'History', icon: History },
];

export function Sidebar({
  activeView,
  queueCount,
  savedCount,
  playlists,
  authUser,
  isAuthLoading,
  isLoadingLinked,
  linkedSummary,
  isMobileOpen,
  onCloseMobile,
  onNavigate,
  onOpenPlaylist,
  onCreatePlaylist,
  onOpenBatchModal,
  onConnectYouTube,
  onRefreshLinked,
  onDisconnectYouTube,
}: SidebarProps) {
  const [showNewPlaylist, setShowNewPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const handleSelect = (view: ActiveView) => {
    onNavigate(view);
    onCloseMobile();
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    onCreatePlaylist(trimmed);
    setNewPlaylistName('');
    setShowNewPlaylist(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#F5F5F7] text-[#1D1D1F]">
      {/* Brand Wordmark */}
      <div className="flex h-16 items-center justify-between px-4 border-b border-black/[0.07]">
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="flex items-center gap-2 text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A52A2A]"
        >
          <Heart className="h-6 w-6 shrink-0 fill-[#A52A2A] text-[#A52A2A]" aria-hidden="true" />
          <span className="font-brand text-[23px] font-extrabold leading-none text-[#1D1D1F]">
            ssup
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-lg p-1.5 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#1D1D1F]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Apple Music–style Navigation Stack */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-0.5">
          <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
            Browse
          </p>
          {NAV_ITEMS.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const isActive =
              activeView === item.id || (activeView === 'watch' && item.id === 'home');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-black/[0.07] text-[#1D1D1F]'
                    : 'text-[#48484A] hover:bg-black/[0.04] hover:text-[#1D1D1F]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#A52A2A]' : 'text-[#6E6E73]'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-0.5">
          <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
            Library
          </p>
          {NAV_ITEMS.slice(2).map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            const count =
              item.id === 'queue' ? queueCount : item.id === 'library' ? savedCount : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-black/[0.07] text-[#1D1D1F]'
                    : 'text-[#48484A] hover:bg-black/[0.04] hover:text-[#1D1D1F]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#A52A2A]' : 'text-[#6E6E73]'}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {count > 0 && (
                  <span className="font-mono text-xs tabular-nums text-[#6E6E73]">{count}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Playlists Section directly in Sidebar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
              Playlists
            </p>
            <button
              type="button"
              onClick={() => setShowNewPlaylist((prev) => !prev)}
              aria-label="Create new playlist"
              title="New Playlist"
              className="rounded p-0.5 text-[#6E6E73] hover:bg-black/[0.06] hover:text-[#A52A2A] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {showNewPlaylist && (
            <form onSubmit={handleCreateSubmit} className="px-2 pb-1">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Playlist name..."
                  className="min-w-0 flex-1 rounded-lg border border-black/[0.12] bg-white px-2.5 py-1.5 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#A52A2A] focus:outline-none"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-lg bg-[#A52A2A] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#8B2020]"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          {playlists.length === 0 && !showNewPlaylist ? (
            <button
              type="button"
              onClick={() => setShowNewPlaylist(true)}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#6E6E73] hover:bg-black/[0.04] hover:text-[#1D1D1F] transition-colors"
            >
              <FolderPlus className="h-4 w-4 text-[#A52A2A]" aria-hidden="true" />
              <span>New Playlist</span>
            </button>
          ) : (
            <div className="space-y-0.5">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    onOpenPlaylist(pl.id);
                    onCloseMobile();
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-sm text-[#48484A] hover:bg-black/[0.05] hover:text-[#1D1D1F] transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ListMusic className="h-3.5 w-3.5 shrink-0 text-[#86868B]" aria-hidden="true" />
                    <span className="truncate">{pl.name}</span>
                  </span>
                  {pl.videos.length > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-[#86868B]">
                      {pl.videos.length}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-1 pt-1">
          <button
            type="button"
            onClick={() => {
              onOpenBatchModal();
              onCloseMobile();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#A52A2A] px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#A52A2A]/25 hover:bg-[#8B2020] transition-colors"
          >
            <ListPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Add Links</span>
          </button>
        </div>
      </nav>

      {/* Bottom YouTube Account Panel */}
      <div className="border-t border-black/[0.07] p-3.5">
        {!authUser ? (
          <div className="space-y-2.5 rounded-xl border border-black/[0.08] bg-white p-3 shadow-xs">
            <div>
              <p className="text-xs font-semibold text-[#1D1D1F]">YouTube Account</p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#6E6E73]">
                Connect Google for recommendations with zero Shorts.
              </p>
            </div>
            <div className="[&>button]:w-full [&>button]:py-2 [&>button]:text-xs">
              <GoogleSignInButton
                onClick={onConnectYouTube}
                isLoading={isAuthLoading}
                label="Connect Google"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-2.5 rounded-xl border border-black/[0.08] bg-white p-3 shadow-xs">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#1D1D1F]">
                {authUser.displayName || authUser.email || 'YouTube User'}
              </p>
              {linkedSummary && (
                <p className="mt-0.5 truncate text-[11px] text-[#6E6E73] tabular-nums">
                  {linkedSummary}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRefreshLinked}
                disabled={isLoadingLinked}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-black/[0.1] bg-[#F5F5F7] px-2 py-1.5 text-[11px] font-medium text-[#1D1D1F] hover:bg-black/[0.06] disabled:opacity-50 transition-colors"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isLoadingLinked ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Sync</span>
              </button>
              <button
                type="button"
                onClick={onDisconnectYouTube}
                aria-label="Sign out of YouTube account"
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-black/[0.1] px-2.5 py-1.5 text-[11px] font-medium text-[#6E6E73] hover:border-[#A52A2A]/40 hover:bg-[#A52A2A]/10 hover:text-[#A52A2A] transition-colors"
              >
                <LogOut className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block fixed inset-y-0 left-0 z-40 w-[244px] border-r border-black/[0.07]">
        {sidebarContent}
      </aside>

      {isMobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[264px] border-r border-black/[0.08] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}

interface TopSearchBarProps {
  searchInput: string;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSearchInputChange: (val: string) => void;
  onSearchSubmit: (e: React.FormEvent) => void;
  onClearSearch: () => void;
  onOpenMobileMenu: () => void;
  onOpenBatchModal: () => void;
  onNavigateHome: () => void;
}

export function TopSearchBar({
  searchInput,
  searchInputRef,
  onSearchInputChange,
  onSearchSubmit,
  onClearSearch,
  onOpenMobileMenu,
  onOpenBatchModal,
  onNavigateHome,
}: TopSearchBarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 border-b border-black/[0.07] bg-white/85 backdrop-blur-2xl">
      <div className="flex h-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2 lg:hidden shrink-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="rounded-lg p-2 text-[#48484A] hover:bg-black/[0.05] hover:text-[#1D1D1F]"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onNavigateHome}
            className="hidden sm:inline-flex items-center gap-1.5 font-brand text-[21px] font-extrabold leading-none text-[#1D1D1F]"
          >
            <Heart className="h-5 w-5 shrink-0 fill-[#A52A2A] text-[#A52A2A]" aria-hidden="true" />
            <span>ssup</span>
          </button>
        </div>

        <form
          onSubmit={onSearchSubmit}
          role="search"
          className="relative flex-1 max-w-2xl lg:mx-auto"
        >
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#86868B]"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchInput}
            onChange={(e) => onSearchInputChange(e.target.value)}
            placeholder="Search YouTube or paste a video / YT / Spotify playlist link..."
            className="w-full rounded-full border border-black/[0.08] bg-[#F5F5F7] py-2 pl-10 pr-24 text-sm text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#A52A2A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#A52A2A]/20 transition-colors"
          />
          <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
            {searchInput && (
              <button
                type="button"
                onClick={onClearSearch}
                aria-label="Clear search"
                className="rounded-full p-1 text-[#86868B] hover:bg-black/[0.06] hover:text-[#1D1D1F]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="submit"
              className="rounded-full bg-[#A52A2A] px-3.5 py-1 text-xs font-semibold text-white hover:bg-[#8B2020] transition-colors"
            >
              Search
            </button>
          </div>
        </form>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenBatchModal}
            aria-label="Add multiple links to queue"
            className="lg:hidden inline-flex items-center justify-center rounded-full bg-[#A52A2A] p-2 text-white hover:bg-[#8B2020] transition-colors"
          >
            <ListPlus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
