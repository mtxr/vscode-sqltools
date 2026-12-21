import React, { useEffect, useRef } from "react";
import { WidgetProps } from '@rjsf/core';
import sendMessage from '../../lib/messages';
import { UIAction } from '../../screens/Settings/actions';
import styles from "./style.m.scss";

let nextRequestId = 0;

const FileInput = ({ value, id, readonly, disabled, options, onChange }: WidgetProps) => {
  const pendingRequest = useRef<number>();

  useEffect(() => {
    const receiveFile = ({ data }: MessageEvent) => {
      if (data?.action !== UIAction.RESPONSE_PICK_FILE || data.payload.requestId !== pendingRequest.current) return;
      pendingRequest.current = undefined;
      if (!readonly && !disabled) onChange(data.payload.path);
    };
    window.addEventListener('message', receiveFile);
    return () => window.removeEventListener('message', receiveFile);
  }, [onChange, readonly, disabled]);

  const pickFile = () => {
    const requestId = ++nextRequestId;
    pendingRequest.current = requestId;
    const accept = typeof options.accept === 'string' ? options.accept.split(',').map(type => type.trim()) : [];
    const extensions = accept.every(type => type.startsWith('.')) ? accept.map(type => type.slice(1)) : [];
    sendMessage(UIAction.REQUEST_PICK_FILE, { requestId, extensions });
  };

  return (
    <span title={value} className={styles.fileField}>
      <input id={id} type='text' value={value || ''} disabled={readonly || disabled} onChange={e => onChange(e.target.value)}/>
      <button type='button' disabled={readonly || disabled} onClick={pickFile}>
        Select File
      </button>
    </span>
  );
}

export default FileInput;