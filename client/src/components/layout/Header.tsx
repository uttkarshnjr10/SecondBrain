import { Sun, Moon, LogOut, Menu, Wifi, WifiOff } from 'lucide-react';
import { useThemeStore } from '@/stores/themeStore';
import { useAuthStore } from '@/stores/authStore';
import { useSessionStore } from '@/stores/sessionStore';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getInitials } from '@/lib/utils';
import { disconnectSocket, type SocketStatus } from '@/hooks/useSocket';

interface HeaderProps {
  onMenuClick: () => void;
  socketStatus?: SocketStatus;
}

const STATUS_DOT: Record<SocketStatus, string> = {
  connected: 'bg-profit',
  connecting: 'bg-yellow-400 animate-pulse',
  disconnected: 'bg-loss',
};

const STATUS_LABEL: Record<SocketStatus, string> = {
  connected: 'Live',
  connecting: 'Connecting...',
  disconnected: 'Offline',
};

export default function Header({ onMenuClick, socketStatus = 'disconnected' }: HeaderProps) {
  const { theme, toggle } = useThemeStore();
  const { user, logout } = useAuthStore();
  const { isActive } = useSessionStore();
  const navigate = useNavigate();

  const handleLogout = async () => {
    disconnectSocket();
    await logout();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b border-border bg-background/80 backdrop-blur-sm px-4 lg:px-6">
      {/* Mobile menu toggle */}
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenuClick}>
        <Menu className="h-5 w-5" />
      </Button>

      <div className="flex flex-1 items-center justify-end gap-3">
        {/* WebSocket connectivity indicator */}
        <div className="flex items-center gap-1.5" title={`Server: ${STATUS_LABEL[socketStatus]}`}>
          {socketStatus === 'connected' ? (
            <Wifi className="h-3.5 w-3.5 text-profit" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 text-muted-foreground" />
          )}
          <span className={`h-2 w-2 rounded-full ${STATUS_DOT[socketStatus]}`} />
        </div>

        {/* Session status indicator */}
        {isActive && (
          <div className="flex items-center gap-2 rounded-full bg-profit/10 px-3 py-1">
            <span className="h-2 w-2 rounded-full bg-profit animate-pulse-dot" />
            <span className="text-xs font-medium text-profit">Session Live</span>
          </div>
        )}

        {/* Plan badge */}
        {user && (
          <Badge variant="secondary" className="hidden sm:inline-flex uppercase text-[10px] tracking-wider">
            {user.plan}
          </Badge>
        )}

        {/* Theme toggle */}
        <Button variant="ghost" size="icon" onClick={toggle} title="Toggle theme">
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>

        {/* User avatar & logout */}
        {user && (
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
              {getInitials(user.email)}
            </div>
            <Button variant="ghost" size="icon" onClick={handleLogout} title="Logout">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}
