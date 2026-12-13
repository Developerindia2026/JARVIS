"use client";

import { useRef } from "react";
import { Paperclip, X } from "lucide-react";

type FileUploadProps = {
  file: File | null;
  onFileChange: (file: File | null) => void;
};

export default function FileUpload({ file, onFileChange }: FileUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) onFileChange(selected);
  };

  const removeFile = () => {
    onFileChange(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="relative flex shrink-0 items-center">
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.txt,.docx,.csv,.pptx"
        className="hidden"
        onChange={handleChange}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        aria-label="Attach document"
        className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-emerald-500/10"
      >
        <Paperclip size={20} />
      </button>

      {file && (
        <div className="absolute bottom-[calc(100%+8px)] left-0 z-50 flex w-[min(210px,55vw)] items-center gap-2 rounded-xl border border-emerald-500/20 bg-white px-2.5 py-2 shadow-lg">
          <Paperclip size={15} className="shrink-0 text-emerald-600" />

          <span className="min-w-0 flex-1 truncate text-xs text-slate-700">
            {file.name}
          </span>

          <button type="button" onClick={removeFile} aria-label="Remove file">
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
