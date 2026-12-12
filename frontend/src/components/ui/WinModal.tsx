import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";
import { createPortal } from "react-dom";

interface WinModalContextValue {
  close: () => void;
}

const WinModalContext = createContext<WinModalContextValue | null>(null);

/**
 * Returns the nearest WinModal's animated close function.
 * Calling `close()` plays the exit animation before invoking `onClose`.
 */
export function useWinModal(): WinModalContextValue {
  const ctx = useContext(WinModalContext);
  return ctx ?? { close: () => {} };
}

export interface WinModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode | ((helpers: { close: () => void }) => React.ReactNode);
  maxWidth?: string;
  width?: string;
  maxHeight?: string;
  zIndex?: number;
  dialogClassName?: string;
  dialogStyle?: React.CSSProperties;
  preventBackdropClose?: boolean;
  closeOnEscape?: boolean;
}

const EXIT_DURATION_MS = 170;
const ENTER_DURATION_MS = 250;
const modalOpenStack: symbol[] = [];

export const WinModal: React.FC<WinModalProps> = ({
  isOpen,
  onClose,
  children,
  maxWidth,
  width,
  maxHeight,
  zIndex = 1000,
  dialogClassName = "",
  dialogStyle,
  preventBackdropClose = false,
  closeOnEscape = true,
}) => {
  const [isRendered, setIsRendered] = useState(isOpen);
  const [isEntering, setIsEntering] = useState(isOpen);
  const [isClosing, setIsClosing] = useState(false);
  const [isWobbling, setIsWobbling] = useState(false);

  const closeTimerRef = useRef<number | null>(null);
  const enterTimerRef = useRef<number | null>(null);
  const wobbleTimerRef = useRef<number | null>(null);
  const wasOpenRef = useRef(false);
  const isRenderedRef = useRef(isOpen);
  const isClosingRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const modalIdRef = useRef<symbol | null>(null);
  if (!modalIdRef.current) {
    modalIdRef.current = Symbol("win-modal");
  }

  const clearTimers = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    if (wobbleTimerRef.current !== null) {
      window.clearTimeout(wobbleTimerRef.current);
      wobbleTimerRef.current = null;
    }
  }, []);

  const triggerWobble = useCallback(() => {
    setIsEntering(false);
    setIsWobbling(false);
    if (wobbleTimerRef.current !== null) {
      window.clearTimeout(wobbleTimerRef.current);
    }
    requestAnimationFrame(() => {
      setIsWobbling(true);
      wobbleTimerRef.current = window.setTimeout(() => {
        setIsWobbling(false);
        wobbleTimerRef.current = null;
      }, 300);
    });
  }, []);

  const preventBackdropCloseRef = useRef(preventBackdropClose);
  preventBackdropCloseRef.current = preventBackdropClose;
  const closeOnEscapeRef = useRef(closeOnEscape);
  closeOnEscapeRef.current = closeOnEscape;

  const handleClose = useCallback((notifyParent = true) => {
    if (isClosingRef.current || !isRenderedRef.current) return;
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    isClosingRef.current = true;
    setIsEntering(false);
    setIsWobbling(false);
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      isClosingRef.current = false;
      isRenderedRef.current = false;
      wasOpenRef.current = false;
      setIsRendered(false);
      setIsClosing(false);
      if (notifyParent) {
        onCloseRef.current();
      }
    }, EXIT_DURATION_MS);
  }, []);

  useEffect(() => {
    if (isOpen) {
      if (!wasOpenRef.current) {
        wasOpenRef.current = true;
        clearTimers();
        isClosingRef.current = false;
        isRenderedRef.current = true;
        setIsRendered(true);
        setIsClosing(false);
        setIsWobbling(false);
        setIsEntering(true);
        enterTimerRef.current = window.setTimeout(() => {
          setIsEntering(false);
          enterTimerRef.current = null;
        }, ENTER_DURATION_MS);
      }
    } else {
      wasOpenRef.current = false;
      if (isRenderedRef.current && !isClosingRef.current) {
        handleClose(false);
      }
    }
  }, [isOpen, clearTimers, handleClose]);

  useEffect(() => {
    const id = modalIdRef.current!;
    if (!isRendered || isClosing) {
      const idx = modalOpenStack.lastIndexOf(id);
      if (idx !== -1) modalOpenStack.splice(idx, 1);
      return;
    }
    if (!modalOpenStack.includes(id)) {
      modalOpenStack.push(id);
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (modalOpenStack[modalOpenStack.length - 1] !== id) return;
      if (e.key === "Escape" && !e.defaultPrevented) {
        if (preventBackdropCloseRef.current || !closeOnEscapeRef.current) {
          e.preventDefault();
          triggerWobble();
        } else {
          e.preventDefault();
          handleClose(true);
        }
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusable.length === 0) {
          e.preventDefault();
          dialogRef.current.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (!dialogRef.current.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    if (dialogRef.current && !dialogRef.current.contains(document.activeElement)) {
      dialogRef.current.focus();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      const idx = modalOpenStack.lastIndexOf(id);
      if (idx !== -1) modalOpenStack.splice(idx, 1);
      const prev = previousFocusRef.current;
      if (prev && document.contains(prev) && typeof prev.focus === "function") {
        prev.focus();
      }
    };
  }, [isRendered, isClosing, handleClose, triggerWobble]);

  useEffect(() => {
    return () => {
      wasOpenRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  if (!isRendered) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (preventBackdropClose) {
      triggerWobble();
    } else {
      handleClose();
    }
  };

  const mergedDialogStyle: React.CSSProperties = {
    ...(maxWidth ? { maxWidth } : {}),
    ...(width ? { width } : {}),
    ...(maxHeight ? { maxHeight } : {}),
    ...dialogStyle,
  };

  const dialogStateClasses = [
    "win-modal-dialog",
    dialogClassName,
    isEntering && !isClosing && !isWobbling ? "entering" : "",
    isClosing ? "exiting" : "",
    isWobbling ? "wobble-attention" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const content =
    typeof children === "function" ? children({ close: handleClose }) : children;

  const modalNode = (
    <WinModalContext.Provider value={{ close: handleClose }}>
      <div
        className={`win-modal-backdrop ${isEntering && !isClosing ? "entering" : ""} ${isClosing ? "exiting" : ""}`}
        style={{ zIndex }}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            (e.currentTarget as any)._mouseDownOnBackdrop = true;
          } else {
            (e.currentTarget as any)._mouseDownOnBackdrop = false;
          }
        }}
        onClick={(e) => {
          if ((e.currentTarget as any)._mouseDownOnBackdrop) {
            handleBackdropClick(e);
          }
          (e.currentTarget as any)._mouseDownOnBackdrop = false;
        }}
      >
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          className={dialogStateClasses}
          style={mergedDialogStyle}
          onClick={(e) => e.stopPropagation()}
        >
          {content}
        </div>
      </div>
    </WinModalContext.Provider>
  );

  return createPortal(modalNode, document.body);
};
