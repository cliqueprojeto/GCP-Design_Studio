import React, { useState, useEffect } from 'react';
import { useFeedbackDialogFocus } from './context/useFeedbackDialogFocus';
import { AlertTriangle, Rocket } from 'lucide-react';

interface ConfirmModalProps {
  isOpen: boolean;
  manageFocus?: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
  confirmKeyword?: string;
  zIndex?: string; // New optional prop
}

import { createPortal } from 'react-dom';

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  manageFocus = false,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Excluir',
  cancelText = 'Cancelar',
  isDestructive = true,
  confirmKeyword,
  zIndex = 'z-[10000]' // Default value
}) => {
  const [inputValue, setInputValue] = useState('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setInputValue('');
    }
  }, [isOpen]);

  const dialogRef = useFeedbackDialogFocus(isOpen && mounted && manageFocus, onClose);

  if (!isOpen || !mounted) return null;

  const isConfirmDisabled = confirmKeyword ? inputValue !== confirmKeyword : false;

  return createPortal(
    <div className={`fixed inset-0 ${zIndex} flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200`} onClick={onClose}>
      <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-label={title} className="bg-white rounded-xl shadow-xl w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto transform transition-all scale-100" onClick={e => e.stopPropagation()}>
        <div className="p-6 text-center">
          <div className={`mx-auto flex items-center justify-center h-12 w-12 rounded-full mb-4 ${isDestructive ? 'bg-red-100' : 'bg-indigo-100'}`}>
            {isDestructive ? (
              <AlertTriangle className="h-6 w-6 text-red-600" />
            ) : (
              <Rocket className="h-6 w-6 text-indigo-600" />
            )}
          </div>
          <h3 className="text-lg font-bold text-slate-800 mb-2">{title || 'GCP Design Studio diz:'}</h3>
          <p className="text-sm text-slate-500 leading-relaxed mb-4 whitespace-pre-line">{message}</p>

          {confirmKeyword && (
            <div className="mb-4 text-left">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Digite <span className="font-bold text-red-600">"{confirmKeyword}"</span> para confirmar:
              </label>
              <input
                type="text"
                className="w-full border border-slate-300 rounded-md p-2 text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-none transition-all"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={confirmKeyword}
                autoFocus
              />
            </div>
          )}
        </div>
        <div className="flex border-t border-slate-100 bg-slate-50">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-800 transition-colors border-r border-slate-200"
          >
            {cancelText}
          </button>
          <button
            onClick={() => { onConfirm(); onClose(); }}
            disabled={isConfirmDisabled}
            className={`flex-1 px-4 py-3 text-sm font-medium transition-colors 
              ${isConfirmDisabled
                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                : isDestructive
                  ? 'text-red-600 hover:bg-red-50'
                  : 'text-indigo-600 hover:bg-indigo-50'
              }`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
