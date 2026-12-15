import { useId, useRef, useState, type DragEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useApp } from "../lib/app-state";
import { formatBytes } from "../lib/format";
import { setSelectedFile } from "../lib/selected-file";
import { VIDEO_ACCEPT } from "../lib/upload";
import { UploadIcon } from "./icons";

const looksLikeVideo = (file: File) =>
  file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(file.name);

interface UploaderProps {
  compact?: boolean;
  showStreamLink?: boolean;
  onFile?: (file: File) => void;
}

export const Uploader = ({ compact = false, showStreamLink = true, onFile }: UploaderProps) => {
  const { config } = useApp();
  const navigate = useNavigate();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const maxBytes = config?.max_upload_bytes ?? 4 * 1024 ** 3;

  const choose = (file: File | undefined) => {
    if (!file) return;
    if (!looksLikeVideo(file)) {
      setError("That doesn't look like a video. Choose an MP4, MOV, WebM or similar file.");
      return;
    }
    if (file.size > maxBytes) {
      setError(`That file is ${formatBytes(file.size)}. Videos can be up to ${formatBytes(maxBytes)}.`);
      return;
    }
    setError(null);
    if (onFile) {
      onFile(file);
      return;
    }
    setSelectedFile(file);
    navigate("/new");
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  };

  return (
    <div className="uploader-wrap">
      <div
        className={`uploader${dragging ? " is-dragging" : ""}${compact ? " uploader-compact" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <UploadIcon className="uploader-icon" />
        <p className="uploader-title">Drop a video here</p>
        <p className="subtle small">MP4, MOV, WebM and most other formats, up to {formatBytes(maxBytes)}</p>
        <label htmlFor={inputId} className="btn btn-primary btn-lg uploader-button">
          Choose video
        </label>
        <input
          ref={inputRef}
          id={inputId}
          className="visually-hidden"
          type="file"
          accept={VIDEO_ACCEPT}
          onChange={(e) => {
            choose(e.target.files?.[0]);
            if (inputRef.current) inputRef.current.value = "";
          }}
        />
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {showStreamLink && (
        <p className="uploader-alt small">
          Have a live camera? <Link to="/new?source=stream">Count a live stream</Link>
        </p>
      )}
    </div>
  );
};
