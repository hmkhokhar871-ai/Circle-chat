import React from 'react';

const EMOJIS = [
  '😀', '😄', '😁', '😅', '😊', '😎', '🤩', '🥳',
  '🙌', '👏', '🔥', '✨', '💡', '🎧', '🎙️', '📹',
  '🚀', '💜', '💙', '🩵', '✅', '👀', '🙏', '👋',
];

interface EmojiPickerPopoverProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

export const EmojiPickerPopover: React.FC<EmojiPickerPopoverProps> = ({
  onSelect,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-label="Emoji picker"
      className="absolute bottom-14 left-0 z-30 w-64 rounded-2xl bg-[#12162A] border border-slate-700/70 p-3 shadow-2xl"
    >
      <div className="flex items-center justify-between mb-2 px-1">
        <span className="text-xs font-medium text-slate-400">Quick Emoji</span>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          Close
        </button>
      </div>
      <div className="grid grid-cols-6 gap-1">
        {EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onSelect(emoji)}
            className="h-9 w-9 flex items-center justify-center rounded-lg hover:bg-slate-800 text-lg transition-colors cursor-pointer"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
};
