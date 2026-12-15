import { useRef, useState } from "react";

interface Props {
  file: File | null;
  onFile: (file: File) => void;
  maxMb: number;
}

export const FilePicker = ({ file, onFile, maxMb }: Props) => {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      className={`dropzone ${over ? "over" : ""}`}
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") input.current?.click(); }}
      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const dropped = event.dataTransfer.files[0];
        if (dropped) onFile(dropped);
      }}
    >
      <input ref={input} type="file" accept="video/*,.mkv,.ts,.mts" hidden onChange={(event) => { const picked = event.target.files?.[0]; if (picked) onFile(picked); }} />
      {file ? (
        <div><strong>{file.name}</strong><div className="muted small">{(file.size / 1024 / 1024).toFixed(1)} MB. Click to choose another.</div></div>
      ) : (
        <div><strong>Drop a video here or click to choose one</strong><div className="muted small">MP4, MOV, MKV, WebM and more, up to {maxMb.toLocaleString()} MB.</div></div>
      )}
    </div>
  );
};

export const ProgressBar = ({ value, label }: { value: number; label?: string }) => (
  <div>
    {label && <div className="spread small muted" style={{ marginBottom: 4 }}><span>{label}</span><span>{Math.round(value * 100)}%</span></div>}
    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div style={{ width: `${Math.max(2, value * 100)}%` }} />
    </div>
  </div>
);
