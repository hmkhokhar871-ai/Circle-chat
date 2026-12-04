import React from 'react';
import {
  CircleDashed,
  LogOut,
  MessageSquare,
  Radio,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { AppSection, PublicUser } from '../../types/chat';
import { Avatar } from '../common/Avatar';
import { BrandLogo } from '../common/BrandLogo';

interface AppShellProps {
  currentUser: PublicUser;
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  incomingRequestsCount: number;
  unreadGroupsCount: number;
  unreadChannelsCount: number;
  hideMobileChrome?: boolean;
  onSignOut: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  currentUser,
  activeSection,
  onSelectSection,
  incomingRequestsCount,
  unreadGroupsCount,
  unreadChannelsCount,
  hideMobileChrome = false,
  onSignOut,
  children,
}) => {
  const navItems: Array<{
    id: AppSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'chats', label: 'Chats', icon: MessageSquare, badge: incomingRequestsCount },
    { id: 'status', label: 'Status', icon: CircleDashed },
    { id: 'groups', label: 'Groups', icon: Users, badge: unreadGroupsCount },
    { id: 'channels', label: 'Channels', icon: Radio, badge: unreadChannelsCount },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  return (
    <div className="h-screen w-full bg-[#07080F] text-slate-100 flex flex-col md:flex-row overflow-hidden">
      {/* Clean Desktop Sidebar */}
      <aside className="hidden md:flex md:w-20 lg:w-60 shrink-0 flex-col border-r border-slate-800 bg-[#0A0C16]">
        <div className="h-16 px-4 lg:px-5 border-b border-slate-800 flex items-center justify-center lg:justify-start">
          <button
            type="button"
            onClick={() => onSelectSection('chats')}
            className="cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <span className="lg:hidden">
              <BrandLogo size="sm" showWordmark={false} />
            </span>
            <span className="hidden lg:inline-flex">
              <BrandLogo size="sm" showWordmark />
            </span>
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                title={item.label}
                className={`w-full flex items-center justify-center lg:justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600/15 text-cyan-300 border border-blue-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-cyan-400' : ''}`} />
                  <span className="hidden lg:inline truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="hidden lg:inline-flex font-mono text-xs font-semibold px-1.5 py-0.5 rounded-md bg-blue-600 text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          <div className="flex items-center justify-center lg:justify-between gap-2 p-2 rounded-xl bg-[#101423] border border-slate-800">
            <button
              type="button"
              onClick={() => onSelectSection('profile')}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
            >
              <Avatar
                src={currentUser.avatarUrl}
                name={currentUser.name}
                size="sm"
                isOnline={currentUser.isOnline}
                showPresence
              />
              <div className="hidden lg:block min-w-0">
                <p className="text-xs font-semibold text-slate-100 truncate">{currentUser.name}</p>
                <p className="text-[11px] font-mono text-slate-400 truncate">
                  @{currentUser.username}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="hidden lg:flex p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {!hideMobileChrome && (
          <header className="md:hidden h-13 shrink-0 px-4 border-b border-slate-800 bg-[#0A0C16] flex items-center justify-between">
            <BrandLogo size="sm" />
            <button
              type="button"
              onClick={() => onSelectSection('profile')}
              aria-label="Profile"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
            >
              <Avatar
                src={currentUser.avatarUrl}
                name={currentUser.name}
                size="xs"
                isOnline={currentUser.isOnline}
                showPresence
              />
            </button>
          </header>
        )}

        <main className={`flex-1 min-h-0 overflow-hidden ${hideMobileChrome ? '' : 'pb-16 md:pb-0'}`}>
          {children}
        </main>
      </div>

      {!hideMobileChrome && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0A0C16] border-t border-slate-800 pb-safe"
        >
          <div className="grid grid-cols-5 h-16 items-center">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  className={`relative flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium cursor-pointer ${
                    active ? 'text-cyan-400' : 'text-slate-400'
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-5 h-5" />
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white font-mono text-[10px] flex items-center justify-center">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <span className="mt-1">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
};
