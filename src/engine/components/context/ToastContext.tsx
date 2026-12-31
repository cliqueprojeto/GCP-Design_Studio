import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { X, CheckCircle, AlertCircle, AlertTriangle, Info } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
    id: string;
    type: ToastType;
    title: string;
    message?: string;
    duration?: number;
}

interface ToastContextType {
    addToast: (toast: Omit<ToastMessage, 'id'> | string, legacyType?: ToastType) => void;
    showToast: (message: string, type?: ToastType) => void;
    removeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const useToast = () => {
    const context = useContext(ToastContext);
    if (!context) {
        throw new Error('useToast must be used within a ToastProvider');
    }
    return context;
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [toasts, setToasts] = useState<ToastMessage[]>([]);

    const removeToast = useCallback((id: string) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);

    const addToast = useCallback((input: Omit<ToastMessage, 'id'> | string, legacyType: ToastType = 'info') => {
        const payload = typeof input === 'string'
            ? { type: legacyType, title: input }
            : input;

        const { type, title, message, duration = 3000 } = payload;
        const id = Math.random().toString(36).substr(2, 9);
        const newToast = { id, type, title, message, duration };

        setToasts(prev => [...prev, newToast]);

        if (duration > 0) {
            setTimeout(() => {
                removeToast(id);
            }, duration);
        }
    }, [removeToast]);

    const contextValue = useMemo(
        () => ({ addToast, showToast: addToast, removeToast }),
        [addToast, removeToast],
    );

    return (
        <ToastContext.Provider value={contextValue}>
            {children}

            {/* Toast Container - Top Right */}
            <div className="fixed top-3 right-3 z-[14000] flex w-[calc(100vw-1.5rem)] max-w-sm flex-col gap-3 pointer-events-none sm:top-5 sm:right-5 sm:w-full">
                {toasts.map(toast => (
                    <div
                        key={toast.id}
                        role={toast.type === 'error' ? 'alert' : 'status'}
                        className={`
                            pointer-events-auto transform transition-all duration-300 ease-in-out animate-in slide-in-from-right fade-in 
                            flex items-start gap-3 p-4 rounded-xl shadow-lg border backdrop-blur-md
                            ${toast.type === 'success' ? 'bg-emerald-50/90 border-emerald-200 text-emerald-800' : ''}
                            ${toast.type === 'error' ? 'bg-rose-50/90 border-rose-200 text-rose-800' : ''}
                            ${toast.type === 'warning' ? 'bg-amber-50/90 border-amber-200 text-amber-800' : ''}
                            ${toast.type === 'info' ? 'bg-blue-50/90 border-blue-200 text-blue-800' : ''}
                        `}
                    >
                        <div className="shrink-0 pt-0.5">
                            {toast.type === 'success' && <CheckCircle className="w-5 h-5 text-emerald-500" />}
                            {toast.type === 'error' && <AlertCircle className="w-5 h-5 text-rose-500" />}
                            {toast.type === 'warning' && <AlertTriangle className="w-5 h-5 text-amber-500" />}
                            {toast.type === 'info' && <Info className="w-5 h-5 text-blue-500" />}
                        </div>
                        <div className="flex-1 min-w-0 overflow-hidden">
                            <h4 className="font-semibold text-sm leading-tight break-words [overflow-wrap:anywhere]">{toast.title}</h4>
                            {toast.message && <p className="text-xs mt-1 opacity-90 whitespace-pre-line break-words [overflow-wrap:anywhere]">{toast.message}</p>}
                        </div>
                        <button
                            onClick={() => removeToast(toast.id)}
                            className="shrink-0 p-1 hover:bg-black/5 rounded-full transition-colors opacity-60 hover:opacity-100"
                        >
                            <X size={14} />
                        </button>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
};
