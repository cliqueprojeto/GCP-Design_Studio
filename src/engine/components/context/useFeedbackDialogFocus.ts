import { useEffect, useRef } from 'react';

export function useFeedbackDialogFocus(enabled: boolean, onClose: () => void) {
    const dialogRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!enabled || !dialog) return;
        const previous = document.activeElement;
        const controls = () => Array.from(dialog.querySelectorAll<HTMLElement>('input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled)'));
        controls()[0]?.focus();

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopImmediatePropagation();
                closeRef.current();
            }
            if (event.key === 'Tab') {
                const items = controls();
                const target = event.shiftKey ? items.at(-1) : items[0];
                const boundary = event.shiftKey ? items[0] : items.at(-1);
                if (document.activeElement === boundary || !dialog.contains(document.activeElement)) {
                    event.preventDefault();
                    target?.focus();
                }
            }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => {
            window.removeEventListener('keydown', onKeyDown, true);
            if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
        };
    }, [enabled]);

    return dialogRef;
}
