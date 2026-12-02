import { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle } from 'lucide-react';

interface ConfirmState {
  isOpen: boolean;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

let confirmGlobal: (message: string) => Promise<boolean>;

export function GlobalConfirm() {
  const [state, setState] = useState<ConfirmState>({
    isOpen: false,
    message: '',
    onConfirm: () => {},
    onCancel: () => {},
  });

  useEffect(() => {
    confirmGlobal = (message: string) => {
      return new Promise((resolve) => {
        setState({
          isOpen: true,
          message,
          onConfirm: () => {
             setState(s => ({ ...s, isOpen: false }));
             resolve(true);
          },
          onCancel: () => {
             setState(s => ({ ...s, isOpen: false }));
             resolve(false);
          }
        });
      });
    };
  }, []);

  return (
    <AnimatePresence>
      {state.isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={state.onCancel}
          />
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="bg-white rounded-2xl shadow-2xl relative z-10 w-full max-w-sm overflow-hidden border border-slate-100"
          >
            <div className="p-6 text-center">
              <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-800 tracking-tight mb-2">
                操作确认
              </h3>
              <p className="text-slate-500 text-sm leading-relaxed">
                {state.message}
              </p>
            </div>
            <div className="flex border-t border-slate-100/60 bg-slate-50">
              <button
                onClick={state.onCancel}
                className="flex-1 py-3 text-sm font-semibold text-slate-500 hover:text-slate-700 hover:bg-slate-100/50 transition-colors"
              >
                取消
              </button>
              <div className="w-px bg-slate-100/60" />
              <button
                onClick={state.onConfirm}
                className="flex-1 py-3 text-sm font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50/50 transition-colors"
              >
                确定
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export const confirmAction = (message: string) => {
  if (confirmGlobal) {
    return confirmGlobal(message);
  }
  return Promise.resolve(window.confirm(message));
};
