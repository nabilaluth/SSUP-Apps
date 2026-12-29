import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bookmark,
  Disc3,
  FolderPlus,
  Heart,
  History,
  Home,
  Keyboard,
  ListMusic,
  ListPlus,
  ListVideo,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { ActiveView, CustomPlaylist } from '../types/video';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeView: ActiveView;
  queueCount: number;
  savedCount: number;
  playlists: CustomPlaylist[];
  isMobileOpen: boolean;
  isTheaterCollapsed?: boolean;
  onCloseMobile: () => void;
  onNavigate: (view: ActiveView) => void;
  onOpenPlaylist: (playlistId: string) => void;
  onCreatePlaylist: (name: string) => void;
  onOpenBatchModal: () => void;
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
  isMobileOpen,
  isTheaterCollapsed = false,
  onCloseMobile,
  onNavigate,
  onOpenPlaylist,
  onCreatePlaylist,
  onOpenBatchModal,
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

        <div className="px-1 pt-1 space-y-2">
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
          <PWAInstallButton variant="sidebar" />
        </div>
      </nav>
    </div>
  );

  return (
    <>
      {!isTheaterCollapsed && (
        <aside className="hidden lg:block fixed inset-y-0 left-0 z-40 w-[244px] border-r border-black/[0.07]">
          {sidebarContent}
        </aside>
      )}

      {isMobileOpen && (
        <div
          className={`${isTheaterCollapsed ? '' : 'lg:hidden'} fixed inset-0 z-50 flex`}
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
  searchHistory?: string[];
  onSearchInputChange: (val: string) => void;
  onSearchSubmit: (e: React.FormEvent) => void;
  onSelectSearchHistory?: (term: string) => void;
  onRemoveSearchHistory?: (term: string) => void;
  onClearSearchHistory?: () => void;
  onClearSearch: () => void;
  authUser?: User | null;
  isAuthLoading?: boolean;
  isTheaterCollapsed?: boolean;
  onOpenConnectModal?: () => void;
  onRefreshLinked?: () => void;
  onDisconnectYouTube?: () => void;
  onOpenMobileMenu: () => void;
  onOpenShortcuts?: () => void;
  onNavigateHome: () => void;
  placeholder?: string;
}

export function TopSearchBar({
  searchInput,
  searchInputRef,
  searchHistory = [],
  onSearchInputChange,
  onSearchSubmit,
  onSelectSearchHistory,
  onRemoveSearchHistory,
  onClearSearchHistory,
  onClearSearch,
  authUser = null,
  isAuthLoading = false,
  isTheaterCollapsed = false,
  onOpenConnectModal,
  onRefreshLinked,
  onDisconnectYouTube,
  onOpenMobileMenu,
  onOpenShortcuts,
  onNavigateHome,
  placeholder = 'Search YouTube or paste a video / YT / Spotify playlist link...',
}: TopSearchBarProps) {
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);

  const visibleHistory = searchHistory.filter((item) => {
    const q = searchInput.trim().toLowerCase();
    return !q || item.toLowerCase().includes(q);
  });

  const showHistoryDropdown = isSearchFocused && visibleHistory.length > 0 && Boolean(onSelectSearchHistory);

  return (
    <header
      className={`sticky top-0 z-30 border-b border-black/[0.07] bg-white/85 backdrop-blur-2xl transition-all ${
        isTheaterCollapsed ? 'h-13' : 'h-16'
      }`}
    >
      <div className="flex h-full items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 lg:px-8">
        <div
          className={`flex items-center gap-1.5 shrink-0 ${
            isTheaterCollapsed ? '' : 'lg:hidden'
          }`}
        >
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className={`rounded-lg text-[#48484A] hover:bg-black/[0.05] hover:text-[#1D1D1F] transition-all ${
              isTheaterCollapsed ? 'p-1.5' : 'p-2'
            }`}
          >
            <Menu
              className={isTheaterCollapsed ? 'h-4 w-4' : 'h-5 w-5'}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={onNavigateHome}
            className={`hidden sm:inline-flex items-center gap-1.5 font-brand font-extrabold leading-none text-[#1D1D1F] ${
              isTheaterCollapsed ? 'text-[18px]' : 'text-[21px]'
            }`}
          >
            <Heart
              className={`shrink-0 fill-[#A52A2A] text-[#A52A2A] ${
                isTheaterCollapsed ? 'h-4 w-4' : 'h-5 w-5'
              }`}
              aria-hidden="true"
            />
            <span>ssup</span>
          </button>
        </div>

        <div className="relative flex-1 min-w-0 max-w-2xl lg:mx-auto">
          <form
            onSubmit={(e) => {
              setIsSearchFocused(false);
              onSearchSubmit(e);
            }}
            role="search"
            className="flex w-full items-center gap-1.5 sm:gap-2 rounded-full border border-black/[0.08] bg-[#F5F5F7] p-1 pl-3 sm:pl-3.5 focus-within:border-[#A52A2A] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#A52A2A]/20 transition-colors"
          >
            <Search
              className="h-4 w-4 shrink-0 text-[#86868B]"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchInput}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => {
                // Delay so click handlers inside dropdown fire before unmount
                window.setTimeout(() => setIsSearchFocused(false), 150);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsSearchFocused(false);
                  searchInputRef.current?.blur();
                }
              }}
              onChange={(e) => onSearchInputChange(e.target.value)}
              placeholder={placeholder}
              className="min-w-0 flex-1 bg-transparent py-1 text-[13px] sm:text-sm text-[#1D1D1F] placeholder:text-[#86868B] focus:outline-none"
            />
            <div className="flex shrink-0 items-center gap-1">
              {searchInput && (
                <button
                  type="button"
                  onClick={onClearSearch}
                  aria-label="Clear search"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#86868B] hover:bg-black/[0.06] hover:text-[#1D1D1F] transition-colors"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="submit"
                aria-label="Search"
                className="inline-flex h-7 sm:h-8 shrink-0 items-center justify-center rounded-full bg-[#A52A2A] px-3 sm:px-4 text-xs font-semibold leading-none text-white whitespace-nowrap hover:bg-[#8B2020] transition-colors"
              >
                Search
              </button>
            </div>
          </form>

          {showHistoryDropdown && (
            <div
              role="listbox"
              aria-label="Recent searches"
              className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-xl"
            >
              <div className="flex items-center justify-between border-b border-black/[0.06] px-3.5 py-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#86868B]">
                  Recent Searches
                </span>
                {onClearSearchHistory && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onClearSearchHistory();
                    }}
                    className="text-[11px] font-medium text-[#A52A2A] hover:underline"
                  >
                    Clear all
                  </button>
                )}
              </div>
              <ul className="max-h-72 overflow-y-auto py-1">
                {visibleHistory.map((term) => (
                  <li key={term} className="flex items-center justify-between gap-2 px-2 hover:bg-[#F5F5F7]">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setIsSearchFocused(false);
                        onSelectSearchHistory?.(term);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-left text-sm text-[#1D1D1F]"
                    >
                      <History className="h-3.5 w-3.5 shrink-0 text-[#86868B]" aria-hidden="true" />
                      <span className="truncate">{term}</span>
                    </button>
                    {onRemoveSearchHistory && (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onRemoveSearchHistory(term);
                        }}
                        aria-label={`Remove "${term}" from search history`}
                        className="shrink-0 rounded-full p-1.5 text-[#86868B] hover:bg-black/[0.08] hover:text-[#1D1D1F]"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden sm:inline-flex items-center justify-center rounded-full border border-black/[0.08] bg-[#F5F5F7] p-2 text-[#48484A] hover:bg-black/[0.06] hover:text-[#A52A2A] transition-colors"
            >
              <Keyboard className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <div className="lg:hidden">
            <PWAInstallButton variant="compact" />
          </div>
          <div className="relative">
            {!authUser ? (
              <button
                type="button"
                disabled={isAuthLoading}
                onClick={() => onOpenConnectModal?.()}
                aria-label="Connect Google account"
                title="Connect Google account"
                className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-black/[0.08] bg-[#F5F5F7] text-[#48484A] hover:bg-black/[0.06] hover:text-[#A52A2A] disabled:opacity-50 transition-colors"
              >
                <UserIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                  aria-label="Google account menu"
                  aria-expanded={isAccountMenuOpen}
                  title={authUser.displayName || authUser.email || 'Google Account'}
                  className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center overflow-hidden rounded-full border border-black/[0.1] bg-[#A52A2A] text-xs font-bold text-white shadow-xs hover:ring-2 hover:ring-[#A52A2A]/30 transition-all"
                >
                  {authUser.photoURL ? (
                    <img
                      src={authUser.photoURL}
                      alt={authUser.displayName || 'Google Account'}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>{(authUser.displayName || authUser.email || 'U').charAt(0).toUpperCase()}</span>
                  )}
                </button>
                {isAccountMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setIsAccountMenuOpen(false)}
                      aria-hidden="true"
                    />
                    <div className="absolute right-0 top-full z-50 mt-2 w-56 max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-black/[0.08] bg-white p-2 shadow-xl">
                      <div className="border-b border-black/[0.06] px-2.5 py-2">
                        <p className="truncate text-xs font-semibold text-[#1D1D1F]">
                          {authUser.displayName || 'YouTube User'}
                        </p>
                        {authUser.email && (
                          <p className="truncate text-[11px] text-[#6E6E73]">{authUser.email}</p>
                        )}
                      </div>
                      <div className="mt-1 space-y-0.5">
                        {onRefreshLinked && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsAccountMenuOpen(false);
                              onRefreshLinked();
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#1D1D1F] hover:bg-[#F5F5F7]"
                          >
                            <RefreshCw className="h-3.5 w-3.5 text-[#6E6E73]" aria-hidden="true" />
                            <span>Sync YouTube Account</span>
                          </button>
                        )}
                        {onDisconnectYouTube && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsAccountMenuOpen(false);
                              onDisconnectYouTube();
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#A52A2A] hover:bg-[#FAF1F1]"
                          >
                            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Sign out</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
