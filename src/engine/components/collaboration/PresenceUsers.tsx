import React from 'react';
import { Users, X } from 'lucide-react';

export type CollaborationUser = {
    id: string;
    name: string;
    email?: string;
    avatarUrl?: string;
    color?: string;
    detail?: string;
};

const fallbackColor = '#4f46e5';

export const getUserInitials = (name?: string) =>
    (name || 'Usuário')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(part => part.charAt(0).toUpperCase())
        .join('') || 'U';

export const dedupeCollaborationUsers = (users: CollaborationUser[]) => {
    const byKey = new Map<string, CollaborationUser>();
    users.forEach(user => {
        const key = user.id || user.email || user.name;
        if (!key || !user.name) return;
        byKey.set(key, { ...byKey.get(key), ...user, id: user.id || key });
    });
    return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
};

export const UserAvatar: React.FC<{ user: CollaborationUser; sizeClassName?: string; textClassName?: string }> = ({
    user,
    sizeClassName = 'h-8 w-8',
    textClassName = 'text-[11px]',
}) => (
    <span
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white font-bold text-white shadow-sm ${sizeClassName} ${textClassName}`}
        style={{ backgroundColor: user.color || fallbackColor }}
        title={user.name}
    >
        {user.avatarUrl ? (
            <img src={user.avatarUrl} alt={user.name} className="h-full w-full object-cover" />
        ) : (
            getUserInitials(user.name)
        )}
    </span>
);

export const OnlineUsersButton: React.FC<{
    users: CollaborationUser[];
    onClick: () => void;
    className?: string;
}> = ({ users, onClick, className = '' }) => {
    const count = users.length;
    if (count === 0) return null;

    return (
        <button
            type="button"
            onClick={onClick}
            className={`inline-flex items-center gap-2 rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700 transition-colors hover:bg-green-100 ${className}`}
            title="Ver usuários online"
        >
            <Users size={14} />
            <span>{count} {count === 1 ? 'online' : 'online'}</span>
        </button>
    );
};

export const OnlineUsersModal: React.FC<{
    users: CollaborationUser[];
    title?: string;
    isOpen: boolean;
    onClose: () => void;
}> = ({ users, title = 'Usuários online', isOpen, onClose }) => {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[12000] flex items-center justify-center bg-slate-900/45 px-4" onMouseDown={onClose}>
            <div
                className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-2xl"
                onMouseDown={event => event.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-label={title}
            >
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                    <div>
                        <h3 className="text-base font-bold text-slate-800">{title}</h3>
                        <p className="text-xs text-slate-500">{users.length} {users.length === 1 ? 'pessoa online' : 'pessoas online'}</p>
                    </div>
                    <button type="button" onClick={onClose} className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Fechar">
                        <X size={18} />
                    </button>
                </div>
                <div className="max-h-[60vh] overflow-y-auto p-3">
                    {users.map(user => (
                        <div key={user.id} className="flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-slate-50">
                            <UserAvatar user={user} />
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-slate-800">{user.name}</p>
                                <p className="truncate text-xs text-slate-500">{user.detail || user.email || 'Online agora'}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

export const FieldCollaboratorAvatars: React.FC<{ users?: CollaborationUser[] }> = ({ users = [] }) => {
    if (users.length === 0) return null;
    const visible = users.slice(0, 4);
    const extra = users.length - visible.length;

    return (
        <div className="ml-auto flex shrink-0 items-center gap-1 rounded-full border border-emerald-100 bg-emerald-50 px-2 py-1" title={users.map(user => user.name).join(', ')}>
            <Users size={13} className="text-emerald-700" />
            <div className="flex -space-x-2">
                {visible.map(user => (
                    <UserAvatar key={user.id} user={user} sizeClassName="h-7 w-7" textClassName="text-[10px]" />
                ))}
                {extra > 0 && (
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-slate-700 text-[10px] font-bold text-white shadow-sm">
                        +{extra}
                    </span>
                )}
            </div>
        </div>
    );
};
